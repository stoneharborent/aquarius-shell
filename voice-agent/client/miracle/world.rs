//! The desktop as the agent knows it: the app it works in, what is in its
//! window, and what may be touched there.
//!
//! Eyes and hands share this. What was read is what may be pressed, and
//! before anything goes out, the app it was meant for has to be in front.

use std::cell::RefCell;
use std::collections::HashMap;
use std::os::unix::process::CommandExt;
use std::path::Path;
use std::process::{Command, Stdio};
use std::rc::Rc;
use std::time::{Duration, Instant};

use freefall_client_core::backend::{Accessibility, AxAction, Backends, Capture, Frame, Input};
use freefall_client_core::plan::{Held, PlannedEvent};
use freefall_client_core::privacy::{self, AxNode, CapturePlan, ProcessProbe, TargetBinding, WindowInfo};
use freefall_client_core::protocol::{AxElement, DisplayInfo, Mode};
use freefall_client_core::session::Opened;
use serde_json::{Value, json};

use super::access::{Access, App, Node, Obj, Raw, role, state};
use super::apps::{Apps, Wanted};
use super::ask;
use super::desk::{Desk, Rect, Screen, Win, bare, contains, fit, is_untold, overlap};
use super::elements::{self, Item, Place, Shown};
use super::hands::Hands;
use super::projects;
use super::stop;
use super::toplevels::{Top, Toplevels};
use crate::input;
use crate::pixels::{Canvas, JPEG_QUALITY};
use crate::proc::ProcProbe;

/// What the agent calls the screen when no window is open.
pub const DESKTOP: &str = "Desktop";

/// Apps the agent never looks at and never touches, whatever anyone says: they
/// keep secrets, or a line typed there can do anything to the computer. The
/// private windows of a browser are left alone in the same way.
const PRIVATE: [&str; 21] = [
    "bitwarden",
    "1password",
    "onepassword",
    "keepass",
    "seahorse",
    "proton.pass",
    "protonpass",
    "world.secrets",
    "dashlane",
    "lastpass",
    "ptyxis",
    "terminal",
    "gnome.console",
    "konsole",
    "kitty",
    "alacritty",
    "wezterm",
    "ghostty",
    "xterm",
    "tilix",
    "footclient",
];

pub fn is_private(app: &str) -> bool {
    let app = app.to_lowercase();
    app == "foot" || is_untold(&app) || PRIVATE.iter().any(|s| app.contains(s))
}

/// How long an app may take to tell what is in its window. Most need a few
/// hundredths of a second, but not while they draw something big.
const READ: Duration = Duration::from_millis(2500);
/// How long the agent's app may take to get the keyboard back, or to give it
/// to a question of its own, and how long another one may have it before the
/// agent believes it.
const RETURNS: Duration = Duration::from_millis(3000);
const PASSES: Duration = Duration::from_millis(900);
/// How long a new window has to stay in front before the agent works in it.
const STAYS: Duration = Duration::from_millis(120);
/// How long an app may take to show its first window. Steam needs longer, and
/// then says so itself.
const START: Duration = Duration::from_secs(12);
/// How long an app may take to show a window here before one that is put away
/// has to do. Some only ever have one, and it can be in another project. And
/// the engine remembers of some that they were put away when they ended.
const ONE_MORE: Duration = Duration::from_secs(4);
/// Something opens in a window that looks as it did before: for how long to
/// wait for a new one, if the name of the window fits and if it doesn't.
const SAME: Duration = Duration::from_millis(1200);
const LATE: Duration = Duration::from_secs(6);
/// Another app in front this soon after the agent did something: that is what
/// it did. Later it was the person.
const ITS_DOING: Duration = Duration::from_secs(3);
/// Nothing has moved for this long, and for a few turns of the app itself:
/// then nothing is about to.
const CALM: Duration = Duration::from_millis(150);
const TURNS: u32 = 4;
/// How long to wait for that after a key or a press, and how long for what a
/// key like Control-S is there to bring up.
const SETTLE: Duration = Duration::from_millis(1000);
const COMES: Duration = Duration::from_millis(1200);
const STOPPED: &str = "bad_command: stopped by the user";

/// The app the agent works in.
#[derive(Debug, Clone, PartialEq)]
pub struct Target {
    /// What its windows say they belong to. Empty: the desktop without a window.
    pub app: String,
    /// What a person calls it.
    pub name: String,
    pub binding: TargetBinding,
    /// Which screen, counted from 1.
    pub display: u32,
    /// The agent leaves this app alone.
    pub private: bool,
}

impl Target {
    /// No window is open.
    fn desktop(me: TargetBinding) -> Target {
        Target {
            app: String::new(),
            name: DESKTOP.into(),
            binding: me,
            display: 1,
            private: false,
        }
    }

    /// Nothing of it may be shown, or there is nothing to show.
    pub fn is_unseen(&self) -> bool {
        self.private || self.app.is_empty()
    }
}

/// What is in front now.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Front {
    pub window: Option<Win>,
    /// The engine says that this window has the keyboard. Otherwise it only
    /// lies on top, and the keyboard is in a panel or nowhere.
    pub has_keys: bool,
}

/// What became of the app the agent works in.
#[derive(Debug, Clone, PartialEq)]
pub enum Moved {
    No,
    /// The agent's own order led to another app. It goes on there.
    To(Target),
    /// The person went to this app.
    Away(String),
}

/// The app on the accessibility bus that draws our desktop.
const DESKTOP_PROCESS: &str = "quickshell";
/// How the names of our own apps begin.
const OURS: &str = "miracleos-";
/// The one of them that is a window of the desktop itself, so that the
/// wallpaper is a window of the same process.
const SETTINGS: &str = "miracleos-settings";

/// What a key would meet: the window in front, the panels over it, and whether
/// the thing that had the keyboard still has it.
#[derive(Debug, Clone, Default, PartialEq)]
struct Stand {
    window: Option<(u64, String)>,
    panels: Vec<(Obj, Option<[i32; 4]>)>,
    kept: Option<bool>,
}

/// Something the agent did that can bring up another window or panel.
#[derive(Debug, Clone)]
struct Stir {
    at: Instant,
    /// It is there for that, so the next key waits for it.
    brings: bool,
    before: Stand,
}

/// One look at the window the agent works in.
#[derive(Default)]
struct Look {
    window: Option<Win>,
    /// Windows of other apps lying over it.
    over: Vec<Rect>,
    raw: Raw,
    shown: Shown,
    /// Nobody has asked for it yet.
    fresh: bool,
    /// The picture its places were counted in last.
    frame: Option<(Rect, [u32; 2])>,
    /// Why the app's words are missing.
    trouble: Option<String>,
}

impl Look {
    /// Everything of the agent's app that lies on the screen: the window
    /// itself, then what sticks out of it.
    fn places(&self) -> Vec<Rect> {
        let whole = |r: Rect| {
            let (x, y) = (r[0].floor(), r[1].floor());
            [x, y, (r[0] + r[2]).ceil() - x, (r[1] + r[3]).ceil() - y]
        };
        let window = self.window.as_ref().map(Win::rect);
        window.into_iter().chain(self.on_top().map(whole)).collect()
    }

    /// The windows and panels that were read.
    fn windows(&self) -> Vec<Obj> {
        self.raw.roots.iter().map(|r| self.raw.nodes[*r].obj.clone()).collect()
    }

    fn focused(&self) -> Option<&Item> {
        self.shown.items.iter().find(|i| i.focused)
    }

    /// Open menus and panels: over every window.
    fn on_top(&self) -> impl Iterator<Item = Rect> {
        self.shown.popups.iter().chain(&self.shown.panels).copied()
    }

    /// What is black in a picture: other apps, and whatever stands in a password
    /// field. Most of them can show it.
    fn hidden(&self, plan: &CapturePlan) -> Vec<Rect> {
        let mut all = privacy::visible_parts(plan.region, plan.keep.as_deref().unwrap_or_default());
        let on_top: Vec<Rect> = self.on_top().collect();
        for o in &self.over {
            all.extend(privacy::visible_parts(*o, &on_top));
        }
        all.extend(&self.shown.secrets);
        all
    }

