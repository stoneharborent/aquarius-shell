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
    /// A panel of the desktop that belongs to the app for now: opening and
    /// saving a file, or a question about it.
    pub panel: bool,
    /// And it covers the whole screen, as questions do.
    pub whole: bool,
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

impl Item {
    /// One line for a person who checks what the eyes see.
    pub fn line(&self) -> String {
        let mut s = String::new();
        if !self.seen {
            s.push_str("(out of view) ");
        }
        s.push_str(&format!("{} {:?}", self.role, self.name));
        if !self.about.is_empty() {
            s.push_str(&format!(" about {:?}", self.about));
        }
        if let Some(v) = &self.value {
            s.push_str(&format!(" = {v:?}"));
        }
        if !self.enabled {
            s.push_str(" disabled");
        }
        if self.focused {
            s.push_str(" focused");
        }
        if let Some(l) = self.layer {
            s.push_str(&format!(" in {l}"));
        }
        if let Some(d) = self.dialog {
            s.push_str(&format!(" of {d}"));
        }
        let r = self.rect.map(|v| v.round() as i64);
        s.push_str(&format!(" {r:?}"));
        s
    }
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct Shown {
    pub items: Vec<Item>,
    /// Open menus and the like. They may reach over the window's edge.
    pub popups: Vec<Rect>,
    /// Questions and boxes inside a window: name and place.
    pub dialogs: Vec<(String, Rect)>,
    /// Panels of the desktop beside or over the window, the one on top last.
    pub panels: Vec<Rect>,
    /// Password fields, as far as they are in view, also behind a question.
    pub secrets: Vec<Rect>,
    /// They have the keyboard: nothing behind them can be used.
    pub taken: bool,
    /// How many of the dialogs wait for an answer. One in a panel that stands
    /// beside the window does not.
    pub asking: usize,
    /// A question is in the list that covers everything, but the keyboard is in
    /// the window: it is about to come, or to go.
    pub passing: bool,
}

impl Shown {
    /// Whether a person would see the same. A thing can be another node by now.
    pub fn same(&self, other: &Shown) -> bool {
        fn rest(s: &Shown) -> (&[Rect], &[(String, Rect)], &[Rect], bool, usize) {
            (&s.popups, &s.dialogs, &s.panels, s.taken, s.asking)
        }
        let alike = |(a, b): (&Item, &Item)| Item { node: b.node, ..a.clone() } == *b;
        self.items.len() == other.items.len()
            && self.items.iter().zip(&other.items).all(alike)
            && rest(self) == rest(other)
    }
}

const NAME: usize = 160;
/// A question lies over its whole window, or at least this part of it.
const COVERS: f64 = 0.8;

fn kind(n: &Node) -> &'static str {
    use role::*;
    match n.role {
        // The address line of a browser.
        COMBO_BOX if n.is(state::EDITABLE) => "field",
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

/// Where a browser has a link or a picture in the middle of its text.
const HOLE: char = '\u{fffc}';

fn tidy(s: &str) -> String {
    let mut words: Vec<&str> = s.split(|c: char| c.is_whitespace() || c == HOLE).filter(|w| !w.is_empty()).collect();
    // The words on it and the words for its picture, one after the other.
    let half = words.len() / 2;
    if half > 0 && words.len() % 2 == 0 && words[..half] == words[half..] {
        words.truncate(half);
    }
    words.join(" ").chars().take(NAME).collect()
}

struct Found {
    item: Item,
    up: Option<usize>,
    kids: Vec<usize>,
    gone: bool,
    /// A menu or the like opened from it lies on top and is described inside
    /// it: what it holds starts here.
    opened: Option<usize>,
}

struct Walk<'a> {
    raw: &'a Raw,
    place: Place,
    found: Vec<Found>,
    popups: Vec<Rect>,
    secrets: Vec<Rect>,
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

fn area(r: Rect) -> f64 {
    r[2] * r[3]
}

/// The part that can be seen, when that is most of it or most of what can be
/// seen at all.
fn in_view(r: Rect, clip: Rect) -> Option<Rect> {
    overlap(r, clip).filter(|v| area(*v) > 0.55 * area(r) || area(*v) > 0.5 * area(clip))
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
        let what = if n.secure() { SECURE_ROLE } else { kind(n) };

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
                self.found[c].opened = Some(self.found.len());
            }
            // One that an app of ours draws into its window covers all of it, to
            // catch the clicks beside the list.
            if !same_place(rect, self.place.window) {
                self.popups.push(rect);
            }
        }
        // A small alert in a window only tells something ("moved to the trash").
        let asks = match n.role {
            role::DIALOG | role::FILE_CHOOSER => true,
            role::ALERT => self.place.panel || area(rect) >= COVERS * area(self.place.window),
            _ => false,
        };
        if asks && there {
            at.dialog = Some(self.dialogs.len());
            at.layer = Some("dialog");
            self.dialogs.push((tidy(&n.name), rect));
            if self.place.panel {
                self.found.push(self.about_it(i, n, rect, at));
            }
        }
        if matches!(n.role, role::SCROLL_PANE | role::VIEWPORT) && there {
            at.clip = overlap(at.clip, grown(rect, 6.0)).unwrap_or([0.0; 4]);
        }

