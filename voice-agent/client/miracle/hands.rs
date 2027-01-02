//! A real mouse and a real keyboard, handed out by the engine to a remote
//! desktop. The same door GNOME's own remote login uses, without its dialog.
//!
//! Where to click is a place in a stream of the screen. Nobody looks at that
//! stream; it only has to be there.
//!
//! Nothing here knows what may be clicked. [`super::world`] checks that first.

use std::collections::HashMap;
use std::thread::sleep;
use std::time::Duration;

use serde::Serialize;
use zbus::Message;
use zbus::blocking::Connection;
use zbus::message::Flags;
use zbus::zvariant::{DynamicType, OwnedObjectPath, OwnedValue, Value};

use super::desk::{Rect, Screen, contains};
use super::stop;
use crate::input::{Op, ops};
use crate::keysyms;
use freefall_client_core::plan::PlannedEvent;

const REMOTE: &str = "org.gnome.Mutter.RemoteDesktop";
const REMOTE_PATH: &str = "/org/gnome/Mutter/RemoteDesktop";
const REMOTE_SESSION: &str = "org.gnome.Mutter.RemoteDesktop.Session";
const CAST: &str = "org.gnome.Mutter.ScreenCast";
const CAST_PATH: &str = "/org/gnome/Mutter/ScreenCast";
const CAST_SESSION: &str = "org.gnome.Mutter.ScreenCast.Session";

/// Between two things of one order. A person is slower, and apps count on it.
const BEAT: Duration = Duration::from_millis(20);
/// A drag is noticed only when the mouse travels.
const GLIDE_STEPS: u32 = 12;
const GLIDE_BEAT: Duration = Duration::from_millis(16);

type Options<'a> = HashMap<&'a str, Value<'a>>;

struct Stream {
    rect: Rect,
    /// The stream counts in dots, the desktop in points.
    scale: f64,
    path: OwnedObjectPath,
}

pub struct Hands {
    bus: Connection,
    session: OwnedObjectPath,
    streams: Vec<Stream>,
    at: Option<(f64, f64)>,
    button_down: bool,
}

fn e<E: std::fmt::Display>(err: E) -> String {
    format!("mouse and keys: {err}")
}

impl Hands {
    pub fn connect(bus: Connection, screens: &[Screen]) -> Result<Hands, String> {
        let session: OwnedObjectPath = bus
            .call_method(Some(REMOTE), REMOTE_PATH, Some(REMOTE), "CreateSession", &())
            .map_err(e)?
            .body()
            .deserialize()
            .map_err(e)?;
        let mut hands = Hands {
            bus,
            session,
            streams: Vec::new(),
            at: None,
            button_down: false,
        };
        let id: OwnedValue = hands
            .bus
            .call_method(
                Some(REMOTE),
                hands.session.as_str(),
                Some("org.freedesktop.DBus.Properties"),
                "Get",
                &(REMOTE_SESSION, "SessionId"),
            )
            .map_err(e)?
            .body()
            .deserialize()
            .map_err(e)?;
        let id = String::try_from(id).map_err(e)?;
        let with: Options = HashMap::from([("remote-desktop-session-id", Value::from(id))]);
        let cast: OwnedObjectPath = hands
            .bus
            .call_method(Some(CAST), CAST_PATH, Some(CAST), "CreateSession", &(with,))
            .map_err(e)?
            .body()
            .deserialize()
            .map_err(e)?;
        for screen in screens {
            // 0: without the mouse in it.
            let how: Options = HashMap::from([("cursor-mode", Value::from(0u32))]);
            let path = hands
                .bus
                .call_method(
                    Some(CAST),
                    cast.as_str(),
                    Some(CAST_SESSION),
                    "RecordMonitor",
                    &(screen.connector.as_str(), how),
                )
                .map_err(e)?
                .body()
                .deserialize()
                .map_err(e)?;
            hands.streams.push(Stream {
                rect: screen.rect,
                scale: screen.scale,
                path,
            });
        }
        hands.tell("Start", &())?;
        Ok(hands)
    }