    /// Whether a click there goes to the agent's app.
    fn may_click(&self, x: f64, y: f64) -> bool {
        if self.shown.taken {
            return self.shown.panels.last().is_some_and(|p| contains(*p, x, y));
        }
        if self.on_top().any(|p| contains(p, x, y)) {
            return true;
        }
        self.window.as_ref().is_some_and(|w| contains(w.rect(), x, y)) && !self.over.iter().any(|o| contains(*o, x, y))
    }
}

pub struct World {
    desk: Desk,
    tops: Option<Toplevels>,
    access: Access,
    hands: Hands,
    screens: Vec<Screen>,
    /// App id to what a person calls it.
    names: HashMap<String, String>,
    target: Target,
    look: Look,
    /// What the last picture was taken of.
    pictured: Option<Shown>,
    /// It has changed since, and the brain knows that.
    behind: bool,
    /// How long the last look took.
    looked: Duration,
    /// The last thing the agent itself did.
    acted: Option<Instant>,
    /// The last thing it did that nobody has waited for yet.
    stir: Option<Stir>,
    /// Whether this app says when it has the keyboard. Not known at first.
    tells: Option<bool>,
    /// For what has no process we can name: ourselves.
    me: TargetBinding,
}

pub type Shared = Rc<RefCell<World>>;

fn process(pid: u32) -> Option<TargetBinding> {
    ProcProbe.start_time(pid).map(|start_time| TargetBinding { pid, start_time })
}

/// Which app on the accessibility bus this window belongs to.
fn owner<'a>(apps: &'a [App], win: &Win) -> Option<&'a App> {
    let titled = |n: &Node| !win.title.is_empty() && n.name == win.title;
    let sized = |n: &Node| elements::fits(n, win);
    let rules: [&dyn Fn(&Node) -> bool; 4] = [
        &|n| titled(n) && n.is(state::ACTIVE),
        &|n| titled(n) && sized(n),
        &|n| titled(n),
        &|n| n.is(state::ACTIVE) && sized(n),
    ];
    rules.iter().find_map(|rule| apps.iter().find(|a| a.windows.iter().any(|w| rule(w))))
}

/// The app that tells about this window, which of its windows it is there,
/// and where that is. One process can be on the bus more than once, and only
/// one of those knows about windows.
fn teller<'a>(apps: &'a [App], pid: u32, win: &Win) -> Option<(&'a App, usize, Place)> {
    let tells = |a: &'a App| {
        let pairs = elements::pair(&a.windows, std::slice::from_ref(win));
        pairs.first().map(|(nth, place)| (a, *nth, *place))
    };
    apps.iter().filter(|a| a.pid == pid).find_map(tells).or_else(|| owner(apps, win).and_then(tells))
}

/// The desktop's own windows that can belong to an app for a while: the panel
/// that opens and saves files stands at the right, and a question about it
/// covers the screen. The wallpaper does too, so what comes back for that
/// size is only a maybe.
///
/// Our Files is a program of its own and asks in the same way: `asks` is the
/// process whose windows of that size are questions.
fn panels<'a>(apps: &'a [App], windows: &[Win], screen: Rect, asks: Option<u32>) -> Vec<&'a Node> {
    let untitled = |n: &&Node| !windows.iter().any(|w| !w.title.is_empty() && w.title == n.name);
    let size = |n: &Node| n.rect.map_or((0.0, 0.0), |r| (f64::from(r[2]), f64::from(r[3])));
    let ours = || apps.iter().filter(|a| a.name == DESKTOP_PROCESS);
    let own = || ours().flat_map(|a| &a.windows).filter(untitled);
    let stands = |n: &&Node| {
        let (w, h) = size(n);
        (300.0..=0.5 * screen[2]).contains(&w) && h >= 0.7 * screen[3] && h < screen[3]
    };
    let covers = |n: &&Node| size(n) == (screen[2], screen[3]);
    let Some(files) = own().rfind(stands) else {
        let its = ours().filter(|a| Some(a.pid) == asks).flat_map(|a| &a.windows);
        return its.filter(untitled).filter(covers).collect();
    };
    std::iter::once(files).chain(own().filter(covers)).collect()
}

impl World {
    pub fn connect(names: HashMap<String, String>) -> Result<World, String> {
        let session = zbus::blocking::Connection::session().map_err(|e| format!("desktop: {e}"))?;
        let runtime = std::env::var("XDG_RUNTIME_DIR").map_err(|_| "desktop: no XDG_RUNTIME_DIR")?;
        let desk = Desk::connect(session.clone(), std::path::Path::new(&runtime))?;
        // If the desktop can't tell, one hears so before a long speech.
        desk.windows()?;
        let screens = desk.screens()?;
        let me = process(std::process::id()).ok_or("desktop: no /proc")?;
        Ok(World {
            hands: Hands::connect(session.clone(), &screens)?,
            access: Access::connect(&session)?,
            tops: Toplevels::connect().ok(),
            desk,
            screens,
            names,
            target: Target::desktop(me),
            look: Look::default(),
            pictured: None,
            behind: false,
            looked: Duration::ZERO,
            acted: None,
            stir: None,
            tells: None,
            me,
        })
    }

    pub fn target(&self) -> &Target {
        &self.target
    }

    /// When the agent did something itself.
    pub fn last_act(&self) -> Option<Instant> {
        self.acted
    }

    /// How much of the time for a picture went into looking.
    pub fn looked(&self) -> Duration {
        self.looked
    }

    /// Whether the brain has just heard that the last picture is too old.
    pub fn is_behind(&mut self) -> bool {
        std::mem::take(&mut self.behind)
    }

    pub fn name_of(&self, app: &str) -> String {
        if app.is_empty() {
            return DESKTOP.into();
        }
        if is_untold(app) {
            return "a private window".into();
        }
        let short = || app.rsplit('.').next().unwrap_or(app).to_string();
        self.names.get(&app.to_lowercase()).cloned().unwrap_or_else(short)
    }

    fn sort_out(&mut self, windows: &[Win]) -> Front {
        let Some(tops) = &mut self.tops else {
            // Engines without that protocol: whatever lies on top.
            return Front {
                window: windows.first().cloned(),
                has_keys: true,
            };
        };
        let active = tops.list().ok().and_then(|all| all.into_iter().find(|t| t.activated));
        let window = active.as_ref().and_then(|a| {
            let named = |w: &&Win| w.app == a.app && w.title == a.title;
            windows.iter().find(named).or_else(|| windows.iter().find(|w| w.app == a.app))
        });
        Front {
            has_keys: window.is_some(),
            window: window.or(windows.first()).cloned(),
        }
    }

    pub fn front(&mut self) -> Result<Front, String> {
        let windows = self.desk.windows()?;
        Ok(self.sort_out(&windows))
    }

    /// Every window, also those that are put away.
    fn all(&mut self) -> Result<Vec<Top>, String> {
        Ok(self.tops.as_mut().map(Toplevels::list).transpose()?.unwrap_or_default())
    }

    /// Bring the `nth` of them to the front, wherever it belongs.
    fn activate(&mut self, nth: usize) -> Result<(), String> {
        self.tops.as_mut().map_or(Ok(()), |tops| tops.activate(nth))
    }

    /// Bring a window to the front that is open already: of several, the one
    /// that was used last. Those of another project stay there.
    fn bring(&mut self, own: impl Fn(&str) -> bool, which: Which) -> Result<There, String> {
        let last = self.desk.windows()?.into_iter().find(|w| own(&w.app));
        let all = self.all()?;
        let nth = match which {
            Which::New(before) => stirred(&all, &own, before),
            _ => pick(&all, &own, last.as_ref().map(|w| w.title.as_str())),
        };
        let Some(nth) = nth else { return Ok(There::No) };
        if all[nth].minimized {
            // None of them shows. Somebody has put it away, or the desktop has.
            let project = projects::open();
            match way(which, whose(&all, &own, project.as_ref().map(|p| p.windows(&own)))) {
                Way::Leave => return Ok(There::Elsewhere),
                Way::Desktop if project.is_some_and(|p| p.show(&all[nth].app)) => return Ok(There::Comes),
                _ => {}
            }
        }
        self.activate(nth).map(|()| There::Comes)
    }

