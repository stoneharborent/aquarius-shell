//! What the desktop itself tells about windows and screens, and how it makes
//! pictures. Three doors that are open on MiracleOS anyway:
//!
//! - our engine extension's `Pictures` on GNOME Shell: where every window is,
//!   front first, and pictures of an area of the screen, open menus included;
//! - Mutter's DisplayConfig: the screens, their size in points and their scale;
//! - the foreign-toplevel protocol ([`super::toplevels`]): which window has the
//!   keyboard.
//!
//! No portal is asked, so nobody has to answer "share your screen".

use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::Deserialize;
use zbus::blocking::Connection;
use zbus::zvariant::OwnedValue;

use crate::pixels::Canvas;

const SHELL: &str = "org.gnome.Shell";
const PICTURES_PATH: &str = "/io/github/stoneharborent/Miracle/Pictures";
const PICTURES: &str = "io.github.stoneharborent.Miracle.Pictures";
const DISPLAYS: &str = "org.gnome.Mutter.DisplayConfig";
const DISPLAYS_PATH: &str = "/org/gnome/Mutter/DisplayConfig";
const SAVER: &str = "org.gnome.ScreenSaver";
const SAVER_PATH: &str = "/org/gnome/ScreenSaver";

/// Our extension is off while the screen is locked.
pub const LOCKED: &str = "Stopped by the lock screen";
/// Up to test version 8 of MiracleOS our extension may answer nobody after the
/// screen was unlocked, until the next time. What helps, and how that is done.
const UNLOCK: &str =
    "Lock and unlock the screen\nOpen Search at the top, type “lock” and press Return. Unlock it, then try again.";

/// The longest edge of a picture the model gets. On a 200% screen the picture
/// is halved, which leaves one pixel for every point.
const LONGEST_EDGE: u32 = 1280;

/// How Firefox and our own browser end the title of a private window.
const UNTOLD: [&str; 2] = ["Private Browsing", "private window"];
/// Stands behind the app of such a window.
const PRIVATELY: &str = "/private";

pub type Rect = [f64; 4];

/// A window as the engine lists it, in points. The one in front comes first.
#[derive(Debug, Clone, Default, PartialEq, Deserialize)]
pub struct Win {
    pub id: u64,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub app: String,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

impl Win {
    pub fn rect(&self) -> Rect {
        [self.x, self.y, self.width, self.height]
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct Screen {
    pub connector: String,
    pub rect: Rect,
    pub scale: f64,
}

fn e<E: std::fmt::Display>(err: E) -> String {
    format!("desktop: {err}")
}

/// GNOME is there, but nobody answers at our extension's door.
fn is_shut(err: &zbus::Error) -> bool {
    matches!(err, zbus::Error::MethodError(name, ..) if name.as_str() == "org.freedesktop.DBus.Error.UnknownMethod")
}

/// Why that is. GNOME calls the screen locked only when the lock screen has
/// come all the way down, a third of a second after our extension is off.
fn why_shut(mut locked: impl FnMut() -> Option<bool>) -> &'static str {
    for _ in 0..20 {
        match locked() {
            Some(true) => return LOCKED,
            Some(false) => std::thread::sleep(Duration::from_millis(50)),
            None => break,
        }
    }
    UNLOCK
}

/// The app this window belongs to. A browser's private windows count as an app
/// of their own, so the agent can leave them alone and work in the others.
pub fn app_of(app: &str, title: &str) -> String {
    let privately = UNTOLD.iter().any(|end| title.ends_with(end));
    format!("{app}{}", if privately { PRIVATELY } else { "" })
}

pub fn is_untold(app: &str) -> bool {
    app.ends_with(PRIVATELY)
}

/// The app itself, also for a private window of it.
pub fn bare(app: &str) -> &str {
    app.strip_suffix(PRIVATELY).unwrap_or(app)
}

pub fn contains(r: Rect, x: f64, y: f64) -> bool {
    x >= r[0] && y >= r[1] && x < r[0] + r[2] && y < r[1] + r[3]
}

pub fn overlap(a: Rect, b: Rect) -> Option<Rect> {
    let (x1, y1) = (a[0].max(b[0]), a[1].max(b[1]));
    let (x2, y2) = ((a[0] + a[2]).min(b[0] + b[2]), (a[1] + a[3]).min(b[1] + b[3]));
    (x2 > x1 && y2 > y1).then_some([x1, y1, x2 - x1, y2 - y1])
}

type MonitorSpec = (String, String, String, String);
type ModeInfo = (String, i32, i32, f64, f64, Vec<f64>, HashMap<String, OwnedValue>);
type Monitor = (MonitorSpec, Vec<ModeInfo>, HashMap<String, OwnedValue>);
type Logical = (i32, i32, f64, u32, bool, Vec<MonitorSpec>, HashMap<String, OwnedValue>);
type DisplayState = (u32, Vec<Monitor>, Vec<Logical>, HashMap<String, OwnedValue>);

/// Screens in points. `layout_mode` 1 is GNOME's "logical" layout, where a
/// 200% screen is half as wide as it has dots; in the other one (2) it isn't.
fn screens_of(state: &DisplayState) -> Vec<Screen> {
    let flag = |m: &HashMap<String, OwnedValue>, k: &str| m.get(k).and_then(|v| bool::try_from(v).ok()) == Some(true);
    let logical_layout = state.3.get("layout-mode").and_then(|v| u32::try_from(v).ok()) != Some(2);
    state
        .2
        .iter()
        .filter_map(|(x, y, scale, transform, _, specs, _)| {
            let connector = specs.first()?.0.clone();
            let monitor = state.1.iter().find(|m| m.0.0 == connector)?;
            let mode = monitor.1.iter().find(|m| flag(&m.6, "is-current"))?;
            let (w, h) = if transform % 2 == 1 { (mode.2, mode.1) } else { (mode.1, mode.2) };
            let by = if logical_layout { *scale } else { 1.0 };
            Some(Screen {
                connector,
                rect: [*x as f64, *y as f64, (w as f64 / by).round(), (h as f64 / by).round()],
                scale: *scale,
            })
        })
        .collect()
}

pub struct Desk {
    bus: Connection,
    /// Pictures pass through here for an instant. In memory, not on the disk.
    dir: PathBuf,
    serial: u64,
}

impl Desk {
    pub fn connect(bus: Connection, runtime: &Path) -> Result<Desk, String> {
        let dir = runtime.join("miracle-agent").join(format!("eyes-{}", std::process::id()));
        fs::create_dir_all(&dir).map_err(e)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&dir, fs::Permissions::from_mode(0o700)).map_err(e)?;
        }
        Ok(Desk { bus, dir, serial: 0 })
    }

