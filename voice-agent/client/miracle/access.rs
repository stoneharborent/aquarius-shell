//! The accessibility bus: every app tells there what its windows hold. This is
//! how a screen reader works, and it is open for us in the same way.
//!
//! An app answers one small question at a time, and a window needs hundreds.
//! They go out together and the answers are picked up as they come, so the
//! time an app needs for a turn of its own loop is paid once for each level of
//! the window and not once for each button.

use std::collections::HashMap;
use std::time::{Duration, Instant};

use futures_util::StreamExt;
use futures_util::future::{Either, select};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use zbus::message::Type as Kind;
use zbus::zvariant::{DynamicType, OwnedObjectPath, OwnedValue, Type, Value};
use zbus::{Message, MessageStream};

const REGISTRY: &str = "org.a11y.atspi.Registry";
const ROOT: &str = "/org/a11y/atspi/accessible/root";
const ACCESSIBLE: &str = "org.a11y.atspi.Accessible";
const COMPONENT: &str = "org.a11y.atspi.Component";
const TEXT: &str = "org.a11y.atspi.Text";
const EDITABLE: &str = "org.a11y.atspi.EditableText";
const ACTION: &str = "org.a11y.atspi.Action";
const VALUE: &str = "org.a11y.atspi.Value";
const PROPERTIES: &str = "org.freedesktop.DBus.Properties";
/// Places counted from the window's own corner. Apps on Wayland don't know
/// where on the screen they are.
const IN_WINDOW: u32 = 1;

pub const MAX_NODES: usize = 2_500;
pub const MAX_DEPTH: usize = 64;
const MAX_KIDS: usize = 300;
const TOGETHER: usize = 600;
const FIELD_TEXT: i32 = 500;
const WORDS: i32 = 300;

/// Roles and states as numbers (atspi-constants.h). Toolkits write the names
/// of roles in different ways; the numbers are the same everywhere.
pub mod role {
    pub const ALERT: u32 = 2;
    pub const CHECK_BOX: u32 = 7;
    pub const CHECK_MENU_ITEM: u32 = 8;
    pub const COLUMN_HEADER: u32 = 10;
    pub const COMBO_BOX: u32 = 11;
    pub const DIALOG: u32 = 16;
    pub const FILE_CHOOSER: u32 = 19;
    pub const FRAME: u32 = 23;
    pub const ICON: u32 = 26;
    pub const IMAGE: u32 = 27;
    pub const LABEL: u32 = 29;
    pub const LIST_ITEM: u32 = 32;
    pub const MENU: u32 = 33;
    pub const MENU_BAR: u32 = 34;
    pub const MENU_ITEM: u32 = 35;
    pub const PAGE_TAB: u32 = 37;
    pub const PASSWORD_TEXT: u32 = 40;
    pub const POPUP_MENU: u32 = 41;
    pub const BUTTON: u32 = 43;
    pub const RADIO_BUTTON: u32 = 44;
    pub const RADIO_MENU_ITEM: u32 = 45;
    pub const SCROLL_PANE: u32 = 49;
    pub const SLIDER: u32 = 51;
    pub const SPIN_BUTTON: u32 = 52;
    pub const TABLE_CELL: u32 = 56;
    pub const TABLE_COLUMN_HEADER: u32 = 57;
    pub const TERMINAL: u32 = 60;
    pub const TEXT: u32 = 61;
    pub const TOGGLE_BUTTON: u32 = 62;
    pub const TOOL_TIP: u32 = 64;
    pub const VIEWPORT: u32 = 68;
    pub const WINDOW: u32 = 69;
    pub const PARAGRAPH: u32 = 73;
    pub const APPLICATION: u32 = 75;
    pub const AUTOCOMPLETE: u32 = 76;
    pub const EDITBAR: u32 = 77;
    pub const ENTRY: u32 = 79;
    pub const DOCUMENT_FRAME: u32 = 82;
    pub const HEADING: u32 = 83;
    pub const SECTION: u32 = 85;
    pub const LINK: u32 = 88;
    pub const TABLE_ROW: u32 = 90;
    pub const TREE_ITEM: u32 = 91;
    pub const DOCUMENT_TEXT: u32 = 94;
    pub const DOCUMENT_WEB: u32 = 95;
    pub const LIST_BOX: u32 = 98;
    pub const NOTIFICATION: u32 = 101;
    pub const STATIC: u32 = 116;
    pub const PUSH_BUTTON_MENU: u32 = 129;
    pub const SWITCH: u32 = 130;
}