    /// Bring the window with this title to the front, or else any, wherever it
    /// belongs. False: the app has none.
    fn raise(&mut self, own: impl Fn(&str) -> bool, title: Option<&str>) -> Result<bool, String> {
        match pick(&self.all()?, own, title) {
            Some(nth) => self.activate(nth).map(|()| true),
            None => Ok(false),
        }
    }

    /// The process that tells about this window.
    fn bind(&mut self, win: &Win) -> Option<TargetBinding> {
        let apps = self.access.apps().unwrap_or_default();
        owner(&apps, win).and_then(|a| process(a.pid))
    }

    /// Work in the app this window belongs to from now on.
    pub fn aim(&mut self, win: Option<&Win>) -> Result<Target, String> {
        self.tells = None;
        self.pictured = None;
        self.stir = None;
        let Some(win) = win else {
            self.target = Target::desktop(self.me);
            self.look = Look::default();
            return Ok(self.target.clone());
        };
        let private = is_private(&win.app);
        let binding = match self.bind(win) {
            _ if private => self.me,
            Some(b) => b,
            None => {
                // It may have been late too often while it was starting.
                self.access.forgive();
                self.bind(win).unwrap_or(self.me)
            }
        };
        let area = |s: &Screen| overlap(s.rect, win.rect()).map_or(0.0, |r| r[2] * r[3]);
        let on = (0..self.screens.len()).max_by(|a, b| area(&self.screens[*a]).total_cmp(&area(&self.screens[*b])));
        self.target = Target {
            app: win.app.clone(),
            name: self.name_of(&win.app),
            binding,
            display: on.unwrap_or(0) as u32 + 1,
            private,
        };
        self.look = Look::default();
        Ok(self.target.clone())
    }

    /// Work in what is in front now.
    pub fn aim_front(&mut self) -> Result<Target, String> {
        let front = self.front()?;
        let target = self.aim(front.window.as_ref())?;
        if front.window.is_some() && !front.has_keys {
            // Nothing has the keyboard: a click on the wallpaper is enough.
            let windows = self.desk.windows()?;
            if !self.saving(&windows) {
                self.bring(|app| app == target.app, Which::Ours)?;
            }
        }
        Ok(target)
    }

    fn leaves_alone(&self, name: &str) -> String {
        format!("private_app: I never look into {name} or work in it")
    }

    /// Whether the agent's app is still the one in front.
    pub fn follow(&mut self) -> Result<Moved, String> {
        let windows = self.desk.windows()?;
        let front = self.sort_out(&windows);
        let its_doing = self.acted.is_some_and(|t| t.elapsed() < ITS_DOING);
        match &front.window {
            Some(w) if front.has_keys && w.app != self.target.app => {
                if its_doing {
                    self.aim(Some(w)).map(Moved::To)
                } else {
                    Ok(Moved::Away(self.name_of(&w.app)))
                }
            }
            // The same app, but another process of it, or one that has only
            // just begun to tell about its windows.
            Some(w) if front.has_keys && !self.target.private => match self.bind(w) {
                Some(b) if b != self.target.binding => self.aim(Some(w)).map(Moved::To),
                _ => Ok(Moved::No),
            },
            // It closed the last window.
            None if !self.target.app.is_empty() => self.aim(None).map(Moved::To),
            _ => Ok(Moved::No),
        }
    }

    /// Open an app, a folder or a web page, and work in its window from now on.
    pub fn open(&mut self, said: &str, apps: &Apps) -> Result<Opened, String> {
        let home = std::env::var("HOME").unwrap_or_default();
        let wanted = apps.find(said, Path::new(&home))?;
        if let Some(c) = wanted.classes.iter().find(|c| is_private(c)) {
            return Err(self.leaves_alone(&self.name_of(c)));
        }
        let before: Vec<(u64, String)> = self.desk.windows()?.into_iter().map(|w| (w.id, w.title)).collect();
        let tops = self.all()?;
        let own = |app: &str| wanted.is(app);
        let there = if !wanted.any_window {
            There::No
        } else if is_for_desktop(&tops, own) && projects::click(&wanted.id) {
            There::Clicked
        } else {
            self.bring(own, Which::Ours)?
        };
        match there {
            There::Comes | There::Clicked => {}
            There::Elsewhere => start(&wanted.more)?,
            There::No => start(&wanted.run)?,
        }
        let win = self.arrival(&wanted, &before, &tops, there)?;
        // The brain knows what is in an app that has just been started.
        let old = self.all()?.iter().any(|t| t.activated && tops.iter().any(|b| b.id == t.id));
        let mut target = self.aim(Some(&win))?;
        // An app tells about its window a moment after it shows it.
        let until = Instant::now() + Duration::from_millis(1800);
        while target.binding == self.me && Instant::now() < until && stop::nap(Duration::from_millis(80)) {
            target = self.aim(Some(&win))?;
        }
        self.acted = Some(Instant::now());
        Ok(Opened {
            kind: wanted.kind,
            via: if old { "activate" } else { "launch" },
            display: target.display,
            binding: target.binding,
            name: target.name,
            id: target.app,
        })
    }

    /// Wait until a window of this app is in front, and help it there.
    /// `before` are the windows that could be seen before it, `tops` all of
    /// them, and `there` is what was already done about them.
    fn arrival(
        &mut self,
        wanted: &Wanted,
        before: &[(u64, String)],
        tops: &[Top],
        there: There,
    ) -> Result<Win, String> {
        let start = Instant::now();
        // When a window that is put away was last told to come.
        let mut told = (there == There::Comes).then_some(start);
        let mut behind: Option<Instant> = None;
        let mut came: Option<(u64, Instant)> = None;
        let own = |w: &Win| wanted.is(&w.app);
        let changed = |w: &Win| !before.iter().any(|(id, title)| *id == w.id && *title == w.title);
        // Where there is nothing new: it may have opened in a window that is
        // there already, and looks the same.
        let the_same = |w: &Win| {
            let called = wanted.title.as_ref().is_none_or(|t| *t == w.title);
            start.elapsed() > if called { SAME } else { LATE }
        };
        while start.elapsed() < START {
            let windows = self.desk.windows()?;
            let front = self.sort_out(&windows);
            let front = front.window.filter(|_| front.has_keys);
            if let Some(w) = &front {
                let it = own(w) && (wanted.any_window || changed(w) || the_same(w));
                // Some windows go by another name than their app.
                let new = !before.iter().any(|(id, _)| *id == w.id);
                let odd = new && !own(w) && start.elapsed() > Duration::from_millis(1500) && !windows.iter().any(own);
                if it || odd {
                    // Another app that has just started can still come over it.
                    let since = came.filter(|(id, _)| *id == w.id).map_or_else(Instant::now, |(_, t)| t);
                    if since.elapsed() >= STAYS {
                        return Ok(w.clone());
                    }
                    came = Some((w.id, since));
                } else {
                    came = None;
                }
            }
            // The new one first. An old one of the same app must not come over it.
            let old = |w: &&Win| own(w) && (wanted.title.is_none() || the_same(w));
            let next = windows.iter().find(|w| own(w) && changed(w)).or_else(|| windows.iter().find(old));
            if let Some(w) = next.filter(|w| front.as_ref().is_none_or(|f| f.id != w.id)) {
                if behind.get_or_insert_with(Instant::now).elapsed() > Duration::from_millis(250) {
                    self.raise(|app| wanted.is(app), Some(&w.title))?;
                    behind = Some(Instant::now());
                }
            }
            if !windows.iter().any(own) {
                let own = |app: &str| wanted.is(app);
                let comes = match told {
                    // The desktop may have said yes and done nothing: it can't
                    // before somebody has clicked in it. Then any will do.
                    Some(at) => at.elapsed() > ONE_MORE && self.raise(own, None)?,
                    None if there == There::Clicked => false,
                    None if start.elapsed() > ONE_MORE => self.bring(own, Which::Any)? == There::Comes,
                    // A page can come into a window that is put away, and an app
                    // can start with one. Those of other projects get new names
                    // by themselves.
                    None if there == There::No && start.elapsed() > SAME => {
                        self.bring(own, Which::New(tops))? == There::Comes
                    }
                    None => false,
                };
                if comes {
                    told = Some(Instant::now());
                }
            }
            if !stop::nap(Duration::from_millis(50)) {
                return Err(STOPPED.into());
            }
        }
        let name = wanted.classes.first().map_or("it".into(), |c| self.name_of(c));
        // Whoever reads the report wants to know which of the two it was.
        let windows = self.desk.windows()?;
        let over = self.sort_out(&windows).window.filter(|w| !own(w) && windows.iter().any(own));
        Err(match over.map(|w| self.name_of(&w.app)) {
            Some(other) => format!("open_failed: {name} has a window, but {other} stays in front of it"),
            None => format!("open_failed: {name} didn't show a window"),
        })
    }

