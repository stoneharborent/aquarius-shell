//! From everything an app tells about its windows to a short list a model can
//! use: one line for each thing a person would point at.
//!
//! Toolkits describe one button as two (the frame and what is in it), repeat
//! the words on it as a label of their own, and leave rows without a name. A
//! model that sees all that picks the wrong one. Nothing here talks to an
//! app, so real windows, once written down, are the tests.

use freefall_client_core::privacy::{AxNode, SECURE_ROLE, TargetBinding};

use super::access::{Node, Raw, role, state};
use super::desk::{Rect, Win, contains, overlap};

/// Where a window is, to turn the app's places into places on the screen.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Place {
    pub window: Rect,
    /// The window's corner as the app counts.
    pub origin: [f64; 2],
    /// App units for each point.
    pub scale: f64,
}

impl Place {
    fn on_screen(&self, r: [f64; 4]) -> Rect {
        [
            self.window[0] + (r[0] - self.origin[0]) / self.scale,
            self.window[1] + (r[1] - self.origin[1]) / self.scale,
            r[2] / self.scale,
            r[3] / self.scale,
        ]
    }
}

/// A thing on the screen that can be pressed, typed into or read.
#[derive(Debug, Clone, PartialEq)]
pub struct Item {
    pub role: &'static str,
    pub name: String,
    /// The small help text, or the second line of a row.
    pub about: String,
    pub value: Option<String>,
    pub enabled: bool,
    pub focused: bool,
    pub secure: bool,
    /// menu, popover or dialog: what it sits in, when that lies on top.
    pub layer: Option<&'static str>,
    pub dialog: Option<usize>,
    /// On the screen, in points.
    pub rect: Rect,
    /// Not scrolled away and not outside its window.
    pub seen: bool,
    /// Which node of the read it stands for.
    pub node: usize,
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct Shown {
    pub items: Vec<Item>,
    /// Open menus and the like. They may reach over the window's edge.
    pub popups: Vec<Rect>,
    /// Questions and boxes inside a window: name and place.
    pub dialogs: Vec<(String, Rect)>,
}

const NAME: usize = 160;

fn kind(r: u32) -> &'static str {
    use role::*;
    match r {
        BUTTON | TOGGLE_BUTTON | PUSH_BUTTON_MENU => "button",
        TEXT | ENTRY | EDITBAR | AUTOCOMPLETE | SPIN_BUTTON => "field",
        LINK => "link",
        PAGE_TAB => "tab",
        MENU_ITEM | CHECK_MENU_ITEM | RADIO_MENU_ITEM => "menuitem",
        TABLE_CELL | COLUMN_HEADER | TABLE_COLUMN_HEADER => "cell",
        LIST_ITEM | TABLE_ROW | TREE_ITEM => "row",
        CHECK_BOX | SWITCH => "checkbox",
        RADIO_BUTTON => "radio",
        COMBO_BOX => "combobox",
        SLIDER => "slider",
        DOCUMENT_FRAME | DOCUMENT_TEXT | DOCUMENT_WEB => "document",
        TERMINAL => "terminal",
        LABEL | PARAGRAPH | HEADING | STATIC | SECTION | NOTIFICATION => "text",
        IMAGE | ICON => "image",
        _ => "group",
    }
}

/// The words on these are what they are called.
fn takes_words(role: &str) -> bool {
    matches!(
        role,
        "button" | "link" | "tab" | "menuitem" | "cell" | "row" | "checkbox" | "radio" | "combobox"
    )
}

fn is_control(role: &str) -> bool {
    takes_words(role) || matches!(role, "field" | "slider" | "terminal" | SECURE_ROLE)
}

fn tidy(s: &str) -> String {
    // U+FFFC stands where a browser has a picture or a link in the text.
    let words: Vec<&str> = s.split(|c: char| c.is_whitespace() || c == '\u{fffc}').filter(|w| !w.is_empty()).collect();
    words.join(" ").chars().take(NAME).collect()
}

struct Found {
    item: Item,
    up: Option<usize>,
    kids: Vec<usize>,
    gone: bool,
    /// A menu or the like opened from it lies on top and is described inside it.
    opened: bool,
}

struct Walk<'a> {
    raw: &'a Raw,
    place: Place,
    found: Vec<Found>,
    popups: Vec<Rect>,
    dialogs: Vec<(String, Rect)>,
}

#[derive(Clone, Copy)]
struct Inside {
    /// What can be seen here.
    clip: Rect,
    /// The app counts from a corner that is this far off.
    shift: [f64; 2],
    control: Option<usize>,
    layer: Option<&'static str>,
    dialog: Option<usize>,
    parent: u32,
}

