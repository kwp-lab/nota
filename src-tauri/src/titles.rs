//! AI recording titles: excerpt, request, normalization, and the automatic
//! title worker. See `docs/recording-titles.md`.

use crate::ai::complete_text;
use crate::logging::{self, Field, FieldKey};
use crate::models::{
    RecordingTitleEvent, TitleChange, TitleProgressEvent, TitleSource, TranscriptDocument,
    TranscriptionStatus,
};
use crate::storage::Storage;
use anyhow::{Context, Result, bail};
use crossbeam_channel::{Receiver, Sender, unbounded};
use parking_lot::Mutex;
use std::collections::HashSet;
use std::sync::Arc;
use std::time::Instant;
use tauri::{AppHandle, Emitter};

const MAX_EXCERPT_CHARS: usize = 4_000;
const MIN_EXCERPT_CHARS: usize = 500;
const PROMPT_RESERVE_TOKENS: usize = 512;
const MAX_TITLE_CHARS: usize = 40;
const GAP_MARKER: &str = "……";

const TITLE_INSTRUCTIONS: &str = "你为一次会议录音起一个简短的标题，方便以后按主题查找。\
只根据提供的转写摘录，概括会议的主要议题。\
使用转写的主要语言；中文不超过 20 个字，英文不超过 8 个词。\
不要加引号、书名号、“标题”前缀、日期或任何解释，不要编造摘录中没有的信息。\
只输出标题本身。";

#[derive(Clone, Copy, PartialEq, Eq)]
enum Mode {
    Auto,
    Manual,
}

impl Mode {
    fn as_str(self) -> &'static str {
        match self {
            Self::Auto => "auto",
            Self::Manual => "manual",
        }
    }
}

struct TitleJob {
    app: AppHandle,
    recording_id: String,
}

pub struct TitleManager {
    storage: Arc<Storage>,
    sender: Sender<TitleJob>,
    in_flight: Arc<Mutex<HashSet<String>>>,
}

/// Receives `(recording_id, generating)` when a title request starts and ends.
type ProgressSink = Box<dyn Fn(&str, bool) + Send>;

fn app_progress_sink(app: &AppHandle) -> ProgressSink {
    let app = app.clone();
    Box::new(move |recording_id, generating| {
        let _ = app.emit(
            "recording://title-progress",
            TitleProgressEvent {
                recording_id: recording_id.to_owned(),
                generating,
            },
        );
    })
}

/// Marks a recording as having a title request in flight. Claiming reports
/// the start; dropping releases the mark and reports the end, so every
/// request that started also reports its end on success, failure, or skip.
struct InFlight {
    set: Arc<Mutex<HashSet<String>>>,
    recording_id: String,
    progress: ProgressSink,
}

impl InFlight {
    fn claim(
        set: &Arc<Mutex<HashSet<String>>>,
        recording_id: &str,
        progress: ProgressSink,
    ) -> Option<Self> {
        if !set.lock().insert(recording_id.to_owned()) {
            return None;
        }
        progress(recording_id, true);
        Some(Self {
            set: Arc::clone(set),
            recording_id: recording_id.to_owned(),
            progress,
        })
    }
}

impl Drop for InFlight {
    fn drop(&mut self) {
        self.set.lock().remove(&self.recording_id);
        (self.progress)(&self.recording_id, false);
    }
}

impl TitleManager {
    pub fn new(storage: Arc<Storage>) -> Self {
        let (sender, receiver) = unbounded();
        let in_flight = Arc::new(Mutex::new(HashSet::new()));
        let worker_storage = Arc::clone(&storage);
        let worker_in_flight = Arc::clone(&in_flight);
        std::thread::Builder::new()
            .name("nota-title-worker".into())
            .spawn(move || worker_loop(receiver, worker_storage, worker_in_flight))
            .expect("无法启动 Nota 标题生成线程");
        Self {
            storage,
            sender,
            in_flight,
        }
    }

    /// Queues an automatic title after a transcription completed, when
    /// automatic titles are on and the recording still has its default name.
    pub fn after_transcription(&self, app: &AppHandle, recording_id: &str) {
        let eligible = (|| -> Result<bool> {
            let settings = self.storage.settings()?;
            Ok(settings.auto_title
                && settings.recording_title_model_id.is_some()
                && self.storage.recording_title_source(recording_id)? == TitleSource::Default)
        })()
        .unwrap_or(false);
        if eligible {
            let _ = self.sender.send(TitleJob {
                app: app.clone(),
                recording_id: recording_id.to_owned(),
            });
        }
    }