    /// Look at the window now. Our own apps list a question a moment before it
    /// is on the screen, and a moment after it has its answer: then again.
    fn look(&mut self) -> Result<(), String> {
        let start = Instant::now();
        loop {
            let done = self.glance();
            self.looked = start.elapsed();
            if !self.look.shown.passing || self.looked > RETURNS || !stop::nap(Duration::from_millis(40)) {
                return done;
            }
        }
    }

    /// Where the window is, what lies over it, what is in it.
    fn glance(&mut self) -> Result<(), String> {
        self.look = Look::default();
        if self.target.is_unseen() {
            self.look.fresh = true;
            return Ok(());
        }
        let windows = self.desk.windows()?;
        let Front { window: front, has_keys } = self.sort_out(&windows);
        let front = front.filter(|w| w.app == self.target.app);
        let Some(window) = front.or_else(|| windows.iter().find(|w| w.app == self.target.app).cloned()) else {
            return Err("the window is gone".into());
        };
        let over = windows.iter().take_while(|w| w.id != window.id).map(Win::rect).collect();
        let mut look = Look {
            window: Some(window.clone()),
            over,
            fresh: true,
            ..Default::default()
        };
        if let Err(why) = self.read(&window, &windows, has_keys, &mut look) {
            look.trouble = Some(why);
        }
        self.look = look;
        Ok(())
    }

    fn is_ours(&self) -> bool {
        self.target.app.starts_with(OURS)
    }

    /// The process of the agent's app, if it asks its own questions.
    fn asks(&self) -> Option<u32> {
        (self.is_ours() && self.target.app != SETTINGS).then_some(self.target.binding.pid)
    }

    fn screen(&self) -> Rect {
        let nth = (self.target.display as usize).saturating_sub(1);
        self.screens.get(nth).or(self.screens.first()).map_or([0.0; 4], |s| s.rect)
    }

    fn read(&mut self, window: &Win, windows: &[Win], has_keys: bool, look: &mut Look) -> Result<(), String> {
        let apps = self.access.apps()?;
        let (app, nth, place) = teller(&apps, self.target.binding.pid, window)
            .ok_or("silent_app: this app doesn't tell what is in its window")?;
        let screen = self.screen();
        let mut wanted = vec![(app.windows[nth].obj.clone(), place)];
        for p in panels(&apps, windows, screen, self.asks()) {
            wanted.push((p.obj.clone(), elements::panel_place(p.rect.unwrap_or_default(), screen)));
        }
        if wanted.len() == 1 && elements::twins(&app.windows, window) {
            return Err("silent_app: this app has two windows that look the same".into());
        }
        let objs: Vec<Obj> = wanted.iter().map(|(o, _)| o.clone()).collect();
        let raw = self.access.read(&objs, READ);
        let answered = |(o, p): &(Obj, Place)| Some((*raw.roots.iter().find(|r| raw.nodes[**r].obj == *o)?, *p));
        let places: Vec<(usize, Place)> = wanted.iter().filter_map(answered).collect();
        if places.first().is_none_or(|(root, _)| raw.nodes[*root].obj != wanted[0].0) {
            return Err("silent_app: this app didn't answer".into());
        }
        look.shown = elements::shown(&raw, &places, has_keys);
        look.raw = raw;
        Ok(())
    }

    /// A picture of what the plan allows, black everywhere else.
    fn picture(&mut self, plan: &CapturePlan) -> Result<Canvas, String> {
        let [x, y, w, h] = plan.region;
        if self.target.is_unseen() {
            // Plain, not black: black reads as "the screen is off".
            let mut c = Canvas::black((w / 2.0).max(1.0) as u32, (h / 2.0).max(1.0) as u32);
            c.rgb.fill(0x60);
            return Ok(c);
        }
        let mut c = self.desk.picture([x as i32, y as i32, w as i32, h as i32])?;
        privacy::black_out(&mut c.rgb, c.width, c.height, 3, plan.region, &self.look.hidden(plan));
        Ok(fit(c))
    }

    /// Whether these events reach the agent's app and nothing else.
    fn may_post(&mut self, events: &[PlannedEvent]) -> Result<(), String> {
        let windows = self.in_front()?;
        let places: Vec<(f64, f64)> = events
            .iter()
            .filter_map(|e| match e {
                PlannedEvent::MouseMove { x, y } => Some((*x, *y)),
                _ => None,
            })
            .collect();
        if places.is_empty() {
            return Ok(());
        }
        let was = self.look.window.as_ref().ok_or("stale_target")?;
        let now = windows.iter().find(|w| w.id == was.id).ok_or("stale_target")?;
        if now.rect() != was.rect() {
            return Err("stale_target".into());
        }
        self.look.over = windows.iter().take_while(|w| w.id != was.id).map(Win::rect).collect();
        if places.iter().all(|(x, y)| self.look.may_click(*x, *y)) {
            Ok(())
        } else {
            Err("off_target_window".into())
        }
    }

    /// The panel that opens and saves files is up now, or a question of the
    /// agent's app.
    fn saving(&mut self, windows: &[Win]) -> bool {
        let (screen, asks) = (self.screen(), self.asks());
        self.access.apps().is_ok_and(|apps| !panels(&apps, windows, screen, asks).is_empty())
    }

    /// The agent's app has to be in front. After a question it takes a moment
    /// until it is again, and so does a panel until it tells about itself.
    fn in_front(&mut self) -> Result<Vec<Win>, String> {
        if self.target.private {
            return Err(self.leaves_alone(&self.target.name));
        }
        let start = Instant::now();
        loop {
            let windows = self.desk.windows()?;
            let front = self.sort_out(&windows);
            let mine = front.window.as_ref().is_some_and(|w| w.app == self.target.app);
            if mine && (front.has_keys || self.saving(&windows)) {
                return Ok(windows);
            }
            if start.elapsed() > if mine { RETURNS } else { PASSES } {
                return Err("not_in_front: another window is in front now".into());
            }
            if !stop::nap(Duration::from_millis(40)) {
                return Err(STOPPED.into());
            }
        }
    }

    fn stand(&mut self) -> Result<Stand, String> {
        let windows = self.desk.windows()?;
        let front = self.sort_out(&windows);
        let screen = self.screen();
        let apps = self.access.apps()?;
        let on = self.look.focused().and_then(|i| self.look.raw.nodes.get(i.node)).map(|n| n.obj.clone());
        Ok(Stand {
            window: front.window.filter(|_| front.has_keys).map(|w| (w.id, w.title)),
            panels: panels(&apps, &windows, screen, self.asks()).into_iter().map(|n| (n.obj.clone(), n.rect)).collect(),
            kept: on.map(|o| self.access.look(&o).is_some_and(|n| n.is(state::FOCUSED))),
        })
    }