    fn tell<B: Serialize + DynamicType>(&self, method: &str, body: &B) -> Result<(), String> {
        self.bus
            .call_method(Some(REMOTE), self.session.as_str(), Some(REMOTE_SESSION), method, body)
            .map(|_| ())
            .map_err(e)
    }

    /// A key goes out without waiting for an answer, so its way down and its
    /// way up arrive together. With time between the two, an app on a slow
    /// screen thinks that the key is held down and writes the letter again and
    /// again. [`Hands::arrived`] waits for all of them.
    fn key(&self, keysym: u32, press: bool) -> Result<(), String> {
        let m = Message::method_call(self.session.as_str(), "NotifyKeyboardKeysym")
            .and_then(|m| m.destination(REMOTE))
            .and_then(|m| m.interface(REMOTE_SESSION))
            .and_then(|m| m.with_flags(Flags::NoReplyExpected))
            .and_then(|m| m.build(&(keysym, press)))
            .map_err(e)?;
        self.bus.send(&m).map_err(e)
    }

    /// Whether the engine has got every key so far.
    pub fn arrived(&self) -> Result<(), String> {
        self.bus
            .call_method(
                Some(REMOTE),
                self.session.as_str(),
                Some("org.freedesktop.DBus.Properties"),
                "Get",
                &(REMOTE_SESSION, "SessionId"),
            )
            .map(|_| ())
            .map_err(e)
    }

    fn jump(&mut self, x: f64, y: f64) -> Result<(), String> {
        let on = self
            .streams
            .iter()
            .find(|s| contains(s.rect, x, y))
            .ok_or("off_target_window: that place is on no screen")?;
        let spot = ((x - on.rect[0]) * on.scale, (y - on.rect[1]) * on.scale);
        self.tell("NotifyPointerMotionAbsolute", &(on.path.as_str(), spot.0, spot.1))?;
        self.at = Some((x, y));
        Ok(())
    }

    fn glide(&mut self, x: f64, y: f64) -> Result<(), String> {
        let (x0, y0) = self.at.unwrap_or((x, y));
        for i in 1..=GLIDE_STEPS {
            let part = f64::from(i) / f64::from(GLIDE_STEPS);
            self.jump(x0 + (x - x0) * part, y0 + (y - y0) * part)?;
            sleep(GLIDE_BEAT);
        }
        sleep(6 * GLIDE_BEAT);
        Ok(())
    }

    /// One planned event. An error means that it may not have gone out. After a
    /// stop, only letting go still works.
    pub fn send(&mut self, event: &PlannedEvent) -> Result<(), String> {
        let letters = matches!(event, PlannedEvent::Unicode { .. });
        for op in ops(std::slice::from_ref(event))? {
            let begins = matches!(
                op,
                Op::Button { press: true, .. } | Op::Key { press: true, .. } | Op::Scroll { .. }
            );
            if begins && stop::asked() {
                return Err("bad_command: stopped by the user".into());
            }
            match op {
                Op::Motion { x, y } if self.button_down => self.glide(x, y)?,
                Op::Motion { x, y } => {
                    self.jump(x, y)?;
                    sleep(BEAT);
                }
                Op::Button { button, press } => {
                    self.tell("NotifyPointerButton", &(keysyms::evdev_button(button), press))?;
                    self.button_down = press;
                    sleep(BEAT);
                }
                Op::Scroll { x_button, count } => {
                    let axis = u32::from(x_button >= 6);
                    let step = if matches!(x_button, 4 | 6) { -1 } else { 1 };
                    for _ in 0..count {
                        self.tell("NotifyPointerAxisDiscrete", &(axis, step))?;
                    }
                }
                Op::Key { keysym, press } => {
                    self.key(keysym, press)?;
                    if letters && !press {
                        // One letter after the other, so that a stop ends it here.
                        self.arrived()?;
                    }
                }
                Op::Sleep { ms } => sleep(Duration::from_millis(ms)),
            }
        }
        Ok(())
    }

    /// Where the mouse was put last.
    pub fn at(&self) -> Option<(f64, f64)> {
        self.at
    }
}

impl Drop for Hands {
    fn drop(&mut self) {
        let _ = self.tell("Stop", &());
    }
}
