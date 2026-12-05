mod ai;
mod asr;
mod audio;
mod controller;
mod importer;
mod logging;
mod models;
mod paths;
mod pdf_export;
mod process_icons;
mod recording_overlay;
mod state_machine;
mod storage;
mod titles;
mod voiceprints;

pub fn run() {
    controller::run_app();
}