pub mod state {
    pub const ACTIVE: u32 = 1;
    pub const CHECKED: u32 = 4;
    pub const EDITABLE: u32 = 7;
    pub const ENABLED: u32 = 8;
    pub const EXPANDABLE: u32 = 9;
    pub const FOCUSED: u32 = 12;
    pub const MULTI_LINE: u32 = 17;
    pub const PRESSED: u32 = 20;
    pub const SELECTED: u32 = 23;
    pub const SENSITIVE: u32 = 24;
    pub const SHOWING: u32 = 25;
    pub const HAS_POPUP: u32 = 42;
}

const LABELLED_BY: u32 = 2;

/// One thing in an app: the app's name on the bus and the thing's path there.
#[derive(Debug, Clone, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct Obj {
    pub bus: String,
    pub path: String,
}

/// What an app says about one thing in its window.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Node {
    #[serde(default)]
    pub obj: Obj,
    pub role: u32,
    pub name: String,
    pub about: String,
    /// One bit for each state.
    pub states: u64,
    /// In the app's own measure, from its window's corner.
    pub rect: Option<[i32; 4]>,
    pub kids: Vec<usize>,
    /// What a field holds, or words that come without a name. Never read from
    /// a password field.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    /// A slider: now, least, most.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub amount: Option<[f64; 3]>,
}

impl Node {
    pub fn is(&self, state: u32) -> bool {
        self.states & (1 << state) != 0
    }
    pub fn secure(&self) -> bool {
        self.role == role::PASSWORD_TEXT
    }
}

/// Everything showing in some windows, as the app told it.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Raw {
    pub nodes: Vec<Node>,
    /// The windows themselves.
    pub roots: Vec<usize>,
    /// The time ran out, or there was too much. What is missing is not known.
    #[serde(default)]
    pub partial: bool,
}

impl Raw {
    /// What each thing lies in.
    pub fn parents(&self) -> Vec<Option<usize>> {
        let mut up = vec![None; self.nodes.len()];
        for (i, n) in self.nodes.iter().enumerate() {
            n.kids.iter().for_each(|k| up[*k] = Some(i));
        }
        up
    }

    /// Whether this thing, or something around it, is like that.
    pub fn within(&self, node: usize, like: impl Fn(&Node) -> bool) -> bool {
        let up = self.parents();
        std::iter::successors(Some(node), |n| up[*n]).any(|n| like(&self.nodes[n]))
    }
}

/// An app on the accessibility bus with the windows it has.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct App {
    pub bus: String,
    pub pid: u32,
    pub name: String,
    pub windows: Vec<Node>,
}

pub struct Access {
    conn: zbus::Connection,
    answers: MessageStream,
    /// How often in a row an app didn't answer in time.
    late: HashMap<String, u32>,
}

/// How long an app may take for one answer, and how often it may be late
/// before nobody waits for it any more: one frozen app must not hold up the
/// others for good.
const PATIENCE: Duration = Duration::from_millis(1000);
const LATE: u32 = 2;

fn e<E: std::fmt::Display>(err: E) -> String {
    format!("accessibility: {err}")
}

fn call<B>(to: &Obj, interface: &str, method: &str, body: &B) -> Result<Message, String>
where
    B: Serialize + DynamicType,
{
    Message::method_call(to.path.as_str(), method)
        .map_err(e)?
        .destination(to.bus.as_str())
        .map_err(e)?
        .interface(interface)
        .map_err(e)?
        .build(body)
        .map_err(e)
}

fn property(of: &Obj, interface: &str, name: &str) -> Result<Message, String> {
    call(of, PROPERTIES, "Get", &(interface, name))
}

fn read<T: DeserializeOwned + Type>(answer: &Option<Message>) -> Option<T> {
    answer.as_ref()?.body().deserialize().ok()
}

fn read_text(answer: &Option<Message>) -> String {
    read::<OwnedValue>(answer).and_then(|v| String::try_from(v).ok()).unwrap_or_default()
}

fn read_number(answer: &Option<Message>) -> Option<f64> {
    read::<OwnedValue>(answer).and_then(|v| f64::try_from(v).ok())
}

fn read_states(answer: &Option<Message>) -> u64 {
    let words: Vec<u32> = read(answer).unwrap_or_default();
    words.iter().take(2).enumerate().fold(0, |all, (i, w)| all | (*w as u64) << (32 * i))
}