fn grown(r: Rect, by: f64) -> Rect {
    [r[0] - by, r[1] - by, r[2] + 2.0 * by, r[3] + 2.0 * by]
}

fn middle(r: Rect) -> (f64, f64) {
    (r[0] + r[2] / 2.0, r[1] + r[3] / 2.0)
}

fn same_place(a: Rect, b: Rect) -> bool {
    a.iter().zip(&b).all(|(a, b)| (a - b).abs() <= 3.0)
}

impl Walk<'_> {
    fn node(&mut self, i: usize, mut at: Inside) {
        let raw = self.raw;
        let n = &raw.nodes[i];
        let own = n.rect.unwrap_or([0; 4]).map(f64::from);
        let rect = self.place.on_screen([own[0] + at.shift[0], own[1] + at.shift[1], own[2], own[3]]);
        let there = own[2] > 1.0 && own[3] > 1.0;
        let what = if n.secure() { SECURE_ROLE } else { kind(n.role) };

        // A page of a GTK stack passes on its own place as that of what it
        // holds, so everything in it is counted one margin too far.
        if let [only] = n.kids[..]
            && let (Some(a), Some(b)) = (n.rect, self.raw.nodes[only].rect)
            && a[2..] == b[2..]
        {
            at.shift[0] += f64::from(a[0] - b[0]);
            at.shift[1] += f64::from(a[1] - b[1]);
        }

        let submenu = n.role == role::MENU && matches!(at.parent, role::MENU_BAR | role::MENU | role::POPUP_MENU);
        let a_menu = matches!(n.role, role::MENU | role::POPUP_MENU) && !submenu;
        let sticks_out = there
            && at.control.is_some_and(|c| {
                let (x, y) = middle(rect);
                !contains(grown(self.found[c].item.rect, 14.0), x, y)
            });
        if there && (a_menu || sticks_out) {
            let list = a_menu || n.role == role::LIST_BOX;
            at.layer = Some(if list { "menu" } else { "popover" });
            at.clip = grown(rect, 8.0);
            if let Some(c) = at.control.take() {
                self.found[c].opened = true;
            }
            self.popups.push(rect);
        }
        if matches!(n.role, role::ALERT | role::DIALOG | role::FILE_CHOOSER) && there {
            at.dialog = Some(self.dialogs.len());
            at.layer = Some("dialog");
            self.dialogs.push((tidy(&n.name), rect));
        }
        if matches!(n.role, role::SCROLL_PANE | role::VIEWPORT) && there {
            at.clip = overlap(at.clip, grown(rect, 6.0)).unwrap_or([0.0; 4]);
        }

        let what = if submenu { "menuitem" } else { what };
        if there && (is_control(what) || matches!(what, "text" | "image" | "document")) {
            let (x, y) = middle(rect);
            let me = self.found.len();
            self.found.push(Found {
                item: Item {
                    role: what,
                    name: if n.secure() { String::new() } else { self.name(n, what) },
                    about: if n.secure() { String::new() } else { tidy(&n.about) },
                    value: self.value(n, what),
                    enabled: n.is(state::ENABLED) || n.is(state::SENSITIVE),
                    focused: n.is(state::FOCUSED),
                    secure: n.secure(),
                    layer: at.layer,
                    dialog: at.dialog,
                    rect,
                    seen: contains(at.clip, x, y),
                    node: i,
                },
                up: at.control,
                kids: Vec::new(),
                gone: false,
                opened: false,
            });
            if let Some(c) = at.control {
                self.found[c].kids.push(me);
            }
            if is_control(what) {
                at.control = Some(me);
            }
            if submenu {
                // What opens from it lies beside it.
                at.control = None;
            }
        }
        at.parent = n.role;
        for &k in &raw.nodes[i].kids {
            self.node(k, at);
        }
    }

    fn name(&self, n: &Node, what: &str) -> String {
        let name = tidy(&n.name);
        if name.is_empty() && what == "text" {
            return tidy(n.text.as_deref().unwrap_or(""));
        }
        name
    }

    fn value(&self, n: &Node, what: &str) -> Option<String> {
        let on = n.is(state::CHECKED) || n.is(state::PRESSED);
        let words = |s: &str| Some(s.to_string());
        match what {
            "field" | "terminal" => n.text.as_deref().map(str::trim).filter(|t| !t.is_empty()).map(str::to_string),
            "checkbox" | "radio" => words(if on { "on" } else { "off" }),
            "menuitem" if matches!(n.role, role::CHECK_MENU_ITEM | role::RADIO_MENU_ITEM) => {
                words(if on { "on" } else { "off" })
            }
            "button" if on => words("on"),
            "row" | "cell" | "tab" if n.is(state::SELECTED) => words("selected"),
            "slider" => n.amount.map(|[now, least, most]| {
                let short = |v: f64| format!("{}", (v * 100.0).round() / 100.0);
                format!("{} of {} to {}", short(now), short(least), short(most))
            }),
            _ => None,
        }
    }

    /// From the inside out: give each control the words on it, and keep one of
    /// two that are the same thing to a person.
    fn settle(&mut self) {
        for i in (0..self.found.len()).rev() {
            let what = self.found[i].item.role;
            let kids: Vec<usize> = self.found[i].kids.iter().copied().filter(|k| !self.found[*k].gone).collect();
            if takes_words(what) {
                self.take_words(i, &kids);
            }
            for k in kids {
                if self.found[i].gone {
                    break;
                }
                if !self.found[k].gone {
                    self.one_of_two(i, k);
                }
            }
        }
    }

    fn take_words(&mut self, i: usize, kids: &[usize]) {
        let mut words: Vec<String> = Vec::new();
        for &k in kids {
            let part = match self.found[k].item.role {
                "text" | "image" => true,
                // The cells of a row are its words, unless they hold something to press.
                "cell" => self.found[i].item.role == "row" && self.found[k].kids.iter().all(|g| self.found[*g].gone),
                _ => false,
            };
            if part {
                let name = std::mem::take(&mut self.found[k].item.name);
                if !name.is_empty() && !words.contains(&name) {
                    words.push(name);
                }
                self.found[k].gone = true;
            }
        }
        let f = &mut self.found[i];
        let own = f.item.name.clone();
        // While its menu is open, a GTK 4 menu button is named by all of it.
        let swallowed = f.opened && words.first().is_some_and(|w| own.len() > w.len() && own.starts_with(w.as_str()));
        if own.is_empty() || swallowed {
            f.item.name = tidy(&words.join(", "));
        } else if f.item.about.is_empty() {
            let more: Vec<String> = words.into_iter().filter(|w| !own.contains(w.as_str())).collect();
            f.item.about = tidy(&more.join(", "));
        }
    }

    /// `k` lies in `i`, both can be pressed.
    fn one_of_two(&mut self, i: usize, k: usize) {
        let (outer, inner) = (self.found[i].item.clone(), self.found[k].item.clone());
        let same_name = !outer.name.is_empty() && outer.name == inner.name;
        let same = same_place(outer.rect, inner.rect);
        let keep_inner = match (outer.role, inner.role) {
            ("button", "button") => same,
            ("combobox", "button" | "field") => same,
            ("combobox", "row" | "cell") => {
                // The one that is chosen now. The list itself lies on top when it is open.
                self.found[i].item.value = Some(inner.name).filter(|n| !n.is_empty());
                self.found[k].gone = true;
                false
            }
            ("checkbox", "checkbox") => same_name || same || outer.name.is_empty(),
            ("row" | "cell", SECURE_ROLE) => true,
            ("row" | "cell", "field" | "checkbox" | "combobox" | "radio" | "slider" | "button" | "link" | "row") => {
                same_name || (same && inner.name.is_empty())
            }
            _ => false,
        };
        if !keep_inner {
            return;
        }
        let kept = &mut self.found[k].item;
        if kept.name.is_empty() && !kept.secure {
            kept.name = outer.name;
        }
        if kept.about.is_empty() && !kept.secure {
            kept.about = outer.about;
        }
        if outer.role == "combobox" && inner.role == "button" {
            kept.role = "combobox";
            kept.value = outer.value;
        }
        kept.focused |= outer.focused;
        let up = self.found[i].up;
        self.found[k].up = up;
        if let Some(u) = up {
            self.found[u].kids.push(k);
        }
        self.found[i].gone = true;
    }
}