    pub fn is_generating(&self, recording_id: &str) -> bool {
        self.in_flight.lock().contains(recording_id)
    }

    /// Recordings with a title request in flight.
    pub fn generating(&self) -> Vec<String> {
        let mut ids: Vec<String> = self.in_flight.lock().iter().cloned().collect();
        ids.sort();
        ids
    }

    /// Generates and applies a title on the user's request.
    pub fn generate_manual(&self, app: &AppHandle, recording_id: &str) -> Result<TitleChange> {
        let _guard = InFlight::claim(&self.in_flight, recording_id, app_progress_sink(app))
            .context("正在为该录音生成标题，请稍候")?;
        generate(&self.storage, recording_id, Mode::Manual)?
            .context("录音状态已变化，未应用生成的标题")
    }
}

fn worker_loop(
    receiver: Receiver<TitleJob>,
    storage: Arc<Storage>,
    in_flight: Arc<Mutex<HashSet<String>>>,
) {
    while let Ok(job) = receiver.recv() {
        let Some(_guard) =
            InFlight::claim(&in_flight, &job.recording_id, app_progress_sink(&job.app))
        else {
            continue;
        };
        let event = match generate(&storage, &job.recording_id, Mode::Auto) {
            Ok(Some(change)) => Some(RecordingTitleEvent {
                recording_id: job.recording_id.clone(),
                change: Some(change),
                error: None,
            }),
            Ok(None) => None,
            Err(error) => Some(RecordingTitleEvent {
                recording_id: job.recording_id.clone(),
                change: None,
                error: Some(format!("{error:#}")),
            }),
        };
        if let Some(event) = event {
            let _ = job.app.emit("recording://title", event);
        }
    }
}

fn generate(storage: &Storage, recording_id: &str, mode: Mode) -> Result<Option<TitleChange>> {
    let started_at = Instant::now();
    let result = (|| -> Result<(Option<TitleChange>, String, String)> {
        let settings = storage.settings()?;
        let model_ref = settings
            .recording_title_model_id
            .context("请先在“语音转写”设置中选择标题模型")?;
        let credentials = storage.text_credentials(&model_ref)?;
        let provider_id = credentials.provider.id.clone();
        let model_id = credentials.provider.model_id.clone();
        if storage.recording_is_transcribing(recording_id)? {
            bail!("该录音正在转写，请等待转写结束后再生成标题");
        }
        let transcript = storage.transcript(recording_id)?;
        if transcript.status != TranscriptionStatus::Completed {
            bail!("该录音还没有完成的转写，无法生成标题");
        }
        let budget = excerpt_budget(credentials.provider.input_token_budget);
        let excerpt = build_excerpt(&transcript, budget);
        if excerpt.trim().is_empty() {
            bail!("转写内容为空，无法生成标题");
        }
        let input =
            format!("以下是会议转写摘录（开头部分，以及之后均匀抽取的句子）：\n\n{excerpt}");
        let reply = complete_text(&credentials, TITLE_INSTRUCTIONS, &input)?;
        let title = normalize_title_reply(&reply)?;
        let change = storage.apply_generated_title(recording_id, &title, mode == Mode::Auto)?;
        Ok((change, provider_id, model_id))
    })();
    let duration = started_at.elapsed().as_millis() as u64;
    match result {
        Ok((change, provider_id, model_id)) => {
            logging::info(
                "titles",
                if change.is_some() {
                    "title_applied"
                } else {
                    "title_skipped"
                },
                &[
                    Field::text(FieldKey::RecordingId, recording_id),
                    Field::text(FieldKey::ProviderId, provider_id),
                    Field::text(FieldKey::ModelId, model_id),
                    Field::text(FieldKey::Mode, mode.as_str()),
                    Field::number(FieldKey::DurationMs, duration),
                ],
            );
            Ok(change)
        }
        Err(error) => {
            logging::warn(
                "titles",
                "title_failed",
                &[
                    Field::text(FieldKey::RecordingId, recording_id),
                    Field::text(FieldKey::Mode, mode.as_str()),
                    Field::number(FieldKey::DurationMs, duration),
                    Field::text(FieldKey::ErrorCode, "title_generation_failed"),
                ],
            );
            Err(error)
        }
    }
}

/// Characters of transcript to send, bounded by the model's input budget.
fn excerpt_budget(input_token_budget: u32) -> usize {
    (input_token_budget as usize)
        .saturating_sub(PROMPT_RESERVE_TOKENS)
        .clamp(MIN_EXCERPT_CHARS, MAX_EXCERPT_CHARS)
}

