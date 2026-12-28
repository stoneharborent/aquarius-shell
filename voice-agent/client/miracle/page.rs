//! `miracle page`: the web page that somebody has to see comes to the front.
//!
//! A command in Terminal can open a page, but with a browser that is open
//! already it stays behind Terminal: only what the person clicks on comes to
//! the front. The setup opens the pages where they sign in, and there this runs
//! beside it until its stdin ends. Then the window from before comes back.

use std::io::Read;
use std::path::Path;
use std::sync::mpsc::{self, RecvTimeoutError};
use std::time::{Duration, Instant};

use super::apps::Apps;
use super::toplevels::{Top, Toplevels};

const LOOK: Duration = Duration::from_millis(150);
/// A page can look just like the one that was there. After this long the
/// browser comes to the front without a visible change.
const LATE: Duration = Duration::from_secs(6);

struct Page {
    /// What the browser's windows say they belong to.
    browser: Vec<String>,
    before: Vec<Top>,
    /// Only once: after that the person goes where they like.
    shown: bool,
}

impl Page {
    fn is_browser(&self, top: &Top) -> bool {
        self.browser.iter().any(|c| c.eq_ignore_ascii_case(&top.app))
    }

    /// The window that has to come to the front now.
    fn next(&mut self, now: &[Top], after: Duration) -> Option<usize> {
        if self.shown {
            return None;
        }
        let same = |t: &Top| self.before.iter().any(|b| b.id == t.id && b.title == t.title);
        let changed = now.iter().rposition(|t| self.is_browser(t) && !same(t));
        let any = || now.iter().rposition(|t| self.is_browser(t) && after > LATE);
        let page = changed.or_else(any)?;
        self.shown = true;
        (!now[page].activated).then_some(page)
    }

    /// The window from before, unless the person has gone elsewhere meanwhile.
    fn back(&self, now: &[Top]) -> Option<usize> {
        let from = self.before.iter().find(|t| t.activated)?;
        now.iter().find(|t| t.activated).filter(|t| self.is_browser(t))?;
        now.iter().position(|t| t.id == from.id)
    }
}

pub fn run(apps: &Path) -> Result<(), String> {
    let browser = Apps::load(apps)?.links.classes;
    let mut tops = Toplevels::connect()?;
    let mut page = Page {
        browser,
        before: tops.list()?,
        shown: false,
    };
    let (tell, over) = mpsc::channel::<()>();
    std::thread::spawn(move || {
        let _ = std::io::stdin().read_to_end(&mut Vec::new());
        drop(tell);
    });
    let start = Instant::now();
    while over.recv_timeout(LOOK) == Err(RecvTimeoutError::Timeout) {
        if let Some(n) = page.next(&tops.list()?, start.elapsed()) {
            tops.activate(n)?;
        }
    }
    match page.back(&tops.list()?) {
        Some(n) => tops.activate(n),
        None => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn top(id: u32, app: &str, title: &str) -> Top {
        Top {
            id,
            app: app.into(),
            title: title.into(),
            ..Default::default()
        }
    }

    fn page(before: &[Top]) -> Page {
        Page {
            browser: vec!["org.mozilla.firefox".into()],
            before: before.to_vec(),
            shown: false,
        }
    }

    const SOON: Duration = Duration::from_secs(1);

    #[test]
    fn a_new_page_comes_to_the_front_once() {
        let terminal = Top {
            activated: true,
            ..top(1, "org.gnome.Ptyxis", "miracle brain")
        };
        let before = [terminal.clone(), top(2, "org.mozilla.firefox", "News"), top(3, "org.mozilla.firefox", "Mail")];
        let mut p = page(&before);
        assert_eq!(p.next(&before, SOON), None);
        // What Terminal does changes its own title.
        let mut now = before.clone();
        now[0].title = "claude auth login".into();
        assert_eq!(p.next(&now, SOON), None);
        now[1].title = "Sign in".into();
        assert_eq!(p.next(&now, SOON), Some(1));
        now[1].title = "Allow it?".into();
        assert_eq!(p.next(&now, SOON), None, "they may have gone back to Terminal");
        // One that looks the same.
        let mut p = page(&before);
        assert_eq!(p.next(&before, LATE + SOON), Some(2));
        // No browser yet, and then it starts.
        let mut p = page(&before[..1]);
        assert_eq!(p.next(&before[..1], LATE + SOON), None);
        assert_eq!(p.next(&before[..2], LATE + SOON), Some(1));
        // It comes to the front by itself.
        let mut p = page(&before[..1]);
        let there = Top {
            activated: true,
            ..before[1].clone()
        };
        assert_eq!(p.next(&[before[0].clone(), there], SOON), None);
        assert!(p.shown);
    }

    #[test]
    fn and_then_the_window_from_before() {
        let front = |t: Top, activated| Top { activated, ..t };
        let terminal = top(1, "org.gnome.Ptyxis", "miracle brain");
        let web = top(2, "org.mozilla.firefox", "Sign in");
        let notes = top(3, "org.gnome.TextEditor", "Notes");
        let p = page(&[web.clone(), front(terminal.clone(), true)]);
        let now = [front(web.clone(), true), notes.clone(), terminal.clone()];
        assert_eq!(p.back(&now), Some(2));
        let elsewhere = [web.clone(), front(notes, true), terminal.clone()];
        assert_eq!(p.back(&elsewhere), None);
        assert_eq!(p.back(&[web.clone(), front(terminal, true)]), None, "it is there already");
        assert_eq!(p.back(&[front(web, true)]), None, "it is closed");
    }
}