/// The list for these windows. `places` holds, for each window of the read,
/// where it is on the screen.
pub fn shown(raw: &Raw, places: &[(usize, Place)]) -> Shown {
    let mut out = Shown::default();
    for &(root, place) in places {
        let mut w = Walk {
            raw,
            place,
            found: Vec::new(),
            popups: Vec::new(),
            dialogs: std::mem::take(&mut out.dialogs),
        };
        let window = Inside {
            clip: place.window,
            shift: [0.0; 2],
            control: None,
            layer: None,
            dialog: None,
            parent: role::APPLICATION,
        };
        w.node(root, window);
        w.settle();
        // A question lies over its whole window: only what is in the last one
        // can be used.
        let covering = |d: &(String, Rect)| d.1[2] * d.1[3] >= 0.8 * place.window[2] * place.window[3];
        if let Some(top) = w.dialogs.iter().rposition(covering) {
            for f in w.found.iter_mut().filter(|f| f.item.dialog != Some(top)) {
                f.item.seen = false;
            }
        }
        out.dialogs = w.dialogs;
        out.popups.extend(w.popups);
        out.items.extend(w.found.into_iter().filter(|f| !f.gone).map(|f| f.item).filter(|i| {
            // Words and pictures without a name say nothing.
            !(matches!(i.role, "text" | "image") && i.name.is_empty())
        }));
    }
    out
}