fn char_len(value: &str) -> usize {
    value.chars().count()
}

fn truncate_chars(value: &str, max: usize) -> String {
    value.chars().take(max).collect()
}

/// Takes the opening sentences for half of the budget, then sentences
/// sampled evenly across the rest, in their original order. Speaker labels
/// are never included.
fn build_excerpt(transcript: &TranscriptDocument, budget: usize) -> String {
    let sentences: Vec<&str> = transcript
        .segments
        .iter()
        .map(|segment| segment.text.trim())
        .filter(|text| !text.is_empty())
        .collect();
    if sentences.is_empty() {
        return truncate_chars(transcript.text.trim(), budget);
    }
    let separator = 1;
    let mut lines = Vec::new();
    let mut used = 0;
    let mut next = 0;
    let head_budget = budget / 2;
    while next < sentences.len() {
        let length = char_len(sentences[next]);
        if used + length + separator > head_budget {
            if lines.is_empty() {
                lines.push(truncate_chars(sentences[next], head_budget));
                used = head_budget;
                next += 1;
            }
            break;
        }
        lines.push(sentences[next].to_owned());
        used += length + separator;
        next += 1;
    }
    let rest = &sentences[next..];
    if rest.is_empty() {
        return lines.join("\n");
    }
    let remaining = budget.saturating_sub(used + char_len(GAP_MARKER) + separator);
    let rest_chars: usize = rest.iter().map(|text| char_len(text) + separator).sum();
    let picked: Vec<&str> = if rest_chars <= remaining {
        rest.to_vec()
    } else {
        let average = (rest_chars / rest.len()).max(1);
        let count = (remaining / average).clamp(1, rest.len());
        let mut picked = Vec::new();
        let mut taken = 0;
        for index in 0..count {
            let sentence = rest[index * rest.len() / count];
            let length = char_len(sentence) + separator;
            if taken + length > remaining {
                continue;
            }
            taken += length;
            picked.push(sentence);
        }
        picked
    };
    if picked.is_empty() {
        return lines.join("\n");
    }
    if picked.len() < rest.len() {
        lines.push(GAP_MARKER.to_owned());
    }
    lines.extend(picked.into_iter().map(str::to_owned));
    lines.join("\n")
}

const WRAPPING: &[char] = &[
    '"', '\'', '“', '”', '‘', '’', '「', '」', '『', '』', '《', '》', '【', '】', '(', ')', '（',
    '）', '*', '`', '#',
];
const TRAILING: &[char] = &[
    '。', '.', '！', '!', '？', '?', '，', ',', '；', ';', '：', ':', '、',
];