    /// Keys go to whatever has the keyboard. After a shortcut, Return or a
    /// press that can be somewhere else a moment later, and words meant for
    /// the new window would end up in the old one.
    ///
    /// Wait until nothing moves any more. True: something did.
    fn settle(&mut self) -> Result<bool, String> {
        let Some(stir) = self.stir.take() else { return Ok(false) };
        if stir.at.elapsed() >= if stir.brings { COMES + CALM } else { SETTLE } {
            return Ok(false);
        }
        let asked = Instant::now();
        let mut last = self.stand()?;
        // An app that is busy drawing answers late, and moves late as well.
        let mut slow = asked.elapsed();
        let mut moved = last != stir.before;
        let mut since = if moved { Instant::now() } else { stir.at };
        while since.elapsed() < if stir.brings && !moved { COMES } else { CALM + slow * TURNS }
            && stir.at.elapsed() < COMES + SETTLE
        {
            if !stop::nap(Duration::from_millis(40)) {
                return Err(STOPPED.into());
            }
            if stir.brings && last.kept.is_none() {
                // Nothing in the window had the keyboard, as in a folder that
                // was just opened. What comes up takes it.
                self.look()?;
                self.look.fresh = false;
            }
            let asked = Instant::now();
            let now = self.stand()?;
            slow = slow.max(asked.elapsed());
            if now != last {
                (last, moved, since) = (now, true, Instant::now());
            }
        }
        if moved {
            self.look()?;
            self.look.fresh = false;
        }
        Ok(moved)
    }

    /// After a question the engine gives the window back a moment before the
    /// app knows it. Keys in between are lost.
    fn awake(&mut self) -> Result<(), String> {
        let asked = ask::over().is_some_and(|t| t < Duration::from_secs(2));
        // Our own panel takes the keyboard when it opens.
        if self.look.shown.taken || (self.tells == Some(false) && !asked) {
            return Ok(());
        }
        let start = Instant::now();
        let mut looked = false;
        while !self.access.active(&self.look.windows()) {
            if start.elapsed() > Duration::from_millis(if self.tells == Some(true) { 1500 } else { 400 }) {
                if self.tells == Some(true) {
                    return Err("not_in_front: this window doesn't have the keyboard".into());
                }
                self.tells = Some(false);
                return Ok(());
            }
            if !stop::nap(Duration::from_millis(30)) {
                return Err(STOPPED.into());
            }
            if !looked && start.elapsed() > Duration::from_millis(200) {
                // It may be another window of the app by now.
                looked = true;
                self.look()?;
                self.look.fresh = false;
            }
        }
        self.tells = Some(true);
        Ok(())
    }

    /// What a key would meet now: for the last check before something can go
    /// wrong, when the brain has to know what is chosen and what has the
    /// keyboard. `frame`: the last picture it got.
    pub fn now(&mut self, frame: u32) -> Value {
        let trouble = self.settle().and_then(|_| self.look()).err().or(self.look.trouble.clone());
        self.look.fresh = false;
        self.behind = !self.pictured.as_ref().is_some_and(|p| p.same(&self.look.shown));
        let Look { raw, shown, .. } = &self.look;
        let on = self.look.focused();
        let dialog = on.and_then(|i| i.dialog).or(shown.asking.checked_sub(1));
        let words = |d: usize| {
            let inside = shown.items.iter().filter(|i| i.dialog == Some(d) && i.role == "text");
            let all = std::iter::once(shown.dialogs[d].0.clone()).chain(inside.map(|i| i.name.clone()));
            all.filter(|w| !w.is_empty()).take(6).collect::<Vec<_>>()
        };
        json!({
            "app": self.target.app,
            "name": self.target.name,
            "private": self.target.private,
            "panel": shown.taken,
            "focus": on.map(|i| json!({
                "role": i.role,
                "name": i.name,
                "about": i.about,
                "on": i.value.as_deref() == Some("on"),
                "lines": raw.nodes[i.node].is(state::MULTI_LINE) || i.role == "document",
                "web": raw.within(i.node, |n| n.role == role::DOCUMENT_WEB),
                "in": i.layer,
            })),
            "chosen": elements::chosen(raw, shown),
            "asks": dialog.map(words).unwrap_or_default(),
            "changed_since": self.behind.then_some(frame),
            "trouble": trouble,
        })
    }

    /// Which of the things read last this element is.
    fn item(&self, el: &AxElement, region: Rect, frame: [u32; 2]) -> Option<&Item> {
        let words = |s: &Option<String>| s.clone().unwrap_or_default();
        self.look.shown.items.iter().find(|i| {
            i.seen
                && i.role == el.role
                && elements::dots(i.rect, region, frame) == [el.x, el.y, el.w, el.h]
                && (i.secure || (i.name == words(&el.title) && i.about == words(&el.label)))
        })
    }

    fn click_middle(&mut self, r: Rect) -> Result<(), String> {
        let window = self.look.window.as_ref().ok_or("stale_target")?.rect();
        // Half of a long row can lie outside.
        let inside = if self.look.on_top().any(|p| overlap(p, r).is_some()) {
            r
        } else {
            overlap(r, window).unwrap_or(r)
        };
        let (x, y) = (inside[0] + inside[2] / 2.0, inside[1] + inside[3] / 2.0);
        let click = [
            PlannedEvent::MouseMove { x, y },
            PlannedEvent::MouseDown {
                button: freefall_client_core::lines::Button::Left,
            },
            PlannedEvent::MouseUp {
                button: freefall_client_core::lines::Button::Left,
            },
        ];
        self.may_post(&click)?;
        input::drive_post(&mut Held::default(), &click, |e| self.hands.send(e)).map(|_| ())
    }

    /// The keyboard goes to this thing, by its own means or by a click.
    fn focus(&mut self, node: &Node, rect: Rect) -> Result<&'static str, String> {
        let there = |w: &mut World| {
            (0..8).any(|i| {
                if i > 0 {
                    stop::nap(Duration::from_millis(25));
                }
                w.access.look(&node.obj).is_some_and(|n| n.is(state::FOCUSED))
            })
        };
        if node.is(state::FOCUSED) || (self.access.focus(&node.obj)? && there(self)) {
            return Ok("ax-focus");
        }
        self.click_middle(rect)?;
        Ok("hid-events")
    }

    fn act(&mut self, item: Item, action: &AxAction) -> Result<&'static str, String> {
        self.in_front()?;
        let node = self.look.raw.nodes.get(item.node).cloned().ok_or("stale_target")?;
        let writes = matches!(item.role, "field" | "document" | "terminal") || item.secure;
        // Return is what a GTK field makes of a press.
        let action = if writes && *action == AxAction::Press { &AxAction::Focus } else { action };
        let before = if *action == AxAction::Press { Some(self.stand()?) } else { None };
        self.acted = Some(Instant::now());
        let done = match action {
            AxAction::Focus => self.focus(&node, item.rect),
            // An app may open a menu only for a real click: the engine wants
            // to know which one it belongs to. In a menu of ours the list
            // behind a line opens only under the mouse.
            AxAction::Press if opens_a_menu(&node) || self.is_ours() && node.role == role::MENU_ITEM => {
                self.click_middle(item.rect).map(|()| "hid-events")
            }
            AxAction::Press => match self.access.press(&node.obj) {
                Ok(true) => Ok("ax-press"),
                // Rows and check boxes of GTK 4 have no such thing.
                Ok(false) | Err(_) => self.click_middle(item.rect).map(|()| "hid-events"),
            },
            AxAction::Insert(text) => {
                self.awake()?;
                self.focus(&node, item.rect)?;
                self.write(text, Some(&node))
            }
        };
        self.stir = before.map(|before| Stir {
            at: Instant::now(),
            brings: false,
            before,
        });
        done
    }

    /// Write where the keyboard is. The engine leaves out letters that are on
    /// no key without a word, so those go straight into the field.
    fn write(&mut self, text: &str, into: Option<&Node>) -> Result<&'static str, String> {
        let mut text = std::borrow::Cow::from(text);
        if !on_a_keyboard(&text) {
            if let Some(node) = into
                && self.access.insert(&node.obj, &text)?
            {
                return Ok("ax-insert");
            }
            text = plainly(&text).into();
            if !on_a_keyboard(&text) {
                return Err("bad_command: this field only takes letters that are on the keyboard".into());
            }
        }
        let keys = [PlannedEvent::Unicode { text: text.into() }];
        input::drive_post(&mut Held::default(), &keys, |e| self.hands.send(e))
    }

    /// Send these events to the agent's app, once it is ready for them.
    fn post(&mut self, events: &[PlannedEvent], held: &mut Held) -> Result<&'static str, String> {
        let keys = events.iter().any(|e| matches!(e, PlannedEvent::KeyDown { .. } | PlannedEvent::Unicode { .. }));
        // The session has looked for a password field already, but before
        // whatever came up since.
        if keys && self.settle()? && writes(events) && self.look.focused().is_some_and(|i| i.secure) {
            return Err(privacy::SECURE_FIELD.into());
        }
        self.may_post(events)?;
        if keys {
            self.awake()?;
        }
        let stir = match brings(events) {
            Some(brings) => Some((brings, self.stand()?)),
            None => None,
        };
        self.acted = Some(Instant::now());
        let via = if let [PlannedEvent::Unicode { text }] = events {
            let on = self.look.focused().filter(|i| !i.secure);
            let into = on.and_then(|i| self.look.raw.nodes.get(i.node)).cloned();
            self.write(text, into.as_ref())
        } else {
            let events: Vec<PlannedEvent> = events.iter().cloned().map(as_on_the_keyboard).collect();
            let sent = input::drive_post(held, &events, |e| self.hands.send(e));
            sent.and_then(|via| self.hands.arrived().map(|()| via))
        };
        self.stir = stir.map(|(brings, before)| Stir {
            at: Instant::now(),
            brings,
            before,
        });
        via
    }
}