/// Which windows of the app belong to which windows on the screen: by title
/// and size first, then by one of the two, then whatever is left over.
pub fn pair(raw_windows: &[Node], on_screen: &[Win]) -> Vec<(usize, Place)> {
    let mut left: Vec<usize> = (0..on_screen.len()).collect();
    let mut out = Vec::new();
    let mut open: Vec<usize> = (0..raw_windows.len()).collect();
    let fits = |n: &Node, w: &Win| {
        let r = n.rect.unwrap_or([0; 4]);
        fit(r, w).is_some()
    };
    let titled = |n: &Node, w: &Win| !n.name.is_empty() && n.name == w.title;
    let rules: [&dyn Fn(&Node, &Win) -> bool; 4] = [
        &|n, w| titled(n, w) && fits(n, w),
        &|n, w| titled(n, w),
        &|n, w| fits(n, w),
        &|_, _| true,
    ];
    for rule in rules {
        open.retain(|&i| {
            let n = &raw_windows[i];
            let Some(p) = left.iter().position(|&w| rule(n, &on_screen[w])) else {
                return true;
            };
            let w = &on_screen[left.remove(p)];
            out.push((i, place(n.rect.unwrap_or([0; 4]), w)));
            false
        });
    }
    out.sort_by_key(|(i, _)| *i);
    out
}

/// How many app units a point has, when the sizes fit together: 1 on nearly
/// all apps, the screen's scale where a toolkit counts in dots.
fn fit(r: [i32; 4], w: &Win) -> Option<f64> {
    [1.0, 2.0, 1.5, 1.25, 1.75, 3.0].into_iter().find(|s| {
        // An app may count its shadow in: up to 90 points in all.
        let (dw, dh) = (f64::from(r[2]) / s - w.width, f64::from(r[3]) / s - w.height);
        (-3.0..=90.0).contains(&dw) && (-3.0..=90.0).contains(&dh)
    })
}

fn place(r: [i32; 4], w: &Win) -> Place {
    let scale = fit(r, w).unwrap_or(1.0);
    // With a shadow around it, the window itself starts further in.
    let shadow = |all: i32, part: f64| ((f64::from(all) / scale - part) / 2.0).max(0.0) * scale;
    Place {
        window: w.rect(),
        origin: [
            f64::from(r[0]) + shadow(r[2], w.width),
            f64::from(r[1]) + shadow(r[3], w.height),
        ],
        scale,
    }
}

/// For the session: places in dots of the picture, and dialogs around what
/// they hold, so the brain reads "Delete Report 12?" with every button in it.
pub fn to_nodes(shown: &Shown, owner: TargetBinding, region: Rect, frame: [u32; 2]) -> Vec<AxNode> {
    let dots = |r: Rect| -> [i64; 4] {
        let (sx, sy) = (f64::from(frame[0]) / region[2], f64::from(frame[1]) / region[3]);
        [
            ((r[0] - region[0]) * sx).round() as i64,
            ((r[1] - region[1]) * sy).round() as i64,
            (r[2] * sx).round() as i64,
            (r[3] * sy).round() as i64,
        ]
    };
    let words = |s: &str| Some(s.to_string()).filter(|s| !s.is_empty());
    let mut dialogs: Vec<AxNode> = shown
        .dialogs
        .iter()
        .map(|(name, rect)| AxNode {
            role: "group".into(),
            title: words(name),
            enabled: true,
            owner: Some(owner),
            rect: dots(*rect),
            dialog: true,
            ..Default::default()
        })
        .collect();
    let mut out = Vec::new();
    for i in &shown.items {
        let n = AxNode {
            role: i.role.into(),
            title: words(&i.name),
            label: words(&i.about),
            value: i.value.clone(),
            enabled: i.enabled,
            secure: i.secure,
            focused: i.focused,
            owner: Some(owner),
            rect: dots(i.rect),
            layer: i.layer.map(str::to_string),
            offscreen: !i.seen,
            first_read: true,
            ..Default::default()
        };
        match i.dialog {
            Some(d) => dialogs[d].children.push(n),
            None => out.push(n),
        }
    }
    out.extend(dialogs);
    out
}
