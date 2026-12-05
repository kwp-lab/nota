# Nota Visual Design System

- Status: Accepted
- Last updated: 2026-11-28
- Owners: Nota maintainers

This specification is the source of truth for Nota's in-product visual
language. It covers the Windows desktop client, including auxiliary windows.
It is intentionally separate from marketing artwork and release assets.

## Product Character

Nota should feel calm, trustworthy, local, and precise. The visual language
uses warm neutral surfaces and a restrained jade accent so recording state and
meeting content remain more prominent than decoration. Interfaces should feel
native to Windows 11 without impersonating a Microsoft product.

The foundation follows the Windows typography and four-pixel spacing ideas in
[Fluent 2](https://fluent2.microsoft.design/), while Nota owns its palette,
component styling, and product identity. Accessible interaction primitives may
come from [Radix](https://www.radix-ui.com/primitives); adopting a primitive
does not authorize importing that library's default visual identity.

## Sources of Truth

1. `src/design-tokens.css` contains executable global and semantic tokens.
2. This document defines when each token and component treatment is used.
3. Shared React components and CSS component classes encode recurring UI
   patterns.
4. Individual pages must not invent a parallel color or type system.

The token dependency direction is:

```mermaid
flowchart LR
    F["Foundations<br/>type, color, spacing, shape"] --> S["Semantic tokens<br/>text, surface, border, action"]
    S --> C["Shared components<br/>button, menu, tooltip, dialog"]
    C --> P["Product pages"]
```

## Typography

Use `Segoe UI Variable` on supported Windows versions, then `Segoe UI` and
`Microsoft YaHei UI` as fallbacks. Chinese and Latin content must use the same
semantic type roles. Read-only code and structured request previews use the
shared `--font-family-mono` stack; ordinary controls and content must not use
the monospace role.

Read-only JSON trees use the shared `JsonTreeView` component and the
`--color-syntax-*` semantic roles for keys, strings, numbers, booleans, nulls,
and punctuation. Long values must wrap, nested values must remain keyboard
expandable, and product pages must not import a third-party JSON theme.

| Role | Size / line height | Weight | Usage |
|---|---|---|---|
| Caption | 12 / 16 px | 400 or 600 | Tooltips, timestamps, badges, secondary metadata, dense toolbar actions |
| Body | 14 / 20 px | 400 | Menus, controls, forms, ordinary copy |
| Body strong | 14 / 20 px | 600 | Button labels, list titles, emphasized body text |
| Body large | 18 / 24 px | 400 or 600 | Prominent values and compact window headings |
| Subtitle | 20 / 28 px | 600 | Section and panel headings |
| Title | 28 / 36 px | 600 | Page headings |
| Large title | 40 / 52 px | 600 | Exceptional hero content only |

Rules:

- Product UI text must not be smaller than Caption. Do not introduce 8–11 px
  text to fit a layout; revise the layout instead.
- Tooltips use Caption. Context menus and form controls use Body.
- Use regular, medium, semibold, or bold token weights. Avoid intermediate
  values such as 550 or 650.
- Sentence case is preferred. Weight and semantic color establish hierarchy;
  all-caps text and letter spacing must not be used as substitutes.

## Color

Components consume semantic tokens, not literal colors. The principal roles
are:

| Role family | Intended use |
|---|---|
| `--color-text-*` | Text and foreground hierarchy |
| `--color-surface-*` | Canvas, panels, raised surfaces, hover and status fills |
| `--color-border-*` | Structural, subtle, strong, and status borders |
| `--color-control-*` | Primary, secondary, and destructive actions |
| `--color-icon-*` | Neutral and brand icon hierarchy |

The jade brand color is reserved for primary actions, selected state,
keyboard focus, and positive active state. Warning, danger, success, and info
must use their semantic roles and must not be communicated by color alone.

Normal text must reach a contrast ratio of at least 4.5:1. Large text must
reach at least 3:1. Focus indicators and meaningful non-text controls must be
visually distinguishable in every state.

## Spacing and Layout

Use the four-pixel token rhythm in `src/design-tokens.css`. Half steps of 2,
6, and 10 px are allowed only for compact alignment and icon optical balance.

- 4–8 px: tightly related content inside a control.
- 12–16 px: normal component padding and related groups.
- 20–24 px: sections and panel boundaries.
- 28–32 px: page-level separation.
- 40 px and above: exceptional layout separation.

Fixed dimensions may be used for media, window constraints, grid tracks, or
control geometry, but surrounding spacing must use tokens.

## Shape, Elevation, and Motion

- Small radius (6 px): menu items, tags, compact controls.
- Medium radius (8 px): standard buttons and inputs.
- Large radius (12 px): cards, dialogs, and panels.
- Extra-large radius (16 px): major containers only.
- Fully rounded geometry is limited to avatars, status dots, pills, and round
  playback controls.
- Use the four elevation tokens. Do not encode arbitrary shadow colors in
  component CSS.
- Motion should explain state change. Use the fast or normal duration token
  for transitions, and honor `prefers-reduced-motion`.
- `--motion-duration-highlight` (1,200 ms) is reserved for a one-time fade
  that marks content Nota changed while the user may have been looking
  elsewhere, such as a generated recording title. It is never used for hover,
  focus, or ordinary transitions.
- Pending work on one item uses Lucide `LoaderCircle` with the shared
  `spinning` animation next to that item, not a full overlay. Reduced motion
  stops the rotation.

## Controls and Iconography

Lucide remains Nota's product icon set. Use 14 px icons in compact controls,
16 px by default, and 20 px for navigation or prominent status. Icon-only
buttons need an accessible name and an `AppTooltip`; visible text buttons do
not need a duplicate tooltip.

Application identity is not a Lucide action icon. The sidebar imports the
packaged `src-tauri/icons/128x128.png` directly, with no replacement glyph,
extra background or clipped silhouette. Installer, window and tray icons use
the same packaged microphone artwork; the tray embeds `icons/32x32.png`.
Idle/completed/recovering tray states show the unmodified app mark. Recording,
preparing and finalizing add a lower-right recording-red badge; paused adds
a paused-amber badge. Interrupted/error states and pending capture decisions
show a warning-amber badge, with pending decisions taking priority. Badges have
an anti-aliased light separator and use native equivalents of the existing
status color tokens. Existing tooltip/menu text supplies the precise state.

| Control | Standard |
|---|---|
| Compact icon button | 28 px minimum visual target, 14 px icon |
| Compact text button | 34 px high, Caption strong label, 14 px icon |
| Default icon button | 32 px minimum visual target, 16 px icon |
| Default button/input | 32–36 px high, Body or Body strong label |
| Tooltip | Caption, shown on hover and keyboard focus |
| Context menu item | Body, 32 px minimum height |

Disabled controls must remain identifiable, expose an explanation when the
reason is not obvious, and must not rely on reduced opacity as their only
state distinction.

Compact text buttons are reserved for dense toolbars and inline status banners.
Use the shared `button compact` variant instead of recreating its dimensions in
page-specific CSS.

## Component and Page Rules

- Reuse an existing shared component or class before adding page-specific
  variants.
- New component variants must be named by purpose (`danger`, `secondary`,
  `compact`), not by a literal appearance (`red`, `12px`, `dark-gray`).
- Page CSS may control composition and layout, but shared component anatomy,
  type, color, state, radius, and elevation belong to shared styles.
- Portalled UI such as tooltips, menus, dialogs, and popovers must use tokens
  and must appear above scroll containers without being clipped.
- Keyboard focus must be visible. Hover-only behavior is not sufficient.

### Capture Target Select

The application capture picker uses an anchored, non-modal dialog opened by
a button with `aria-haspopup="dialog"` and expanded state. Each application
row contains separate selection and hide buttons, never an interactive
control nested in a listbox option. Arrow keys, Home/End, and title/filename
typeahead move among selection buttons; Tab reaches the independent hide
actions and management footer. Escape and selection restore trigger focus;
outside clicks or focus leaving the panel dismiss it without stealing focus.
Removing a row moves focus to a remaining row or the management footer.

The closed trigger remains one line and shows the selected application icon
beside the executable/title label. The portalled list shows the window title
as Body text and the executable filename as Caption metadata; both truncate
without displacing the icon, selected marker, or compact hide button. The
footer always exposes “管理已隐藏应用（N）”, including when no candidate remains.
Hide buttons have accessible names and `AppTooltip`. Successful hiding uses
the existing toast action treatment for an eight-second undo opportunity.

Application icons use the existing 20 px icon role with a subtle structural
border. They are decorative to assistive technology. When Windows cannot
provide an icon, use the neutral Lucide `AppWindow` fallback rather than an
empty or broken image. A target that stops running retains its last in-memory
icon and appends “（未运行）”; this visual state must not select another target.
The picker must continue to expose a visible focus ring, an accessible label,
and distinct highlighted, selected, empty, and refreshing states.

Recording and saving settings includes an “已隐藏的录音来源” section with
filename entry, current-application suggestions, validation feedback, and
per-name restore buttons. It uses existing input, compact button, settings
card, helper-text and error roles without introducing new visual tokens.
Copy explains that matching covers all same-name processes and affects only
the specified-application list, not system-audio capture.

### Audio Level Feedback

Main-window level meters and the floating waveform share the display mapping
in `src/audio-level.ts`: relative RMS is converted to decibels and mapped
from -60 to 0 dB onto the 0–1 visual range. For example, RMS 0.01 displays
at about one-third scale instead of one percent. Do not add a separate
high-amplitude gate in the waveform or map linear RMS directly to bar width.
Silence and values at or below the floor stay empty/flat; stronger input
must produce monotonically stronger feedback. Unavailable sources display
an empty meter and retain their existing health label.

### Floating Recording Card

The undecorated recording window uses a 216×56 logical-pixel compact surface,
growing to 136 px for controls or 208 px for errors. Its default appearance
contains only a drag grip, a continuous fine waveform, and elapsed time.
It uses existing primary surface, structural border, large radius and
Caption roles. The `--color-recording-activity` role aliases text-brand for
the waveform and represents audio activity without the red recording badge
used by the tray. It must not blink, pulse red, or display a meeting title.

The waveform reacts to actual volume, rises quickly and decays smoothly to
one horizontal line on silence. Silence never hides the elapsed timer.
Paused state uses a dashed line and “已暂停”, saving uses “正在保存”, and a
retained fault exposes concise text and the main-window action. Reduced
motion freezes the lateral phase and uses less frequent amplitude updates.
The native snapshot owns elapsed time; UI animation must not invent time.

Clicking the signal or activating it from the keyboard expands pause/resume,
stop/save, and open-main icon actions. Each has an accessible name and
`AppTooltip`; Escape collapses normal controls and restores signal focus.
The visible drag grip supports pointer dragging and arrow-key nudging.
Expanded fault feedback cannot be dismissed into an apparently healthy
card. Tooltips use compact wrapping to fit the small window.

### Settings Center

Settings is a full-height workspace inside the application shell. The global
application sidebar remains visible, while the normal page header and footer
are removed so the settings hierarchy owns the available height.

- The settings category navigation is a persistent `200 px` grid track. It
  never collapses or hides, including on model-provider and template
  management routes. A selected management route highlights its parent
  category; 模型供应商 is its own category and has no back button.
- Ordinary preference pages use one readable column of stacked
  `SettingsCard` rows. A card contains one icon, a primary label, optional
  supporting text, and one trailing control or navigation affordance. It must
  not become a second nested navigation system.
- Provider and template management pages use three conceptual columns: the
  persistent category navigation, a `260 px` resource list, and a scrollable
  detail editor. The model-provider editor places the provider's connection
  fields and their save actions first, then a 模型 section: one bordered row
  per model with a type badge, a success-toned badge for the feature that uses
  it, and labeled compact 测试, 编辑, and 删除 buttons. Adding or editing a model
  opens one dashed inline form with its own test and save actions.
- The Alibaba Cloud Model Studio editor keeps its speech model fixed while
  making the API root editable. Concise helper text is programmatically
  associated with that URL field and explains the required HTTPS `/api/v1`
  form.
- A recording-action menu item that cannot run stays visible and disabled,
  with its reason as a muted caption line under the label.
- Feature pages and the AI generation dialog select a model from one native
  select with an option group per provider and labels in the form
  "供应商 / 模型 ID". Models of a provider missing a required key are disabled
  and labeled 缺少 API Key.
- Explicit-save editors keep their actions in a stable detail footer. Built-in
  templates use the same detail region in a read-only state; custom templates
  may be edited, saved, or archived.
- At the `980 px` minimum application width, the category and resource tracks
  reduce to approximately `168 px` and `220 px`. Multi-column forms become one
  column. The category navigation remains visible and no settings route may
  introduce horizontal page overflow.
- The category list, resource list, and detail region own independent vertical
  scrolling where needed. Chinese long text may wrap in descriptions, while
  paths and compact resource metadata use tokenized truncation treatments.

Settings uses existing semantic surface, border, status, spacing, and focus
roles. The workspace geometry does not introduce a new visual token role.

### Recording Detail Workspace

Recording titles show title generation in place:

- While a title is being generated, the list row's title line ends with a
  14 px spinning `LoaderCircle`, and the detail heading adds a 16 px one
  followed by a muted caption "正在生成标题…". The title truncates before the
  indicator, so the indicator stays visible and the row height does not
  change.
- After a generated title or an undo is applied, the title gets a
  `--color-surface-brand` background with the small radius and a small inline
  padding, which fades out over `--motion-duration-highlight`. With reduced
  motion the background stays for the same time and then disappears without
  a fade.

Speaker management defaults to a plain **本场显示名称** input with concise scope
help: the label survives restart but belongs only to this recording and selected
transcript version. **从声纹库选择已有人员** uses a native disclosure and existing
select styling. Editing a linked name makes it local rather than renaming the
person. Per-speaker, default-off enrollment sits beside that person's naming
controls, requires an eligible analyzed sample and name, and is absent for
unsupported transcription providers. The stable footer summarizes selected
enrollments and saves all explicit patches; it has no global enrollment switch.
These controls reuse the existing form, helper-text, checkbox, and spacing
roles without introducing new design tokens.

The recording library uses the full application height with the main sidebar
retained and the redundant global header/footer removed. The record list is a
280 px track (240 px at widths up to 1100 px). The icon button before the detail
title toggles only that track, with matching tooltip and accessible labels
“折叠录音列表” / “展开录音列表”. It exposes the list's expanded state and remains
available when the list is hidden.
The compact title, detail tabs, contextual toolbar, reading region, and native
audio player follow DOM order. The list and reading region scroll independently;
the outer detail pane must not scroll. Playback remains mounted across tabs.
The recording list uses compact two-line rows rather than individual cards. A
row contains a regular-weight, single-line recording title followed by a
two-ended metadata line: date and duration stay at the leading edge, while a
compact semantic transcription badge aligns to the trailing edge. Long titles
truncate with an ellipsis without displacing the fixed quick-play action; the
full title remains available to assistive technology and on pointer hover. File
size remains available in the selected recording header instead of being
repeated throughout the list. Status badges use Caption text, a small radius,
semantic foreground/surface colors, and a subtle border instead of relying on
text color alone. Quiet inter-row spacing, comfortable vertical padding, and
subtle inset hairline separators establish rhythm without turning rows into
individual cards or restoring a permanent leading icon. Separators sit between
rows and disappear when a row is hovered, selected, or owns an open context
menu so the interactive surface reads as one unit. Hover uses the translucent
white interaction surface; selection and an open context menu use the solid
raised white surface without restoring card borders or shadows. The quick-play
action appears for hover, keyboard focus,
selection, or active playback, and Space toggles playback for the focused row.
Its compact trailing slot remains reserved so row content does not shift when
the action appears. The list scrollbar uses a narrow neutral thumb on a
transparent track while retaining a visible high-contrast fallback.

Transcript sentences are rows with fixed inline padding and a medium radius, so
the hover surface never shifts text. Hover and keyboard focus inside a row use
`--color-surface-subtle`, because the translucent white list hover is not
visible on the primary reading surface. The timestamp is a brand-tinted
button: hover and keyboard focus deepen it to `--color-surface-brand-strong`
with brand text and fade in a compact Lucide `Play` icon whose slot is always
reserved, focus adds the standard focus ring, and press uses the primary
control fill. Its accessible name states the action, such as "从 00:00:12
开始播放", so it needs no tooltip. The trailing "在此处结束会议" icon action
(Lucide `FlagTriangleRight`) appears with row hover or focus in a reserved
slot. The meeting-end status row uses a dashed default border, muted Caption
text, and a compact secondary "恢复全部" button. Reduced motion removes these
transitions.

AI documents use shared select styling for document/version selection instead
of a permanent nested document sidebar. The document selector may grow to a
bounded readable width; the version selector stays narrower, and both truncate
before displacing the trailing action group. The new-document action (Lucide
`Plus`) leads that group, followed by the new-version action (Lucide
`CopyPlus`) and Markdown copying; all stay
directly available as icon-only controls with accessible names and custom
tooltips. PDF export follows Markdown copying and uses a download-document icon;
its in-progress state replaces that icon with the shared spinner and disables
repeat submission. Successful export uses the existing transient success-toast
pattern with a clearly labelled “打开文件夹” action; it does not open Explorer
without a second user action. Generation details and low-frequency file actions
use the keyboard-accessible disclosure; the disclosure remains the final trailing
control. Generation details open in
a right-hand native dialog drawer with focus containment and restoration. The
new-document dialog shows the template selector without outcome suffixes; the
new-version dialog names the target document in its title and has no template
selector. Generation configuration dialogs
retain their original fields and controls. Their rounded outer shell clips overflow;
only the active form/request panel scrolls, leaving the title, tabs and footer
visible. Scrollbars stay inside the shell padding, clear of its rounded corners.
Close controls use Lucide `X`; JSON tree disclosure slots use the bundled Lucide
chevron SVG as a semantic-color CSS mask without replacing tree keyboard behavior.
Both generation overlays dismiss on primary clicks that start and end on their
backdrop. Inside clicks and text-selection drags must not dismiss them; generation
submission disables close, cancel and backdrop dismissal together.

The AI document preview centers its rendered Markdown within
`--layout-reading-width-document` (960 px). At the 14 px Body size this holds
roughly 68 Chinese characters per line and leaves room for meeting tables on
wide displays; narrower panes use their full width.

AI document printing is a content surface, not a screenshot of application
chrome. Print output uses A4 portrait pages, the platform UI/display/monospace
font stacks, existing type and reading-line-height tokens, and a centered body
no wider than 80 characters. Headings keep clear hierarchy, code and tables wrap
inside the page, semantic syntax colors and subtle backgrounds are preserved,
and page breaks avoid separating a heading from its following content. Remote
images retain the same safe placeholder used in the preview. The sidebar,
toolbar, player, dialogs, and other application UI never appear in the PDF.
The first visible Markdown H1 supplies both the sanitized suggested filename
and PDF document title; documents without an H1 fall back to their stored title.

At 1280×800 and 980×640, normal completed-document content targets at least
70% and 60% of workspace height respectively. Necessary warnings may reduce
that area. Controls must not wrap into multiple toolbar rows, and long titles,
models, and paths must not cause page-level horizontal overflow. Use existing
semantic tokens; do not shrink body type to achieve density. The playback
footer contains only playback controls. Network-use disclosure belongs at the
transcription or AI-generation action boundary, not beneath local playback.

## Change and Review Checklist

For every visual change:

1. Identify the semantic role before selecting a token.
2. Reuse or extend a shared component pattern.
3. Verify normal, hover, focus, disabled, loading, empty, error, and long-text
   states that apply.
4. Verify Chinese copy, 125% Windows display scaling, and keyboard navigation.
5. Run `npm run check:design` and the checks appropriate to the changed area.
6. Update this document and the token file together when the visual language
   gains a new durable role.