/// Turns a model reply into a title: the first non-empty line without
/// quotes, a "标题" prefix, or trailing punctuation.
fn normalize_title_reply(reply: &str) -> Result<String> {
    let line = reply
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .unwrap_or_default();
    let mut title = line
        .trim_start_matches(['#', '*', '-', ' '])
        .trim()
        .to_owned();
    for prefix in ["标题：", "标题:", "Title:", "title:", "TITLE:"] {
        if let Some(rest) = title.strip_prefix(prefix) {
            title = rest.trim().to_owned();
        }
    }
    let mut trimmed = title.as_str();
    loop {
        let next = trimmed
            .trim_matches(|character: char| {
                WRAPPING.contains(&character) || character.is_whitespace()
            })
            .trim_end_matches(|character: char| TRAILING.contains(&character));
        if next == trimmed {
            break;
        }
        trimmed = next;
    }
    let title = trimmed.split_whitespace().collect::<Vec<_>>().join(" ");
    let title = truncate_chars(&title, MAX_TITLE_CHARS).trim().to_owned();
    if title.is_empty() {
        bail!("模型没有返回可用的标题");
    }
    Ok(title)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{AsrProviderKind, TranscriptSegment, TranscriptionProtocol};
    use std::collections::BTreeMap;

    fn transcript(sentences: &[&str], text: &str) -> TranscriptDocument {
        TranscriptDocument {
            recording_id: "meeting".into(),
            generation: 1,
            status: TranscriptionStatus::Completed,
            provider_name: "Test".into(),
            provider_kind: AsrProviderKind::FunAsr,
            model_id: "test".into(),
            speaker_count: None,
            protocol: TranscriptionProtocol::NotaBatchV1,
            voiceprint_analysis_supported: false,
            language: None,
            text: text.into(),
            segments: sentences
                .iter()
                .enumerate()
                .map(|(index, sentence)| TranscriptSegment {
                    start_ms: index as u64 * 1_000,
                    end_ms: index as u64 * 1_000 + 900,
                    text: (*sentence).into(),
                    speaker: Some("speaker_1".into()),
                })
                .collect(),
            speaker_names: BTreeMap::new(),
            speaker_assignments: BTreeMap::new(),
            completed_chunks: 1,
            total_chunks: 1,
            error_message: None,
            updated_at: "2026-12-04T00:00:00Z".into(),
            completed_at: None,
            hotword_list_name: None,
            hotword_count: 0,
            meeting_end_ms: None,
            hidden_segment_count: 0,
        }
    }

    #[test]
    fn a_title_request_reports_its_start_and_end_once() {
        let set = Arc::new(Mutex::new(HashSet::new()));
        let events = Arc::new(Mutex::new(Vec::new()));
        let sink = || -> ProgressSink {
            let events = Arc::clone(&events);
            Box::new(move |id: &str, generating| events.lock().push((id.to_owned(), generating)))
        };
        let guard = InFlight::claim(&set, "meeting", sink()).unwrap();
        assert!(set.lock().contains("meeting"));
        // A second request for the same recording is refused without events.
        assert!(InFlight::claim(&set, "meeting", sink()).is_none());
        let other = InFlight::claim(&set, "other", sink()).unwrap();
        drop(guard);
        drop(other);
        assert!(set.lock().is_empty());
        assert_eq!(
            *events.lock(),
            vec![
                ("meeting".to_owned(), true),
                ("other".to_owned(), true),
                ("meeting".to_owned(), false),
                ("other".to_owned(), false),
            ]
        );
    }

    #[test]
    fn short_transcripts_are_sent_whole_without_speakers() {
        let excerpt = build_excerpt(&transcript(&["开会了", "讨论预算", "散会"], ""), 4_000);
        assert_eq!(excerpt, "开会了\n讨论预算\n散会");
        assert!(!excerpt.contains("speaker"));
    }

    #[test]
    fn long_transcripts_keep_the_opening_and_sample_the_rest_in_order() {
        let sentences: Vec<String> = (0..400)
            .map(|index| format!("第{index:03}句内容"))
            .collect();
        let refs: Vec<&str> = sentences.iter().map(String::as_str).collect();
        let excerpt = build_excerpt(&transcript(&refs, ""), 600);
        assert!(char_len(&excerpt) <= 600, "{}", char_len(&excerpt));
        let lines: Vec<&str> = excerpt.lines().collect();
        assert_eq!(lines[0], "第000句内容");
        assert!(lines.contains(&GAP_MARKER));
        let indices: Vec<usize> = lines
            .iter()
            .filter(|line| **line != GAP_MARKER)
            .map(|line| line[3..6].parse().unwrap())
            .collect();
        assert!(indices.windows(2).all(|pair| pair[0] < pair[1]));
        assert!(*indices.last().unwrap() > 300);
    }

    #[test]
    fn an_overlong_first_sentence_is_truncated_and_text_is_the_fallback() {
        let long = "长".repeat(1_000);
        let excerpt = build_excerpt(&transcript(&[&long], ""), 600);
        assert_eq!(char_len(&excerpt), 300);
        assert_eq!(
            build_excerpt(&transcript(&[], "  全文内容  "), 600),
            "全文内容"
        );
    }

    #[test]
    fn budgets_follow_the_model_input_limit() {
        assert_eq!(excerpt_budget(32_768), 4_000);
        assert_eq!(excerpt_budget(1_536), 1_024);
        assert_eq!(excerpt_budget(600), 500);
    }

    #[test]
    fn replies_are_cleaned_into_a_single_title() {
        assert_eq!(
            normalize_title_reply("《Q4 路线评审》").unwrap(),
            "Q4 路线评审"
        );
        assert_eq!(
            normalize_title_reply("标题：“预算复盘会”。").unwrap(),
            "预算复盘会"
        );
        assert_eq!(
            normalize_title_reply("\n\n  **Title: Weekly sync** \nextra").unwrap(),
            "Weekly sync"
        );
        assert_eq!(normalize_title_reply("# 招聘   进度").unwrap(), "招聘 进度");
        assert_eq!(
            char_len(&normalize_title_reply(&"长".repeat(80)).unwrap()),
            40
        );
        assert!(normalize_title_reply(" \n「」。").is_err());
    }
}