    pub fn windows(&self) -> Result<Vec<Win>, String> {
        let reply = self
            .bus
            .call_method(Some(SHELL), PICTURES_PATH, Some(PICTURES), "Windows", &())
            .map_err(|err| if is_shut(&err) { why_shut(|| self.is_locked()).into() } else { e(err) })?;
        let text: String = reply.body().deserialize().map_err(e)?;
        let mut all: Vec<Win> = serde_json::from_str(&text).map_err(e)?;
        all.iter_mut().for_each(|w| w.app = app_of(&w.app, &w.title));
        Ok(all)
    }

    /// Nothing on a computer that has no lock screen.
    fn is_locked(&self) -> Option<bool> {
        let reply = self.bus.call_method(Some(SAVER), SAVER_PATH, Some(SAVER), "GetActive", &());
        reply.ok()?.body().deserialize().ok()
    }

    pub fn screens(&self) -> Result<Vec<Screen>, String> {
        let reply = self
            .bus
            .call_method(Some(DISPLAYS), DISPLAYS_PATH, Some(DISPLAYS), "GetCurrentState", &())
            .map_err(e)?;
        let body = reply.body();
        let state: DisplayState = body.deserialize().map_err(e)?;
        Ok(screens_of(&state))
    }

    /// A picture of a part of the screen (whole points), as sharp as the screen.
    pub fn picture(&mut self, area: [i32; 4]) -> Result<Canvas, String> {
        self.serial += 1;
        let file = self.dir.join(format!("{}.png", self.serial));
        let name = file.to_str().ok_or("desktop: the folder for pictures has an odd name")?;
        let taken = self
            .bus
            .call_method(Some(SHELL), PICTURES_PATH, Some(PICTURES), "Take", &(name, 0u64, area.to_vec()));
        let data = fs::read(&file);
        let _ = fs::remove_file(&file);
        taken.map_err(e)?;
        decode(&data.map_err(e)?)
    }
}

impl Drop for Desk {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.dir);
    }
}

pub fn decode(data: &[u8]) -> Result<Canvas, String> {
    let mut decoder = png::Decoder::new(std::io::Cursor::new(data));
    decoder.set_transformations(png::Transformations::normalize_to_color8());
    let mut reader = decoder.read_info().map_err(e)?;
    let mut raw = vec![0; reader.output_buffer_size().ok_or("desktop: a picture too large")?];
    let info = reader.next_frame(&mut raw).map_err(e)?;
    raw.truncate(info.buffer_size());
    let rgb: Vec<u8> = match info.color_type {
        png::ColorType::Rgb => raw,
        png::ColorType::Rgba => raw.chunks_exact(4).flat_map(|p| [p[0], p[1], p[2]]).collect(),
        png::ColorType::Grayscale => raw.iter().flat_map(|v| [*v; 3]).collect(),
        png::ColorType::GrayscaleAlpha => raw.chunks_exact(2).flat_map(|p| [p[0]; 3]).collect(),
        png::ColorType::Indexed => return Err("desktop: an odd kind of picture".into()),
    };
    Ok(Canvas {
        width: info.width,
        height: info.height,
        rgb,
    })
}