fn read_things(answer: &Option<Message>) -> Vec<Obj> {
    let list: Vec<(String, OwnedObjectPath)> = read(answer).unwrap_or_default();
    list.into_iter()
        .filter(|(_, path)| path.as_str() != "/org/a11y/atspi/null")
        .map(|(bus, path)| Obj {
            bus,
            path: path.as_str().to_string(),
        })
        .collect()
}

/// The questions about one thing, always these in this order.
const QUESTIONS: usize = 6;

fn questions(o: &Obj) -> Result<[Message; QUESTIONS], String> {
    Ok([
        call(o, ACCESSIBLE, "GetRole", &())?,
        call(o, ACCESSIBLE, "GetState", &())?,
        property(o, ACCESSIBLE, "Name")?,
        property(o, ACCESSIBLE, "Description")?,
        call(o, COMPONENT, "GetExtents", &(IN_WINDOW,))?,
        call(o, ACCESSIBLE, "GetChildren", &())?,
    ])
}

fn node(obj: Obj, answers: &[Option<Message>]) -> Option<(Node, Vec<Obj>)> {
    let role = read(&answers[0])?;
    let mut kids = read_things(&answers[5]);
    kids.truncate(MAX_KIDS);
    let rect: Option<(i32, i32, i32, i32)> = read(&answers[4]);
    let node = Node {
        obj,
        role,
        name: read_text(&answers[2]),
        about: read_text(&answers[3]),
        states: read_states(&answers[1]),
        // Far outside is how a toolkit says "nowhere".
        rect: rect
            .map(|(x, y, w, h)| [x, y, w, h])
            .filter(|r| r.iter().all(|v| v.unsigned_abs() < 1 << 20)),
        ..Default::default()
    };
    Some((node, kids))
}

fn holds_text(n: &Node) -> bool {
    use role::*;
    matches!(
        n.role,
        TEXT | ENTRY | EDITBAR | AUTOCOMPLETE | TERMINAL | DOCUMENT_TEXT | SPIN_BUTTON
    ) || n.role == COMBO_BOX && n.is(state::EDITABLE)
}

fn holds_words(role: u32) -> bool {
    use role::*;
    matches!(role, LABEL | PARAGRAPH | HEADING | SECTION | STATIC)
}

fn wants_a_name(role: u32) -> bool {
    use role::*;
    matches!(
        role,
        MENU_ITEM
            | CHECK_MENU_ITEM
            | RADIO_MENU_ITEM
            | BUTTON
            | TOGGLE_BUTTON
            | CHECK_BOX
            | RADIO_BUTTON
            | SWITCH
            | TEXT
            | ENTRY
            | SLIDER
            | SPIN_BUTTON
            | COMBO_BOX
    )
}

impl Access {
    /// The accessibility bus has an address of its own, which the session knows.
    pub fn connect(session: &zbus::blocking::Connection) -> Result<Access, String> {
        // Qt and Firefox stay silent until somebody says that they are listened to.
        let _ = session.call_method(
            Some("org.a11y.Bus"),
            "/org/a11y/bus",
            Some(PROPERTIES),
            "Set",
            &("org.a11y.Status", "IsEnabled", Value::from(true)),
        );
        let address: String = session
            .call_method(Some("org.a11y.Bus"), "/org/a11y/bus", Some("org.a11y.Bus"), "GetAddress", &())
            .map_err(e)?
            .body()
            .deserialize()
            .map_err(e)?;
        let conn = async_io::block_on(async {
            zbus::connection::Builder::address(address.as_str())?
                .max_queued(4 * TOGETHER)
                .build()
                .await
        })
        .map_err(e)?;
        let answers = MessageStream::from(&conn);
        Ok(Access {
            conn,
            answers,
            late: HashMap::new(),
        })
    }