/// A press on this opens something that hangs on it.
fn opens_a_menu(n: &Node) -> bool {
    n.is(state::HAS_POPUP) || n.is(state::EXPANDABLE) || matches!(n.role, role::COMBO_BOX | role::PUSH_BUTTON_MENU)
}

/// The brain has its key names from the Mac, where Delete is what is called
/// Backspace here. Whoever says "delete" on this keyboard means the other one.
fn as_on_the_keyboard(e: PlannedEvent) -> PlannedEvent {
    let named = |key: String| if key == "delete" { "forwarddelete".into() } else { key };
    match e {
        PlannedEvent::KeyDown { key } => PlannedEvent::KeyDown { key: named(key) },
        PlannedEvent::KeyUp { key } => PlannedEvent::KeyUp { key: named(key) },
        e => e,
    }
}

/// Words, or a key that hands them in.
fn writes(events: &[PlannedEvent]) -> bool {
    events.iter().any(|e| match e {
        PlannedEvent::Unicode { .. } => true,
        PlannedEvent::KeyDown { key } => matches!(key.as_str(), "return" | "space"),
        _ => false,
    })
}

/// Whether another window or panel can be there after these events, and
/// whether they are meant to bring one up.
fn brings(events: &[PlannedEvent]) -> Option<bool> {
    let mut keys = Vec::new();
    for e in events {
        match e {
            PlannedEvent::MouseDown { .. } => return Some(false),
            PlannedEvent::Unicode { text } => return text.contains('\n').then_some(false),
            PlannedEvent::KeyDown { key } => keys.push(key.as_str()),
            _ => {}
        }
    }
    let last = *keys.last()?;
    let held = |k: &&str| matches!(k.trim_start_matches("right"), "control" | "option" | "cmd");
    if !keys.iter().any(held) {
        let f_key = last.len() > 1 && last.starts_with('f') && last[1..].parse::<u8>().is_ok();
        // Files asks before it deletes something for good.
        let for_good = matches!(last, "delete" | "forwarddelete") && keys.iter().any(|k| k.ends_with("shift"));
        return (f_key || for_good || matches!(last, "return" | "escape" | "space")).then_some(false);
    }
    match last {
        // They only change the text, or what is chosen in it.
        "a" | "c" | "v" | "x" | "z" | "y" | "b" | "i" | "u" => None,
        "left" | "right" | "up" | "down" | "home" | "end" | "backspace" | "delete" | "forwarddelete" => None,
        k => Some(matches!(k, "n" | "o" | "p" | "s" | "t")),
    }
}

/// Which window to bring to the front: the newest with this title, or else the
/// newest. One that is put away only if none shows: it can have the same title
/// and belong to another project.
fn pick(all: &[Top], own: impl Fn(&str) -> bool, title: Option<&str>) -> Option<usize> {
    let newest = |fits: &dyn Fn(&Top) -> bool| all.iter().rposition(|t| own(&t.app) && fits(t));
    let named = |t: &Top| !t.minimized && Some(t.title.as_str()) == title;
    newest(&named).or_else(|| newest(&|t| !t.minimized)).or_else(|| newest(&|_| true))
}

/// The newest window of an app that is put away and has something new to show.
fn stirred(all: &[Top], own: impl Fn(&str) -> bool, before: &[Top]) -> Option<usize> {
    let same = |t: &Top| before.iter().any(|b| b.id == t.id && b.title == t.title);
    all.iter().rposition(|t| t.minimized && own(&t.app) && !same(t))
}

/// Whether the desktop can choose what comes: none of the app's windows shows,
/// and none is a browser's private one. It doesn't tell those apart.
fn is_for_desktop(all: &[Top], own: impl Fn(&str) -> bool) -> bool {
    all.iter().filter(|t| own(bare(&t.app))).all(|t| t.minimized && own(&t.app))
}

/// What came of bringing an app to the front that may be open already.
#[derive(Debug, Clone, Copy, PartialEq)]
enum There {
    /// One of its windows comes.
    Comes,
    /// The desktop sees to it that one comes, an old one or a new one.
    Clicked,
    /// It has windows, but only in other projects.
    Elsewhere,
    No,
}

/// Which of an app's windows is asked for.
#[derive(Debug, Clone, Copy)]
enum Which<'a> {
    /// One of this project. If there is none, the app can still be started.
    Ours,
    /// One that has something new to show. This is how all of them were called
    /// until now.
    New(&'a [Top]),
    /// Nothing has come by itself, so any will do, and best one of this project.
    Any,
}

/// To which project the windows of an app belong when none of them shows.
#[derive(Debug, Clone, Copy, PartialEq)]
enum Whose {
    /// To the one that is open.
    Ours,
    Others,
    /// Some to this one and some to others, and only the desktop knows which.
    Both,
    /// The same, but some are a browser's private ones. The desktop doesn't
    /// tell those apart, so it could pick one.
    Unclear,
}

/// How a window comes to the front when none of the app shows.
#[derive(Debug, PartialEq)]
enum Way {
    /// We take the one we have found.
    Take,
    /// The desktop picks one of this project.
    Desktop,
    /// They stay where they are.
    Leave,
}

fn way(which: Which, whose: Whose) -> Way {
    match (which, whose) {
        (_, Whose::Ours) | (Which::Any, Whose::Others) | (Which::New(_), Whose::Unclear) => Way::Take,
        (_, Whose::Both) | (Which::Any, Whose::Unclear) => Way::Desktop,
        (_, Whose::Others) | (Which::Ours, Whose::Unclear) => Way::Leave,
    }
}

/// `here` is how many of them the desktop counts in this project.
fn whose(all: &[Top], own: impl Fn(&str) -> bool, here: Option<usize>) -> Whose {
    // Without our desktop there are no projects.
    let Some(here) = here else { return Whose::Ours };
    let mine = all.iter().filter(|t| own(&t.app)).count();
    let with_private = all.iter().filter(|t| own(bare(&t.app))).count();
    match here {
        n if n >= with_private => Whose::Ours,
        0 => Whose::Others,
        _ if mine == with_private => Whose::Both,
        _ => Whose::Unclear,
    }
}