        if n.secure() {
            self.secrets.extend(overlap(rect, at.clip));
        }
        let what = if submenu { "menuitem" } else { what };
        if there && (is_control(what) || matches!(what, "text" | "image" | "document")) {
            let me = self.found.len();
            let seen = in_view(rect, at.clip);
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
                    rect: seen.unwrap_or(rect),
                    seen: seen.is_some(),
                    node: i,
                },
                up: at.control,
                kids: Vec::new(),
                gone: false,
                opened: None,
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

    /// Our questions tell the smaller line under their title as a description,
    /// and not as a text of its own.
    fn about_it(&self, node: usize, n: &Node, rect: Rect, at: Inside) -> Found {
        Found {
            item: Item {
                role: "text",
                name: tidy(&n.about),
                about: String::new(),
                value: None,
                enabled: true,
                focused: false,
                secure: false,
                layer: at.layer,
                dialog: at.dialog,
                rect,
                seen: true,
                node,
            },
            up: None,
            kids: Vec::new(),
            gone: false,
            opened: None,
        }
    }

    fn name(&self, n: &Node, what: &str) -> String {
        let name = tidy(&n.name);
        if !name.is_empty() || what != "text" {
            return name;
        }
        // A browser leaves a hole for each thing in the text, in their order.
        let words = |n: &Node| if n.name.is_empty() { n.text.clone().unwrap_or_default() } else { n.name.clone() };
        let mut inside = n.kids.iter().map(|k| words(&self.raw.nodes[*k]));
        let mut all = String::new();
        for c in n.text.as_deref().unwrap_or("").chars() {
            match c {
                HOLE => all.push_str(&inside.next().unwrap_or_default()),
                c => all.push(c),
            }
        }
        tidy(&all)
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
            "slider" => {
                let short = |v: f64| format!("{}", (v * 100.0).round() / 100.0);
                let told = |[now, least, most]: [f64; 3]| format!("{} of {} to {}", short(now), short(least), short(most));
                // Qt gives three zeros, and the amount in words.
                let amount = n.amount.filter(|[_, least, most]| least < most).map(told);
                amount.or(Some(tidy(&n.about))).filter(|a| !a.is_empty())
            }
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
        // While its menu is open, a GTK 4 menu button is named by all of it,
        // and so is the button in that button.
        let around = self.found[i].up.map(|u| &self.found[u]);
        let around = around.filter(|u| same_place(u.item.rect, self.found[i].item.rect));
        let opened = self.found[i].opened.or(around.and_then(|u| u.opened));
        let first_in_menu = opened.and_then(|from| {
            let named = |f: &&Found| f.item.layer.is_some() && !f.item.name.is_empty();
            self.found[from..].iter().find(named).map(|f| f.item.name.clone())
        });
        let f = &mut self.found[i];
        let own = f.item.name.clone();
        if first_in_menu.is_some_and(|w| own.len() > w.len() && own.starts_with(&w)) {
            f.item.name.clear();
        }
        let words_are_the_name = f.item.role == "row" && words.first().is_some_and(|w| *w != own);
        if f.item.name.is_empty() || words_are_the_name {
            // A row may be named by its help text, or by where a folder is.
            let help = std::mem::replace(&mut f.item.name, tidy(&words.join(", ")));
            if f.item.about.is_empty() && !help.starts_with('/') {
                f.item.about = help;
            }
        } else if f.item.about.is_empty() {
            let more: Vec<String> = words.into_iter().filter(|w| !own.contains(w.as_str())).collect();
            f.item.about = tidy(&more.join(", "));
        }
        if f.item.name.is_empty() {
            f.item.name = std::mem::take(&mut f.item.about);
        }
        if f.item.about == f.item.name {
            f.item.about.clear();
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

/// The list for these windows, the app's own first and the one on top last.
/// `places` holds, for each window of the read, where it is on the screen.
/// `keys`: the engine says that the app's window has the keyboard, so a panel
/// only stands beside it.
pub fn shown(raw: &Raw, places: &[(usize, Place)], keys: bool) -> Shown {
    // Panels and questions are our own, and say so at once when the keyboard
    // comes to them. The engine is late with that, and sometimes never says it.
    let says = |(root, _): &(usize, Place)| raw.nodes[*root].is(state::ACTIVE);
    let given = places.iter().any(|p| p.1.panel && says(p));
    let window = places.first().is_some_and(says);
    let mut out = Shown::default();
    for &(root, place) in places {
        let beside = place.panel && !given && (keys || place.whole && window);
        let before = out.dialogs.len();
        let mut w = Walk {
            raw,
            place,
            found: Vec::new(),
            popups: Vec::new(),
            secrets: std::mem::take(&mut out.secrets),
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
        // Only what is in the last question can be used.
        let mut asking = w.dialogs.len();
        while let Some(top) = w.dialogs[..asking].iter().rposition(|d| area(d.1) >= COVERS * area(place.window)) {
            let its = |f: &Found| f.item.dialog == Some(top);
            // Unless the keyboard is back behind it: then it has its answer
            // and is only fading out.
            let mut keys = w.found.iter().filter(|f| f.item.focused).peekable();
            if keys.peek().is_none() || keys.any(its) {
                w.found.iter_mut().filter(|f| !its(f)).for_each(|f| f.item.seen = false);
                break;
            }
            w.found.iter_mut().filter(|f| its(f)).for_each(|f| f.gone = true);
            asking = top;
        }
        out.dialogs = w.dialogs;
        out.secrets = w.secrets;
        if place.panel {
            // The bar and the wallpaper are windows like that as well.
            let Some((_, pane)) = out.dialogs.get(before) else { continue };
            out.panels.push(*pane);
            if !beside {
                out.taken = true;
                out.items.iter_mut().for_each(|i| i.seen = false);
            } else if place.whole {
                out.passing = true;
            }
        }
        if !beside {
            out.asking = asking;
        }
        out.popups.extend(w.popups);
        out.items.extend(w.found.into_iter().filter(|f| !f.gone).map(|f| f.item).filter(|i| {
            // Words and pictures without a name say nothing.
            !(matches!(i.role, "text" | "image") && i.name.is_empty())
        }));
    }
    out
}

/// The names of what is chosen: the folder that the Delete key would take. In
/// a sidebar it only says where one is.
pub fn chosen(raw: &Raw, shown: &Shown) -> Vec<String> {
    let up = raw.parents();
    let aside = |node: usize| std::iter::successors(Some(node), |n| up[*n]).any(|n| raw.nodes[n].name == "Sidebar");
    let is = |i: &&Item| matches!(i.role, "row" | "cell") && i.value.as_deref() == Some("selected");
    let mut all: Vec<&Item> = shown.items.iter().filter(is).filter(|i| !aside(i.node)).collect();
    // As one reads them, not in the order the app made them.
    all.sort_by(|a, b| (a.rect[1], a.rect[0]).partial_cmp(&(b.rect[1], b.rect[0])).unwrap_or(std::cmp::Ordering::Equal));
    all.into_iter().map(|i| i.name.clone()).collect()
}

/// Which windows of the app belong to which windows on the screen (the one in
/// front first): by title and size first, then by one of the two, then
/// whatever is left over. Of two that look the same, the one the app itself
/// calls active is the one in front.
pub fn pair(raw_windows: &[Node], on_screen: &[Win]) -> Vec<(usize, Place)> {
    let mut left: Vec<usize> = (0..on_screen.len()).collect();
    let mut out = Vec::new();
    let mut open: Vec<usize> = (0..raw_windows.len()).collect();
    let titled = |n: &Node, w: &Win| !n.name.is_empty() && n.name == w.title;
    let rules: [&dyn Fn(&Node, &Win) -> bool; 5] = [
        &|n, w| titled(n, w) && fits(n, w) && n.is(state::ACTIVE),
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

/// Two windows of the app could be this one, and nothing tells them apart:
/// a press could go into the wrong one.
pub fn twins(raw_windows: &[Node], win: &Win) -> bool {
    let alike = || raw_windows.iter().filter(|n| n.name == win.title && fits(n, win));
    alike().count() > 1 && !alike().any(|n| n.is(state::ACTIVE))
}

/// Whether this window of an app has the size of that one on the screen.
pub fn fits(n: &Node, w: &Win) -> bool {
    n.rect.is_some_and(|r| fit(r, w).is_some())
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
        panel: false,
        whole: false,
    }
}

/// Where a panel of the desktop is on its screen. They reach from edge to
/// edge, or stand at the right and end at the bottom.
pub fn panel_place(r: [i32; 4], screen: Rect) -> Place {
    let (w, h) = (f64::from(r[2]), f64::from(r[3]));
    Place {
        window: [screen[0] + (screen[2] - w).max(0.0), screen[1] + (screen[3] - h).max(0.0), w, h],
        origin: [f64::from(r[0]), f64::from(r[1])],
        scale: 1.0,
        panel: true,
        whole: screen[2] - w < 2.0 && screen[3] - h < 2.0,
    }
}

/// A place on the screen as a place in the picture that shows `region`.
pub fn dots(r: Rect, region: Rect, frame: [u32; 2]) -> [i64; 4] {
    let (sx, sy) = (f64::from(frame[0]) / region[2], f64::from(frame[1]) / region[3]);
    [
        ((r[0] - region[0]) * sx).round() as i64,
        ((r[1] - region[1]) * sy).round() as i64,
        (r[2] * sx).round() as i64,
        (r[3] * sy).round() as i64,
    ]
}

/// For the session: places in dots of the picture, and dialogs around what
/// they hold, so the brain reads "Delete Report 12?" with every button in it.
pub fn to_nodes(shown: &Shown, owner: TargetBinding, region: Rect, frame: [u32; 2]) -> Vec<AxNode> {
    let words = |s: &str| Some(s.to_string()).filter(|s| !s.is_empty());
    let mut dialogs: Vec<AxNode> = shown
        .dialogs
        .iter()
        .map(|(name, rect)| AxNode {
            role: "group".into(),
            title: words(name),
            enabled: true,
            owner: Some(owner),
            rect: dots(*rect, region, frame),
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
            rect: dots(i.rect, region, frame),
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

#[cfg(test)]
mod tests {
    use super::*;
    use serde::Deserialize;

    /// A window as it really was, from the MiracleOS image (`miracle look`).
    #[derive(Deserialize)]
    struct Seen {
        window: Win,
        raw: Raw,
    }

    fn seen(text: &str) -> Shown {
        let s: Seen = serde_json::from_str(text).unwrap();
        let roots: Vec<Node> = s.raw.roots.iter().map(|r| s.raw.nodes[*r].clone()).collect();
        let places: Vec<(usize, Place)> =
            pair(&roots, &[s.window]).into_iter().map(|(i, p)| (s.raw.roots[i], p)).collect();
        shown(&s.raw, &places, true)
    }

    fn lines(s: &Shown) -> Vec<String> {
        s.items.iter().filter(|i| i.seen).map(Item::line).collect()
    }

    fn has(s: &Shown, line: &str) {
        let all = lines(s);
        assert!(all.iter().any(|l| l.starts_with(line)), "no {line:?} in\n{}", all.join("\n"));
    }

    fn hasnt(s: &Shown, part: &str) {
        let all = lines(s);
        assert!(!all.iter().any(|l| l.contains(part)), "{part:?} in\n{}", all.join("\n"));
    }

    #[test]
    fn rows_are_called_what_a_person_reads_on_them() {
        let files = seen(include_str!("seen/files-downloads.json"));
        has(&files, "row \"Home\" about \"Open Personal Folder\"");
        has(&files, "row \"Trash\" about \"Open Trash\"");
        has(&files, "row \"Documents\" [");
        has(&files, "row \"Downloads\" = \"selected\"");
        has(&files, "button \"Home\" [");
        has(&files, "cell \"clip-006.txt. File\"");
        hasnt(&files, "/var/home");
    }

    #[test]
    fn what_is_chosen_is_not_where_one_is() {
        let mut s: Seen = serde_json::from_str(include_str!("seen/files-downloads.json")).unwrap();
        let look = |s: &Seen| {
            let place = place(s.raw.nodes[0].rect.unwrap(), &s.window);
            chosen(&s.raw, &shown(&s.raw, &[(s.raw.roots[0], place)], true))
        };
        assert!(look(&s).is_empty(), "the sidebar says Downloads");
        for n in s.raw.nodes.iter_mut().filter(|n| n.name.starts_with("clip-002") || n.name.starts_with("clip-003")) {
            n.states |= 1 << state::SELECTED;
        }
        assert_eq!(look(&s), ["clip-003.txt. File", "clip-002.txt. File"], "newest first there");
    }

    #[test]
    fn an_open_menu_is_on_top_and_its_button_keeps_its_name() {
        let menu = seen(include_str!("seen/files-menu.json"));
        has(&menu, "button \"Current Folder Menu\"");
        has(&menu, "menuitem \"New Folder…\" in menu");
        has(&menu, "menuitem \"Paste\" disabled in menu");
        hasnt(&menu, "New Folder… New Document");
        assert_eq!(menu.popups.len(), 1);
    }

    #[test]
    fn a_menu_drawn_into_the_window_is_on_top_too() {
        let menu = seen(include_str!("seen/our-files-menu.json"));
        has(&menu, "menuitem \"New folder\" in menu");
        has(&menu, "menuitem \"Order\" in menu");
        has(&menu, "row \"clip-003.txt\" = \"selected\" [");
        assert!(menu.popups.is_empty(), "it doesn't stick out of the window");
    }

    #[test]
    fn our_own_files_asks_for_a_name_where_the_name_is() {
        let s: Seen = serde_json::from_str(include_str!("seen/our-files-name.json")).unwrap();
        let place = place(s.raw.nodes[0].rect.unwrap(), &s.window);
        let files = shown(&s.raw, &[(s.raw.roots[0], place)], true);
        has(&files, "field \"New name\" = \"New folder\" focused [");
        has(&files, "tab \"Home\" = \"selected\"");
        assert_eq!(chosen(&s.raw, &files), ["New folder"], "a place on the left only says where one is");
    }

    #[test]
    fn whether_a_window_still_looks_the_same() {
        let before = seen(include_str!("seen/files-new-folder.json"));
        let mut now = before.clone();
        now.items.iter_mut().for_each(|i| i.node += 1);
        assert!(before.same(&now), "the same things, read in another order");
        now.items[0].value = Some("Shoot Day 3".into());
        assert!(!before.same(&now), "words were typed");
        let without = Shown {
            dialogs: Vec::new(),
            asking: 0,
            ..before.clone()
        };
        assert!(!before.same(&without), "the question is gone");
        assert!(!before.same(&Shown::default()));
    }

    #[test]
    fn a_question_covers_its_window() {
        let ask = seen(include_str!("seen/files-new-folder.json"));
        assert_eq!(
            lines(&ask).iter().map(|l| l.split(" [").next().unwrap()).collect::<Vec<_>>(),
            [
                "field \"Folder Name\" in dialog of 0",
                "button \"Create\" disabled in dialog of 0",
                "text \"New Folder\" in dialog of 0",
                "button \"Close\" about \"Close the window\" in dialog of 0",
            ]
        );
    }

    #[test]
    fn a_question_with_an_answer_is_only_fading_out() {
        let mut s: Seen = serde_json::from_str(include_str!("seen/files-new-folder.json")).unwrap();
        let look = |s: &Seen| {
            let place = place(s.raw.nodes[0].rect.unwrap(), &s.window);
            shown(&s.raw, &[(s.raw.roots[0], place)], true)
        };
        let open = look(&s);
        assert_eq!(open.asking, 1);
        let behind = open.items.iter().find(|i| i.role == "cell").unwrap().node;
        s.raw.nodes.iter_mut().for_each(|n| n.states &= !(1 << state::FOCUSED));
        assert_eq!(look(&s).asking, 1, "nothing has the keyboard");
        s.raw.nodes[behind].states |= 1 << state::FOCUSED;
        let after = look(&s);
        assert_eq!(after.asking, 0);
        has(&after, "cell ");
        hasnt(&after, "dialog");
    }

    #[test]
    fn a_note_in_a_window_is_no_question() {
        let after = seen(include_str!("seen/files-deleted.json"));
        assert!(after.dialogs.is_empty(), "{:?}", after.dialogs);
        has(&after, "text \"“Shoot Day 3” moved to trash\" [");
        has(&after, "button \"Undo\" [");
        has(&after, "cell \"Downloads. Folder\"");
    }

    #[test]
    fn a_slider_of_ours_tells_its_amount() {
        let sound = seen(include_str!("seen/settings-sound.json"));
        has(&sound, "slider \"Volume\" about \"100%\" = \"100%\"");
        has(&sound, "checkbox \"Small sounds\" = \"on\"");
        has(&sound, "tab \"Sound\" = \"selected\"");
        has(&sound, "field \"Find a setting\" focused");
    }

    #[test]
    fn a_browser_has_an_address_line_and_one_set_of_window_buttons() {
        let web = seen(include_str!("seen/web.json"));
        has(&web, "field \"Search with Google or enter address\"");
        has(&web, "button \"Reload\"");
        has(&web, "tab \"Problem loading page\" = \"selected\"");
        assert_eq!(lines(&web).iter().filter(|l| l.contains("\"Minimize\"")).count(), 1);
    }

    #[test]
    fn a_text_window_is_one_field_with_its_text() {
        let text = seen(include_str!("seen/text.json"));
        let fields: Vec<&Item> = text.items.iter().filter(|i| i.role == "field").collect();
        assert_eq!(fields.len(), 1, "{:?}", lines(&text));
        assert_eq!(fields[0].value.as_deref(), Some("buy two SD cards"));
    }

    #[test]
    fn what_hangs_out_of_view_is_not_there() {
        let clip = [0.0, 48.0, 1204.0, 705.0];
        assert_eq!(in_view([1089.0, 36.0, 37.0, 24.0], clip), None, "half of a button");
        assert_eq!(in_view([0.0, 700.0, 200.0, 80.0], clip), Some([0.0, 700.0, 200.0, 53.0]), "most of a row");
        assert_eq!(in_view([0.0, 48.0, 1204.0, 9000.0], clip), Some(clip), "a long page");
    }

    #[test]
    fn password_fields_are_known_where_they_can_be_seen() {
        let node = |role, rect, kids: &[usize]| Node {
            role,
            states: 1 << state::ENABLED | 1 << state::SHOWING,
            rect: Some(rect),
            kids: kids.to_vec(),
            ..Default::default()
        };
        let mut raw = Raw {
            nodes: vec![
                node(role::FRAME, [0, 0, 400, 300], &[1, 2]),
                node(role::PASSWORD_TEXT, [20, 40, 300, 30], &[]),
                node(role::SCROLL_PANE, [0, 100, 400, 206], &[3]),
                node(role::PASSWORD_TEXT, [20, 290, 300, 40], &[]),
                node(role::DIALOG, [0, 0, 400, 300], &[5]),
                node(role::PASSWORD_TEXT, [50, 120, 200, 30], &[]),
            ],
            roots: vec![0],
            partial: false,
        };
        let win = Win {
            app: "browser".into(),
            x: 100.0,
            y: 10.0,
            width: 400.0,
            height: 300.0,
            ..Default::default()
        };
        let look = |raw: &Raw| shown(raw, &pair(&raw.nodes[..1], std::slice::from_ref(&win)), true);
        let behind = [[120.0, 50.0, 300.0, 30.0], [120.0, 300.0, 300.0, 10.0]];
        assert_eq!(look(&raw).secrets, behind, "the second one is almost scrolled away");
        raw.nodes[0].kids.push(4);
        let s = look(&raw);
        assert_eq!(s.secrets, [behind[0], behind[1], [150.0, 130.0, 200.0, 30.0]], "a question doesn't hide the others");
        assert!(s.items.iter().filter(|i| i.secure).all(|i| i.name.is_empty() && i.value.is_none()));
    }

    #[test]
    fn links_are_read_where_they_stand_in_the_text() {
        let node = |role, name: &str, text: Option<&str>, kids: &[usize]| Node {
            role,
            name: name.into(),
            text: text.map(str::to_string),
            states: 1 << state::ENABLED | 1 << state::SHOWING,
            rect: Some([10, 10, 300, 20]),
            kids: kids.to_vec(),
            ..Default::default()
        };
        let mut window = node(role::FRAME, "Page", None, &[1]);
        window.rect = Some([0, 0, 400, 300]);
        let raw = Raw {
            nodes: vec![
                window,
                node(role::PARAGRAPH, "", Some("Can’t reach \u{fffc}. \u{fffc} for help."), &[2, 3]),
                node(role::STATIC, "", Some("example.org"), &[]),
                node(role::LINK, "Ask here", None, &[]),
            ],
            roots: vec![0],
            partial: false,
        };
        let win = Win {
            id: 1,
            title: "Page".into(),
            app: "browser".into(),
            x: 0.0,
            y: 0.0,
            width: 400.0,
            height: 300.0,
        };
        let s = shown(&raw, &pair(&raw.nodes[..1], &[win]), true);
        has(&s, "text \"Can’t reach example.org. Ask here for help.\"");
        has(&s, "link \"Ask here\"");
    }

    #[test]
    fn of_two_equal_windows_the_active_one_is_in_front() {
        let window = |active| Node {
            role: role::FRAME,
            name: "Calculator".into(),
            states: u64::from(active) << state::ACTIVE | 1 << state::SHOWING,
            rect: Some([0, 0, 360, 600]),
            ..Default::default()
        };
        let front = Win {
            id: 2,
            title: "Calculator".into(),
            app: "calc".into(),
            x: 100.0,
            y: 50.0,
            width: 360.0,
            height: 600.0,
        };
        let two = [window(false), window(true)];
        assert_eq!(pair(&two, std::slice::from_ref(&front))[0].0, 1);
        assert!(!twins(&two, &front));
        assert!(twins(&[window(false), window(false)], &front));
        assert!(!twins(&[window(false)], &front));
    }

    #[test]
    fn a_panel_with_a_question_takes_over_and_the_bar_does_not() {
        let node = |role, name: &str, rect, kids: &[usize]| Node {
            role,
            name: name.into(),
            states: 1 << state::ENABLED | 1 << state::SHOWING,
            rect: Some(rect),
            kids: kids.to_vec(),
            ..Default::default()
        };
        let mut raw = Raw {
            nodes: vec![
                node(role::FRAME, "Notes", [0, 0, 700, 520], &[1]),
                node(role::BUTTON, "New", [10, 10, 60, 30], &[]),
                node(role::FRAME, "", [0, 0, 453, 705], &[3]),
                node(role::DIALOG, "Save it", [10, 10, 433, 300], &[4]),
                node(role::BUTTON, "Save", [300, 250, 128, 40], &[]),
                node(role::FRAME, "", [0, 0, 1204, 753], &[6]),
                node(role::BUTTON, "Search", [600, 10, 60, 30], &[]),
                node(role::FRAME, "", [0, 0, 1204, 753], &[8]),
                node(role::ALERT, "Replace “shoot list”?", [372, 260, 460, 230], &[9]),
                node(role::BUTTON, "Replace", [640, 430, 128, 40], &[]),
            ],
            roots: vec![0, 2, 5, 7],
            partial: false,
        };
        let screen = [0.0, 0.0, 1204.0, 753.0];
        let win = Win {
            id: 1,
            title: "Notes".into(),
            app: "notes".into(),
            x: 51.0,
            y: 140.0,
            width: 700.0,
            height: 520.0,
        };
        let notes = pair(&raw.nodes[..1], &[win])[0].1;
        let (saving, whole) = (panel_place([0, 0, 453, 705], screen), panel_place([0, 0, 1204, 753], screen));

        let s = shown(&raw, &[(0, notes)], true);
        assert_eq!(lines(&s), ["button \"New\" [61, 150, 60, 30]"]);
        let s = shown(&raw, &[(0, notes), (2, saving), (5, whole)], false);
        assert_eq!(lines(&s), ["button \"Save\" in dialog of 0 [1051, 298, 128, 40]"]);
        assert_eq!(s.panels, [[761.0, 58.0, 433.0, 300.0]], "the pane, not the glass around it");
        assert_eq!((s.taken, s.asking), (true, 1));
        let s = shown(&raw, &[(0, notes), (2, saving), (5, whole), (7, whole)], false);
        assert_eq!(lines(&s), ["button \"Replace\" in dialog of 1 [640, 430, 128, 40]"]);
        assert_eq!((s.panels.len(), s.asking), (2, 2));
        raw.nodes[8].about = "It is from yesterday.".into();
        let s = shown(&raw, &[(0, notes), (7, whole)], false);
        assert_eq!(lines(&s)[0], "text \"It is from yesterday.\" in dialog of 0 [372, 260, 460, 230]");
        assert_eq!((lines(&s).len(), s.panels.len(), s.taken, s.asking), (2, 1, true, 1));
        assert!(!s.passing);
        // It tells about itself before it is on the screen and has the keyboard.
        let s = shown(&raw, &[(0, notes), (7, whole)], true);
        assert_eq!((s.passing, s.taken, s.asking), (true, false, 0));
        // Then it has it, whatever the engine says, and so has the panel under a
        // question that leaves the keyboard there.
        let on = 1 << state::ACTIVE;
        let tries = [
            (7, vec![(0, notes), (7, whole)]),
            (2, vec![(0, notes), (2, saving), (7, whole)]),
            (2, vec![(0, notes), (2, saving)]),
        ];
        for (one, places) in tries {
            raw.nodes[one].states |= on;
            for keys in [true, false] {
                let s = shown(&raw, &places, keys);
                assert_eq!((s.taken, s.passing, s.asking), (true, false, places.len() - 1), "{one} {keys}");
            }
            raw.nodes[one].states &= !on;
        }
        // It has its answer, and the window knows that before the engine says so.
        raw.nodes[0].states |= on;
        let s = shown(&raw, &[(0, notes), (7, whole)], false);
        assert_eq!((s.passing, s.taken, s.asking), (true, false, 0));
        raw.nodes[0].states &= !on;

        // Another app's panel stands beside this window, and both can be used.
        let s = shown(&raw, &[(0, notes), (2, saving), (5, whole)], true);
        assert_eq!(lines(&s).len(), 2, "{s:?}");
        assert_eq!((s.panels.len(), s.taken, s.asking, s.passing), (1, false, 0, false));
    }

    #[test]
    fn panels_stand_at_the_right_and_reach_the_bottom() {
        let screen = [0.0, 0.0, 1204.0, 753.0];
        let (saving, whole) = (panel_place([0, 0, 453, 705], screen), panel_place([0, 0, 1204, 753], screen));
        assert_eq!((saving.window, saving.whole), ([751.0, 48.0, 453.0, 705.0], false));
        assert_eq!((whole.window, whole.whole), (screen, true));
    }
}