    /// Send all of these at once. The answers come back in the same order;
    /// None where the app said no, or nothing before `until`.
    fn ask(&mut self, calls: Vec<Message>, until: Instant) -> (Vec<Option<Message>>, bool) {
        let mut out: Vec<Option<Message>> = Vec::new();
        out.resize_with(calls.len(), || None);
        let Access { conn, answers, .. } = self;
        let mut in_time = true;
        async_io::block_on(async {
            let mut start = 0;
            while start < calls.len() && in_time {
                let part = &calls[start..calls.len().min(start + TOGETHER)];
                let mut waiting: HashMap<u32, usize> = HashMap::new();
                for (i, m) in part.iter().enumerate() {
                    waiting.insert(m.primary_header().serial_num().get(), start + i);
                    if conn.send(m).await.is_err() {
                        in_time = false;
                        return;
                    }
                }
                while !waiting.is_empty() {
                    let next = select(answers.next(), async_io::Timer::at(until)).await;
                    let Either::Left((Some(Ok(m)), _)) = next else {
                        in_time = false;
                        break;
                    };
                    let Some(to) = m.header().reply_serial() else { continue };
                    if let Some(i) = waiting.remove(&to.get())
                        && m.message_type() == Kind::MethodReturn
                    {
                        out[i] = Some(m);
                    }
                }
                start += part.len();
            }
        });
        (out, in_time)
    }

    fn one<T: DeserializeOwned + Type>(&mut self, m: Message, patience: Duration) -> Option<T> {
        read(&self.ask(vec![m], Instant::now() + patience).0[0])
    }

    /// Wait again for apps that were late too often.
    pub fn forgive(&mut self) {
        self.late.clear();
    }

    /// The apps on the bus with their windows.
    pub fn apps(&mut self) -> Result<Vec<App>, String> {
        let registry = Obj {
            bus: REGISTRY.into(),
            path: ROOT.into(),
        };
        let (all, _) = self.ask(vec![call(&registry, ACCESSIBLE, "GetChildren", &())?], Instant::now() + PATIENCE);
        let mut all = read_things(&all[0]);
        all.retain(|o| self.late.get(&o.bus).is_none_or(|n| *n < LATE));
        let mut calls = Vec::new();
        for o in &all {
            let bus = Obj {
                bus: "org.freedesktop.DBus".into(),
                path: "/org/freedesktop/DBus".into(),
            };
            calls.push(call(&bus, "org.freedesktop.DBus", "GetConnectionUnixProcessID", &(o.bus.as_str(),))?);
            calls.push(property(o, ACCESSIBLE, "Name")?);
            calls.push(call(o, ACCESSIBLE, "GetChildren", &())?);
        }
        let (answers, _) = self.ask(calls, Instant::now() + PATIENCE);
        let mut apps = Vec::new();
        let mut windows = Vec::new();
        for (o, a) in all.iter().zip(answers.chunks_exact(3)) {
            let Some(pid) = read(&a[0]) else { continue };
            if a[2].is_none() {
                *self.late.entry(o.bus.clone()).or_default() += 1;
                continue;
            }
            self.late.remove(&o.bus);
            // Only what the app itself holds, never a part on another connection.
            for w in read_things(&a[2]).into_iter().filter(|w| w.bus == o.bus).take(40) {
                windows.push((apps.len(), w));
            }
            apps.push(App {
                bus: o.bus.clone(),
                pid,
                name: read_text(&a[1]),
                windows: Vec::new(),
            });
        }
        let mut calls = Vec::new();
        for (_, w) in &windows {
            calls.extend(questions(w)?);
        }
        let (answers, _) = self.ask(calls, Instant::now() + PATIENCE);
        for ((app, w), a) in windows.into_iter().zip(answers.chunks_exact(QUESTIONS)) {
            if let Some((n, _)) = node(w, a)
                && n.is(state::SHOWING)
            {
                apps[app].windows.push(n);
            }
        }
        Ok(apps)
    }

    /// Everything that shows in these windows. Hidden parts (other pages,
    /// closed menus) are left out with all they hold, and so is whatever sits
    /// under a password field.
    pub fn read(&mut self, windows: &[Obj], budget: Duration) -> Raw {
        let until = Instant::now() + budget;
        let mut raw = Raw::default();
        let mut level: Vec<(Option<usize>, Obj)> = windows.iter().map(|w| (None, w.clone())).collect();
        for _ in 0..MAX_DEPTH {
            if level.is_empty() {
                break;
            }
            let room = MAX_NODES.saturating_sub(raw.nodes.len());
            if level.len() > room {
                level.truncate(room);
                raw.partial = true;
            }
            let calls = match level.iter().map(|(_, o)| questions(o)).collect::<Result<Vec<_>, _>>() {
                Ok(c) => c.into_iter().flatten().collect(),
                Err(_) => Vec::new(),
            };
            let (answers, in_time) = self.ask(calls, until);
            let mut next = Vec::new();
            for ((parent, obj), a) in level.into_iter().zip(answers.chunks_exact(QUESTIONS)) {
                let bus = obj.bus.clone();
                let Some((n, kids)) = node(obj, a) else { continue };
                if !n.is(state::SHOWING) {
                    continue;
                }
                let me = raw.nodes.len();
                match parent {
                    Some(p) => raw.nodes[p].kids.push(me),
                    None => raw.roots.push(me),
                }
                if !n.secure() {
                    next.extend(kids.into_iter().filter(|k| k.bus == bus).map(|k| (Some(me), k)));
                }
                raw.nodes.push(n);
            }
            level = next;
            if !in_time {
                raw.partial = true;
                return raw;
            }
        }
        if !level.is_empty() {
            raw.partial = true;
        }
        self.read_words(&mut raw, until);
        raw
    }