/// Small enough for the model, by whole steps, so text stays readable.
pub fn fit(canvas: Canvas) -> Canvas {
    let steps = canvas.width.max(canvas.height).div_ceil(LONGEST_EDGE).max(1);
    let width = canvas.width / steps;
    canvas.fit_width(width.max(1))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn state(layout: u32, scale: f64, transform: u32) -> DisplayState {
        let spec = |c: &str| (c.to_string(), "Apple".to_string(), "Panel".to_string(), "1".to_string());
        let mode = |w, h, now: bool| {
            let mut props = HashMap::new();
            if now {
                props.insert("is-current".to_string(), OwnedValue::from(true));
            }
            (format!("{w}x{h}"), w, h, 60.0, scale, vec![1.0, 2.0], props)
        };
        let mut props = HashMap::new();
        props.insert("layout-mode".to_string(), OwnedValue::from(layout));
        (
            7,
            vec![(spec("eDP-1"), vec![mode(1204, 753, false), mode(2408, 1506, true)], HashMap::new())],
            vec![(0, 0, scale, transform, true, vec![spec("eDP-1")], HashMap::new())],
            props,
        )
    }

    #[test]
    fn a_private_window_is_an_app_of_its_own() {
        for title in ["Browse, private window", "Mail — Mozilla Firefox Private Browsing", "Mozilla Firefox Private Browsing"] {
            assert!(is_untold(&app_of("web", title)), "{title}");
        }
        for title in ["Mail — Browse", "Private Browsing — Mozilla Firefox", "A private window — Browse", ""] {
            assert_eq!(app_of("web", title), "web", "{title}");
        }
    }

    #[test]
    fn a_screen_at_200_percent_has_half_as_many_points_as_dots() {
        let s = &screens_of(&state(1, 2.0, 0))[0];
        assert_eq!((s.connector.as_str(), s.rect, s.scale), ("eDP-1", [0.0, 0.0, 1204.0, 753.0], 2.0));
        assert_eq!(screens_of(&state(2, 2.0, 0))[0].rect, [0.0, 0.0, 2408.0, 1506.0]);
        assert_eq!(screens_of(&state(1, 2.0, 1))[0].rect, [0.0, 0.0, 753.0, 1204.0], "turned on its side");
    }

    #[test]
    fn pictures_shrink_by_whole_steps() {
        let size = |w, h| {
            let c = fit(Canvas::black(w, h));
            (c.width, c.height)
        };
        assert_eq!(size(2408, 1506), (1204, 753));
        assert_eq!(size(1280, 800), (1280, 800));
        assert_eq!(size(700, 1500), (350, 750), "a tall one counts by its height");
    }

    #[test]
    fn a_png_becomes_plain_colours() {
        let mut out = Vec::new();
        {
            let mut enc = png::Encoder::new(&mut out, 2, 1);
            enc.set_color(png::ColorType::Rgba);
            enc.set_depth(png::BitDepth::Eight);
            enc.write_header()
                .unwrap()
                .write_image_data(&[1, 2, 3, 255, 4, 5, 6, 0])
                .unwrap();
        }
        assert_eq!(decode(&out).unwrap().rgb, vec![1, 2, 3, 4, 5, 6]);
        assert!(decode(b"not a picture").is_err());
    }

    #[test]
    fn the_engines_list_is_read_as_it_comes() {
        let text = r#"[{"id":928608239,"title":"Calculator","app":"org.gnome.Calculator","x":460,"y":92,"width":360,"height":616}]"#;
        let list: Vec<Win> = serde_json::from_str(text).unwrap();
        assert_eq!(list[0].rect(), [460.0, 92.0, 360.0, 616.0]);
    }

    #[test]
    fn a_door_that_nobody_answers() {
        let asked = zbus::Message::method_call(PICTURES_PATH, "Windows").unwrap().build(&()).unwrap();
        let shut = |name: &str, words: &str| {
            let error = zbus::Message::error(&asked.header(), name).unwrap().build(&words).unwrap();
            is_shut(&zbus::Error::from(error))
        };
        // What gjs answered behind one that had gone deaf, and behind one that wasn't there.
        assert!(shut("org.freedesktop.DBus.Error.UnknownMethod", "No such method “Windows”"));
        assert!(shut("org.freedesktop.DBus.Error.UnknownMethod", "Object does not exist at path “/io”"));
        assert!(!shut("org.freedesktop.DBus.Error.NoReply", "too late"));
    }

    #[test]
    fn a_locked_screen_is_told_from_a_deaf_door() {
        let mut answers = [Some(false), Some(false), Some(true)].into_iter();
        assert_eq!(why_shut(|| answers.next().unwrap()), LOCKED);
        assert_eq!(why_shut(|| Some(false)), UNLOCK);
        assert_eq!(why_shut(|| None), UNLOCK);
    }
}