/// Start a program that lives on without us, also when somebody ends us and
/// everything we belong to.
fn start(run: &[String]) -> Result<(), String> {
    let (program, rest) = run.split_first().ok_or("open_failed: nothing to start")?;
    let mut child = Command::new(program)
        .args(rest)
        .process_group(0)
        // What only the brain and we may know.
        .env_remove(freefall_client_core::owner::TOKEN_ENV)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("open_failed: {program}: {e}"))?;
    std::thread::spawn(move || child.wait());
    Ok(())
}

/// Letters every keyboard has, and Return and Tab.
fn on_a_keyboard(text: &str) -> bool {
    text.chars().all(|c| matches!(c, ' '..='~' | '\n' | '\t'))
}

/// The printer's signs as a keyboard writes them.
fn plainly(text: &str) -> String {
    let mut out = String::new();
    for c in text.chars() {
        match c {
            '\u{2018}' | '\u{2019}' | '\u{201a}' | '\u{2032}' => out.push('\''),
            '\u{201c}' | '\u{201d}' | '\u{201e}' | '\u{2033}' => out.push('"'),
            '\u{2010}'..='\u{2015}' | '\u{2212}' => out.push('-'),
            '\u{a0}' | '\u{2009}' | '\u{202f}' => out.push(' '),
            '\u{2026}' => out.push_str("..."),
            c => out.push(c),
        }
    }
    out
}

struct Eyes(Shared);
struct Touch(Shared);
struct Keys {
    world: Shared,
    held: Held,
}

/// The three as the session wants them.
pub fn backends(world: &Shared) -> Backends {
    Backends {
        capture: Box::new(Eyes(world.clone())),
        ax: Box::new(Touch(world.clone())),
        input: Box::new(Keys {
            world: world.clone(),
            held: Held::default(),
        }),
        probe: Box::new(ProcProbe),
    }
}

impl Capture for Eyes {
    fn refresh(&mut self) {
        // Without a window there is no picture either, and the session says so.
        let _ = self.0.borrow_mut().look();
    }

    fn displays(&self) -> Vec<DisplayInfo> {
        let world = self.0.borrow();
        let as_told = |(i, s): (usize, &Screen)| DisplayInfo {
            id: i as u32 + 1,
            width_pt: s.rect[2],
            height_pt: s.rect[3],
            scale: s.scale,
            origin: [s.rect[0], s.rect[1]],
        };
        world.screens.iter().enumerate().map(as_told).collect()
    }

    fn display_bounds(&self, display: u32) -> Option<[f64; 4]> {
        let world = self.0.borrow();
        world.screens.get((display as usize).checked_sub(1)?).map(|s| s.rect)
    }

    fn windows(&self) -> Vec<WindowInfo> {
        let world = self.0.borrow();
        let owner = world.target.binding;
        let places = if world.target.is_unseen() {
            world.screens.iter().take(1).map(|s| s.rect).collect()
        } else {
            world.look.places()
        };
        places
            .into_iter()
            .map(|rect| WindowInfo {
                owner,
                rect,
                on_screen: true,
            })
            .collect()
    }

    fn grab(&mut self, _display: u32, plan: &CapturePlan) -> Result<Frame, String> {
        let mut world = self.0.borrow_mut();
        let c = world.picture(plan)?;
        world.pictured = Some(world.look.shown.clone());
        world.behind = false;
        Ok(Frame {
            jpeg: c.jpeg(JPEG_QUALITY)?,
            width: c.width,
            height: c.height,
            owner: Some(world.target.binding),
        })
    }
}

impl Accessibility for Touch {
    fn tree(&mut self, target: TargetBinding, region: [f64; 4], frame: [u32; 2]) -> Result<Vec<AxNode>, String> {
        let mut world = self.0.borrow_mut();
        // The picture was made a moment ago from the same look. Everything
        // else that asks is about to act and needs to know how it is now.
        if !std::mem::take(&mut world.look.fresh) {
            world.look()?;
            world.look.fresh = false;
        }
        if let Some(why) = &world.look.trouble {
            return Err(why.clone());
        }
        // What is missing could be the password field that has the keyboard.
        if world.look.raw.partial && !world.look.shown.items.iter().any(|i| i.focused) {
            return Err("unread_window: the app was too slow to tell what is in its window".into());
        }
        world.look.frame = Some((region, frame));
        Ok(elements::to_nodes(&world.look.shown, target, region, frame))
    }

    fn act(&mut self, _target: TargetBinding, element: &AxElement, action: &AxAction) -> Result<&'static str, String> {
        let mut world = self.0.borrow_mut();
        let (region, frame) = world.look.frame.ok_or("stale_target")?;
        let item = world.item(element, region, frame).cloned().ok_or("stale_target")?;
        world.act(item, action)
    }
}

