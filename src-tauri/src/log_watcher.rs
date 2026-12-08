//! Tails the Path of Exile 2 `Client.txt` log and turns interesting lines into events.
//!
//! The watcher starts at the end of the file (the history can be many MB and is
//! irrelevant), polls for appended bytes, and handles truncation/rotation by
//! re-reading from the start when the file shrinks.

use regex::Regex;
use serde::Serialize;
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, LazyLock};
use std::thread;
use std::time::{Duration, Instant};

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum LogEvent {
    /// `Generating level 22 area "G2_4_2" with seed ...`
    #[serde(rename_all = "camelCase")]
    Area { area_id: String, area_level: u32 },
    /// `[SCENE] Set Source [The Lost City]`
    #[serde(rename_all = "camelCase")]
    Scene { name: String },
    /// `: Name (Class) is now level 22`
    #[serde(rename_all = "camelCase")]
    Level { character: String, class: String, level: u32 },
    /// `: Name has received +30 to [Spirit|Spirit].` or `: You have received 2 Passive Skill Points.`
    /// `text` has the `[Tag|Label]` markup reduced to its label and no trailing period.
    #[serde(rename_all = "camelCase")]
    Reward { character: Option<String>, text: String },
    /// `: Name has been slain.`
    #[serde(rename_all = "camelCase")]
    Death { character: String },
    /// `Closing game gracefully`
    GameClosed,
    /// New lines were written to the log (throttled), so the game is running.
    Activity,
}

static AREA_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(&format!(r#"{PREFIX}Generating level (\d+) area "([^"]+)""#)).unwrap());
static SCENE_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(&format!(r"{PREFIX}\[SCENE\] Set Source \[(.+)\]")).unwrap());
static LEVEL_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(&format!(r"{PREFIX}: (\S+) \(([^)]+)\) is now level (\d+)")).unwrap());

static REWARD_RE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(&format!(r"{PREFIX}: (?:(\S+) has received |You have received )(.+?)\.?$")).unwrap()
});
static DEATH_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(&format!(r"{PREFIX}: (\S+) has been slain\.")).unwrap());
static CLOSE_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(&format!(r"{PREFIX}Closing game gracefully")).unwrap());
/// `[Resistances|Cold Resistance]` → `Cold Resistance`, `[Charm]` → `Charm`.
static MARKUP_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\[(?:[^\]|]*\|)?([^\]]*)\]").unwrap());

/// Minimum time between two `Activity` events.
const ACTIVITY_EVERY: Duration = Duration::from_secs(20);

/// Every pattern is anchored to the start of the line's header (`<date> <time> <tick> <hex> [LEVEL Client N] `)
/// so chat/whisper text containing these phrases can't spoof an event.
const PREFIX: &str = r"^\S+ \S+ \d+ [0-9a-fA-F]+ \[\w+ Client \d+\] ";

pub fn parse_line(line: &str) -> Option<LogEvent> {
    if let Some(c) = AREA_RE.captures(line) {
        return Some(LogEvent::Area {
            area_id: c[2].to_string(),
            area_level: c[1].parse().ok()?,
        });
    }
    if let Some(c) = SCENE_RE.captures(line) {
        let name = c[1].trim().to_string();
        if name == "(null)" || name.is_empty() {
            return None;
        }
        return Some(LogEvent::Scene { name });
    }
    if let Some(c) = DEATH_RE.captures(line) {
        return Some(LogEvent::Death { character: c[1].to_string() });
    }
    if let Some(c) = REWARD_RE.captures(line) {
        return Some(LogEvent::Reward {
            character: c.get(1).map(|m| m.as_str().to_string()),
            text: MARKUP_RE.replace_all(&c[2], "$1").into_owned(),
        });
    }
    if CLOSE_RE.is_match(line) {
        return Some(LogEvent::GameClosed);
    }
    if let Some(c) = LEVEL_RE.captures(line) {
        return Some(LogEvent::Level {
            character: c[1].to_string(),
            class: c[2].to_string(),
            level: c[3].parse().ok()?,
        });
    }
    None
}

