// Release: hide the *parent* console (cargo run / debug builds still show one — that is expected).
// Prevents additional console window on Windows in release, DO NOT REMOVE!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
  heatiris_app_lib::run()
}