    /// The second round: what fields hold, how far sliders are, and the names
    /// of things that only point at the words they are named by.
    fn read_words(&mut self, raw: &mut Raw, until: Instant) {
        enum What {
            Text(usize),
            Amount(usize),
            NamedBy(usize),
        }
        let mut calls = Vec::new();
        let mut what = Vec::new();
        let has_text = |n: &Node| !n.secure() && (holds_text(n) || (n.name.trim().is_empty() && holds_words(n.role)));
        let texts: Vec<usize> = (0..raw.nodes.len()).filter(|i| has_text(&raw.nodes[*i])).collect();
        // How long first: Firefox gives nothing at all when asked for more
        // than there is.
        let long = |i: &usize| property(&raw.nodes[*i].obj, TEXT, "CharacterCount").ok();
        let lengths: Vec<Message> = texts.iter().filter_map(long).collect();
        if lengths.len() == texts.len() {
            for (&i, a) in texts.iter().zip(&self.ask(lengths, until).0) {
                let n = &raw.nodes[i];
                let most = if holds_text(n) { FIELD_TEXT } else { WORDS };
                let end = read_int(a).unwrap_or(most).clamp(0, most);
                if let Ok(m) = call(&n.obj, TEXT, "GetText", &(0i32, end)) {
                    calls.push(m);
                    what.push(What::Text(i));
                }
            }
        }
        for (i, n) in raw.nodes.iter().enumerate() {
            if n.secure() {
                continue;
            }
            let nameless = n.name.trim().is_empty();
            if matches!(n.role, role::SLIDER | role::SPIN_BUTTON) {
                for p in ["CurrentValue", "MinimumValue", "MaximumValue"] {
                    if let Ok(m) = property(&n.obj, VALUE, p) {
                        calls.push(m);
                        what.push(What::Amount(i));
                    }
                }
            }
            if nameless
                && wants_a_name(n.role)
                && let Ok(m) = call(&n.obj, ACCESSIBLE, "GetRelationSet", &())
            {
                calls.push(m);
                what.push(What::NamedBy(i));
            }
        }
        let (answers, _) = self.ask(calls, until);
        let mut amounts: HashMap<usize, Vec<f64>> = HashMap::new();
        let mut named_by: Vec<(usize, Obj)> = Vec::new();
        for (w, a) in what.iter().zip(&answers) {
            match w {
                What::Text(i) => raw.nodes[*i].text = read(a),
                What::Amount(i) => amounts.entry(*i).or_default().extend(read_number(a)),
                What::NamedBy(i) => {
                    let sets: Vec<(u32, Vec<(String, OwnedObjectPath)>)> = read(a).unwrap_or_default();
                    for (_, things) in sets.into_iter().filter(|(kind, _)| *kind == LABELLED_BY) {
                        for (bus, path) in things.into_iter().filter(|(b, _)| *b == raw.nodes[*i].obj.bus) {
                            named_by.push((
                                *i,
                                Obj {
                                    bus,
                                    path: path.as_str().to_string(),
                                },
                            ));
                        }
                    }
                }
            }
        }
        for (i, a) in amounts {
            if let [now, least, most] = a[..] {
                raw.nodes[i].amount = Some([now, least, most]);
            }
        }
        let calls: Vec<Message> = named_by
            .iter()
            .filter_map(|(_, o)| Some([property(o, ACCESSIBLE, "Name").ok()?, call(o, TEXT, "GetText", &(0i32, WORDS)).ok()?]))
            .flatten()
            .collect();
        if calls.len() != 2 * named_by.len() {
            return;
        }
        let (answers, _) = self.ask(calls, until);
        for ((i, _), a) in named_by.iter().zip(answers.chunks_exact(2)) {
            let name = Some(read_text(&a[0]))
                .filter(|t| !t.trim().is_empty())
                .or_else(|| read(&a[1]))
                .unwrap_or_default();
            let n = &mut raw.nodes[*i];
            if !n.name.is_empty() && !name.is_empty() {
                n.name.push(' ');
            }
            n.name.push_str(name.trim());
        }
    }