/// Default install locations to probe for Client.txt.
pub fn candidate_paths() -> Vec<PathBuf> {
    let mut out = Vec::new();
    let roots = [
        r"C:\Program Files (x86)\Steam\steamapps\common\Path of Exile 2",
        r"C:\Program Files\Steam\steamapps\common\Path of Exile 2",
        r"C:\Program Files (x86)\Grinding Gear Games\Path of Exile 2",
        r"C:\Program Files\Grinding Gear Games\Path of Exile 2",
        r"C:\Program Files\Epic Games\PathOfExile2",
    ];
    for r in roots {
        out.push(Path::new(r).join("logs").join("Client.txt"));
    }
    // Other Steam libraries on other drives.
    for drive in b'C'..=b'H' {
        let d = drive as char;
        for sub in [
            r"SteamLibrary\steamapps\common\Path of Exile 2",
            r"Steam\steamapps\common\Path of Exile 2",
            r"Games\Path of Exile 2",
        ] {
            out.push(PathBuf::from(format!(r"{d}:\{sub}")).join("logs").join("Client.txt"));
        }
    }
    out
}

pub fn detect_path() -> Option<String> {
    candidate_paths()
        .into_iter()
        .find(|p| p.is_file())
        .map(|p| p.to_string_lossy().into_owned())
}

/// Handle for a running watcher thread. Dropping it does not stop the thread; call `stop`.
pub struct WatchHandle {
    stop: Arc<AtomicBool>,
}

impl WatchHandle {
    pub fn stop(&self) {
        self.stop.store(true, Ordering::Relaxed);
    }
}

/// Splits complete lines out of `buf`, leaving any trailing partial line in place.
fn drain_lines(buf: &mut Vec<u8>) -> Vec<String> {
    let mut lines = Vec::new();
    while let Some(pos) = buf.iter().position(|&b| b == b'\n') {
        let raw: Vec<u8> = buf.drain(..=pos).collect();
        let s = String::from_utf8_lossy(&raw).trim_end_matches(['\r', '\n']).to_string();
        lines.push(s);
    }
    lines
}