impl Input for Keys {
    fn name(&self) -> &'static str {
        "miracle"
    }

    fn post(&mut self, events: &[PlannedEvent], mode: Mode, target: Option<TargetBinding>) -> Result<&'static str, String> {
        if mode != Mode::Drive {
            return input::ElementsOnly.post(events, mode, target);
        }
        self.world.borrow_mut().post(events, &mut self.held)
    }

    fn held(&self) -> Vec<String> {
        self.held.names()
    }

    fn release_all(&mut self) -> Result<Vec<String>, String> {
        let hands = &mut self.world.borrow_mut().hands;
        input::release_with(&mut self.held, Held::release_events, |e| hands.send(e))
    }

    fn let_go(&mut self) -> Result<Vec<String>, String> {
        let hands = &mut self.world.borrow_mut().hands;
        input::release_with(&mut self.held, Held::let_go_events, |e| hands.send(e))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn press(keys: &str) -> Vec<PlannedEvent> {
        let line = freefall_client_core::lines::parse(&format!("press {keys}")).unwrap();
        freefall_client_core::plan::plan_unmapped(&line).unwrap()
    }

    #[test]
    fn what_can_bring_up_another_window() {
        assert_eq!(brings(&press("ctrl+s")), Some(true));
        assert_eq!(brings(&press("ctrl+shift+n")), Some(true));
        for other in ["ctrl+l", "ctrl+w", "alt+f4", "return", "esc", "f2", "space", "shift+delete", "shift+del"] {
            assert_eq!(brings(&press(other)), Some(false), "{other}");
        }
        for text in ["ctrl+a", "ctrl+shift+z", "shift+left", "backspace", "delete", "del", "f", "tab", "ctrl+end"] {
            assert_eq!(brings(&press(text)), None, "{text}");
        }
        let words = |text: &str| [PlannedEvent::Unicode { text: text.into() }];
        assert_eq!(brings(&words("two SD cards")), None);
        assert_eq!(brings(&words("24*18\n")), Some(false));
    }

    #[test]
    fn which_window_comes_to_the_front() {
        let top = |app: &str, title: &str, minimized| Top {
            app: app.into(),
            title: title.into(),
            minimized,
            ..Default::default()
        };
        let mut all = vec![
            top("files", "Home", false),
            top("text", "Notes", false),
            top("files", "Downloads", false),
            top("files", "Trash", true),
        ];
        let files = |app: &str| app == "files";
        assert_eq!(pick(&all, files, Some("Home")), Some(0), "the one that was used last");
        assert_eq!(pick(&all, files, Some("Notes")), Some(2), "another app's name says nothing");
        all.push(top("files", "Downloads", false));
        assert_eq!(pick(&all, files, Some("Downloads")), Some(4), "the new one of two with the same name");
        all.push(top("files", "Downloads", true));
        assert_eq!(pick(&all, files, Some("Downloads")), Some(4), "the newest belongs to another project");
        assert_eq!(pick(&all[3..4], files, None), Some(0), "it is put away, but there is no other");
        assert_eq!(pick(&all, |app| app == "web", None), None);
    }

    #[test]
    fn a_page_in_a_window_that_is_put_away() {
        let top = |id, title: &str, minimized| Top { id, app: "web".into(), title: title.into(), activated: false, minimized };
        let web = |app: &str| app == "web";
        let before = [top(1, "Mail", true), top(2, "Forum", true)];
        assert_eq!(stirred(&before, web, &before), None);
        assert_eq!(stirred(&[top(1, "Nikon", true), top(2, "Forum", true)], web, &before), Some(0));
        assert_eq!(stirred(&[top(1, "Mail", true), top(2, "Forum", true), top(3, "Nikon", true)], web, &before), Some(2));
        assert_eq!(stirred(&[top(1, "Nikon", false), top(2, "Forum", true)], web, &before), None, "it can be seen");
        assert_eq!(stirred(&[top(1, "Nikon", true)], |app| app == "mail", &before), None);
    }

    #[test]
    fn when_the_desktop_can_choose() {
        let top = |app: &str, minimized| Top { app: app.into(), minimized, ..Default::default() };
        let web = |app: &str| app == "web";
        assert!(is_for_desktop(&[top("text", false)], web), "it isn't open");
        assert!(is_for_desktop(&[top("web", true), top("text", false), top("web", true)], web));
        assert!(!is_for_desktop(&[top("web", true), top("web", false)], web), "that one is quicker");
        let private = crate::miracle::desk::app_of("web", "Browse, private window");
        assert!(!is_for_desktop(&[top("web", true), top(&private, true)], web), "it could pick the private one");
        assert!(!is_for_desktop(&[top(&private, false)], web));
    }

    #[test]
    fn whose_windows_are_put_away() {
        let away = |app: &str| Top { app: app.into(), minimized: true, ..Default::default() };
        let web = |app: &str| app == "web";
        let all = [away("text"), away("web"), away("web")];
        assert_eq!(whose(&all, web, None), Whose::Ours, "a desktop without projects");
        assert_eq!(whose(&all, web, Some(2)), Whose::Ours);
        assert_eq!(whose(&all, web, Some(1)), Whose::Both);
        assert_eq!(whose(&all, web, Some(0)), Whose::Others);
        // The desktop counts a private window as one of the browser's.
        let all = [away("web"), away(&crate::miracle::desk::app_of("web", "Browse, private window"))];
        assert_eq!(whose(&all, web, Some(2)), Whose::Ours);
        assert_eq!(whose(&all, web, Some(1)), Whose::Unclear, "the one from here may be the private one");
    }

    #[test]
    fn which_window_comes_when_none_shows() {
        let new = Which::New(&[]);
        for which in [Which::Ours, new, Which::Any] {
            assert_eq!(way(which, Whose::Ours), Way::Take);
            assert_eq!(way(which, Whose::Both), Way::Desktop, "a window of another project can get a new title, too");
        }
        assert_eq!(way(Which::Ours, Whose::Others), Way::Leave, "the app opens one here");
        assert_eq!(way(new, Whose::Others), Way::Leave, "and that one isn't there yet");
        assert_eq!(way(Which::Any, Whose::Others), Way::Take, "some apps only ever have one");
        // The browser knows which of them is private, so it is started, as its icon in the bar would do it.
        assert_eq!(way(Which::Ours, Whose::Unclear), Way::Leave);
        assert_eq!(way(new, Whose::Unclear), Way::Take, "a private one never counts as the browser's");
        assert_eq!(way(Which::Any, Whose::Unclear), Way::Desktop);
    }

    #[test]
    fn whose_question_it_is() {
        let window = |name: &str, width, height| Node {
            name: name.into(),
            rect: Some([0, 0, width, height]),
            ..Default::default()
        };
        let app = |pid, windows| App {
            bus: format!(":1.{pid}"),
            pid,
            name: DESKTOP_PROCESS.into(),
            windows,
        };
        let (screen, files, desktop) = ([0.0, 0.0, 1204.0, 753.0], 9, 7);
        let win = Win {
            title: "Trash".into(),
            app: "miracleos-files".into(),
            width: 930.0,
            height: 685.0,
            ..Default::default()
        };
        let found = |apps: &[App], asks| {
            let all = panels(apps, std::slice::from_ref(&win), screen, asks);
            all.into_iter().map(|n| n.name.clone()).collect::<Vec<_>>()
        };
        let wallpaper = || window("wallpaper", 1204, 753);
        let mut apps = [
            app(desktop, vec![wallpaper(), window("bar", 1204, 48)]),
            app(files, vec![window("Trash", 930, 685), window("for good?", 1204, 753)]),
        ];
        assert_eq!(found(&apps, Some(files)), ["for good?"]);
        assert!(found(&apps, None).is_empty(), "another app is in front, or Settings");
        apps[1].windows.pop();
        assert!(found(&apps, Some(files)).is_empty(), "its own window is no question");
        apps[0].windows.push(window("save", 453, 705));
        assert_eq!(found(&apps, Some(files)), ["save", "wallpaper"], "any app can bring up the save panel");
    }

    #[test]
    fn apps_the_agent_leaves_alone() {
        let mail = crate::miracle::desk::app_of("org.mozilla.firefox", "Mail — Mozilla Firefox Private Browsing");
        for app in ["com.bitwarden.desktop", "org.gnome.World.Secrets", "org.gnome.Ptyxis", "org.gnome.Terminal", "foot", &mail] {
            assert!(is_private(app), "{app}");
        }
        for app in ["org.gnome.TextEditor", "org.mozilla.firefox", "com.footballmanager", "miracleos-settings", ""] {
            assert!(!is_private(app), "{app}");
        }
    }

    #[test]
    fn other_apps_and_password_fields_are_black_in_a_picture() {
        let all = [0.0, 0.0, 800.0, 600.0];
        let plan = CapturePlan {
            region: all,
            keep: Some(vec![all]),
            windows: Some(1),
            hide: Vec::new(),
            target_pid: None,
            hide_password_managers: false,
        };
        let (menu, password) = ([600.0, 0.0, 200.0, 100.0], [20.0, 40.0, 300.0, 30.0]);
        let look = Look {
            over: vec![[600.0, 0.0, 300.0, 600.0]],
            shown: Shown {
                popups: vec![menu],
                secrets: vec![password],
                ..Default::default()
            },
            ..Default::default()
        };
        let black = look.hidden(&plan);
        assert!(black.contains(&password));
        assert!(black.iter().any(|r| contains(*r, 700.0, 300.0)), "another app's window");
        assert!(!black.iter().any(|r| contains(*r, 700.0, 50.0)), "a menu of its own on top of that");
        assert!(!black.iter().any(|r| contains(*r, 400.0, 300.0)));
    }

    #[test]
    fn delete_is_not_backspace() {
        let sent = |keys: &str| press(keys).into_iter().map(as_on_the_keyboard).collect::<Vec<_>>();
        assert_eq!(sent("delete"), press("del"));
        assert_eq!(sent("shift+delete"), press("shift+del"));
        assert_eq!(sent("backspace"), press("backspace"));
    }

    #[test]
    fn the_part_of_an_app_that_knows_its_window() {
        // Our desktop is on the bus twice, and the first one has no windows.
        let window = Node {
            name: "Sound".into(),
            rect: Some([0, 0, 900, 600]),
            ..Default::default()
        };
        let app = |bus: &str, pid, windows| App {
            bus: bus.into(),
            pid,
            name: DESKTOP_PROCESS.into(),
            windows,
        };
        let apps = [app(":1.5", 7, vec![]), app(":1.8", 7, vec![window.clone()]), app(":1.9", 9, vec![window])];
        let win = Win {
            title: "Sound".into(),
            width: 900.0,
            height: 600.0,
            ..Default::default()
        };
        assert_eq!(teller(&apps, 7, &win).map(|(a, nth, _)| (a.bus.as_str(), nth)), Some((":1.8", 0)));
        assert_eq!(teller(&apps, 9, &win).map(|(a, ..)| a.bus.as_str()), Some(":1.9"));
        assert!(teller(&apps[..1], 7, &win).is_none());
    }
}