    /// Do what a press does. False when the thing has no such action: then
    /// only a real click can press it (rows in lists, check boxes in GTK 4).
    pub fn press(&mut self, o: &Obj) -> Result<bool, String> {
        const PRESS: [&str; 6] = ["click", "press", "activate", "toggle", "jump", "open"];
        let patience = Duration::from_millis(1200);
        let count = read_int(&self.ask(vec![property(o, ACTION, "NActions")?], Instant::now() + patience).0[0]).unwrap_or(0);
        // One name at a time. Asking for the whole list ends some older apps.
        let calls = (0..count.clamp(0, 32)).map(|i| call(o, ACTION, "GetName", &(i,))).collect::<Result<Vec<_>, _>>()?;
        let names: Vec<String> = self
            .ask(calls, Instant::now() + patience)
            .0
            .iter()
            .map(|a| read::<String>(a).unwrap_or_default().to_lowercase())
            .collect();
        let Some(i) = PRESS.iter().find_map(|p| names.iter().position(|n| n == p)) else {
            return Ok(false);
        };
        match self.one::<bool>(call(o, ACTION, "DoAction", &(i as i32,))?, patience) {
            Some(true) => Ok(true),
            Some(false) => Err("press_refused: the app did not take the press".into()),
            // A press that opens a question can keep the answer back.
            None => Ok(true),
        }
    }

    pub fn focus(&mut self, o: &Obj) -> Result<bool, String> {
        Ok(self.one::<bool>(call(o, COMPONENT, "GrabFocus", &())?, Duration::from_millis(800)) == Some(true))
    }

    /// Put text in at the writing mark, in place of what is selected there,
    /// without keys. False: this thing doesn't take any.
    pub fn insert(&mut self, o: &Obj, text: &str) -> Result<bool, String> {
        let patience = Duration::from_millis(1200);
        let asked = vec![
            property(o, TEXT, "CaretOffset")?,
            property(o, TEXT, "CharacterCount")?,
            call(o, TEXT, "GetSelection", &(0i32,))?,
        ];
        let (a, _) = self.ask(asked, Instant::now() + patience);
        let mut at = read_int(&a[0]).filter(|c| *c >= 0).or(read_int(&a[1])).unwrap_or(0);
        if let Some((from, to)) = read::<(i32, i32)>(&a[2])
            && (0..to).contains(&from)
        {
            if self.one::<bool>(call(o, EDITABLE, "DeleteText", &(from, to))?, patience) != Some(true) {
                return Ok(false);
            }
            at = from;
        }
        // The length counts in bytes. Toolkits that count letters stop at the
        // end of the text.
        let put = call(o, EDITABLE, "InsertText", &(at, text, text.len() as i32))?;
        if self.one::<bool>(put, patience) != Some(true) {
            return Ok(false);
        }
        let after = at + text.chars().count() as i32;
        let _ = self.one::<bool>(call(o, TEXT, "SetCaretOffset", &(after,))?, patience);
        Ok(true)
    }

    /// Whether one of these windows says that it has the keyboard.
    pub fn active(&mut self, windows: &[Obj]) -> bool {
        let calls = windows.iter().filter_map(|o| call(o, ACCESSIBLE, "GetState", &()).ok()).collect();
        let (answers, _) = self.ask(calls, Instant::now() + Duration::from_millis(500));
        answers.iter().any(|a| read_states(a) & (1 << state::ACTIVE) != 0)
    }

    /// Whether the thing is still there and what it is now.
    pub fn look(&mut self, o: &Obj) -> Option<Node> {
        let calls = questions(o).ok()?.into_iter().collect();
        let (a, _) = self.ask(calls, Instant::now() + Duration::from_millis(500));
        node(o.clone(), &a).map(|(n, _)| n)
    }
}

fn read_int(answer: &Option<Message>) -> Option<i32> {
    read::<OwnedValue>(answer).and_then(|v| i32::try_from(v).ok())
}