pub fn spawn<F>(path: String, mut on_event: F, mut on_status: impl FnMut(bool, Option<String>) + Send + 'static) -> WatchHandle
where
    F: FnMut(LogEvent) + Send + 'static,
{
    let stop = Arc::new(AtomicBool::new(false));
    let stop_t = stop.clone();
    thread::spawn(move || {
        let mut pos: Option<u64> = None; // None = not yet opened; seek to end first time
        let mut carry: Vec<u8> = Vec::new();
        let mut was_ok: Option<bool> = None;
        let mut last_activity: Option<Instant> = None;
        while !stop_t.load(Ordering::Relaxed) {
            let result = (|| -> std::io::Result<()> {
                let mut f = File::open(&path)?;
                let len = f.metadata()?.len();
                let start = match pos {
                    None => len,
                    Some(p) if len < p => {
                        carry.clear();
                        0
                    }
                    Some(p) => p,
                };
                if len > start {
                    if last_activity.is_none_or(|t| t.elapsed() >= ACTIVITY_EVERY) {
                        last_activity = Some(Instant::now());
                        on_event(LogEvent::Activity);
                    }
                    f.seek(SeekFrom::Start(start))?;
                    let mut chunk = Vec::with_capacity((len - start) as usize);
                    f.by_ref().take(len - start).read_to_end(&mut chunk)?;
                    carry.extend_from_slice(&chunk);
                    for line in drain_lines(&mut carry) {
                        if let Some(ev) = parse_line(&line) {
                            on_event(ev);
                        }
                    }
                }
                pos = Some(len);
                Ok(())
            })();
            let ok = result.is_ok();
            if was_ok != Some(ok) {
                on_status(ok, result.err().map(|e| e.to_string()));
                was_ok = Some(ok);
            }
            thread::sleep(Duration::from_millis(400));
        }
    });
    WatchHandle { stop }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_area() {
        let l = r#"2026/12/05 14:03:19 617490312 2caa22f9 [DEBUG Client 28124] Generating level 22 area "G2_4_2" with seed 1466676539"#;
        assert_eq!(
            parse_line(l),
            Some(LogEvent::Area { area_id: "G2_4_2".into(), area_level: 22 })
        );
    }

    #[test]
    fn parses_scene_and_ignores_null() {
        let l = "2026/12/05 14:03:19 617490484 7fbd1225 [INFO Client 28124] [SCENE] Set Source [The Lost City]";
        assert_eq!(parse_line(l), Some(LogEvent::Scene { name: "The Lost City".into() }));
        let n = "2026/12/05 14:03:19 617490468 7fbd1225 [INFO Client 28124] [SCENE] Set Source [(null)]";
        assert_eq!(parse_line(n), None);
    }

    #[test]
    fn parses_level() {
        let l = "2026/12/05 14:04:37 617567609 3ef23348 [INFO Client 28124] : Exile (Tactician) is now level 22";
        assert_eq!(
            parse_line(l),
            Some(LogEvent::Level { character: "Exile".into(), class: "Tactician".into(), level: 22 })
        );
    }

    #[test]
    fn ignores_chat_spoofing_level_line() {
        // Chat lines are prefixed with "#"/"@"/etc and a name; a plain message shouldn't parse as area.
        let l = r#"2026/12/05 14:04:37 1 2a [INFO Client 1] #Someone: [DEBUG Client 1] Generating level 1 area "G4_1" with seed 1"#;
        assert_eq!(parse_line(l), None);
    }

    #[test]
    fn parses_rewards_and_strips_markup() {
        let r = |line: &str| parse_line(&format!("2026/12/04 23:08:05 563775656 3ef23348 [INFO Client 14908] : {line}"));
        let ev = |c: Option<&str>, t: &str| Some(LogEvent::Reward { character: c.map(Into::into), text: t.into() });
        assert_eq!(r("Exile has received +30 to [Spirit|Spirit]."), ev(Some("Exile"), "+30 to Spirit"));
        assert_eq!(r("Exile has received +1 [Charm] Slot."), ev(Some("Exile"), "+1 Charm Slot"));
        assert_eq!(
            r("Exile has received 30% increased Global [Armour], [Evasion] and [EnergyShield|Energy Shield]."),
            ev(Some("Exile"), "30% increased Global Armour, Evasion and Energy Shield")
        );
        assert_eq!(
            r("You have received 2 Weapon Set Passive Skill Points."),
            ev(None, "2 Weapon Set Passive Skill Points")
        );
    }

    #[test]
    fn parses_death_and_close() {
        let l = "2026/12/03 18:58:29 462399953 3ef23348 [INFO Client 33776] : Exile has been slain.";
        assert_eq!(parse_line(l), Some(LogEvent::Death { character: "Exile".into() }));
        let l = "2026/12/05 23:48:56 652626671 a1e41499 [INFO Client 14212] Closing game gracefully";
        assert_eq!(parse_line(l), Some(LogEvent::GameClosed));
        // Chat can't fake a death or a reward.
        let l = "2026/12/03 18:58:29 1 3e [INFO Client 1] #Troll: : Exile has been slain.";
        assert_eq!(parse_line(l), None);
        let l = "2026/12/03 18:58:29 1 3e [INFO Client 1] @From Troll: : You have received 2 Passive Skill Points.";
        assert_eq!(parse_line(l), None);
    }

    #[test]
    fn drains_partial_lines() {
        let mut b = b"one\r\ntwo\nthr".to_vec();
        assert_eq!(drain_lines(&mut b), vec!["one", "two"]);
        assert_eq!(b, b"thr");
    }

    #[test]
    fn tails_appended_lines_and_handles_truncation() {
        use std::io::Write;
        use std::sync::mpsc;
        let dir = std::env::temp_dir().join(format!("poe2c-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let p = dir.join("Client.txt");
        std::fs::write(&p, "old history line\n").unwrap();
        let (tx, rx) = mpsc::channel();
        let h = spawn(
            p.to_string_lossy().into_owned(),
            move |e| {
                if e != LogEvent::Activity {
                    let _ = tx.send(e);
                }
            },
            |_, _| {},
        );
        thread::sleep(Duration::from_millis(600));
        let mut f = std::fs::OpenOptions::new().append(true).open(&p).unwrap();
        writeln!(f, r#"2026/01/01 00:00:00 1 ab [DEBUG Client 1] Generating level 1 area "G1_1" with seed 1"#).unwrap();
        drop(f);
        let ev = rx.recv_timeout(Duration::from_secs(3)).unwrap();
        assert_eq!(ev, LogEvent::Area { area_id: "G1_1".into(), area_level: 1 });
        // Truncate (new session) and write fresh content.
        std::fs::write(&p, "2026/01/01 00:00:01 2 ab [INFO Client 1] [SCENE] Set Source [Clearfell]\n").unwrap();
        let ev = rx.recv_timeout(Duration::from_secs(3)).unwrap();
        assert_eq!(ev, LogEvent::Scene { name: "Clearfell".into() });
        h.stop();
        let _ = std::fs::remove_dir_all(&dir);
    }
}
