//! Which apps have windows in the project that is open, as our desktop knows it.
//!
//! The desktop puts away the windows of every other project. The engine knows
//! nothing of projects, so one that is put away there may be waiting here, or
//! may have no business here.

use std::io::Read;
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::time::Duration;

use serde::Deserialize;

const DESKTOP: &str = "miracleos-desktop";
/// It answers in a tenth of a second.
const ANSWERS: Duration = Duration::from_secs(2);

#[derive(Debug, Clone, PartialEq, Deserialize)]
struct OnScreen {
    /// Somebody is busy on this screen.
    here: bool,
    /// Its key, not its name.
    project: String,
}

/// An app that has a place in the bar now.
#[derive(Debug, Clone, PartialEq, Deserialize)]
struct InBar {
    /// The name of its desktop entry, in small letters.
    id: String,
    /// How many windows it has in this project, those that are put away too.
    windows: usize,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct Project {
    screens: Vec<OnScreen>,
    apps: Vec<InBar>,
}

/// The project that is open. Nothing where our desktop doesn't run.
pub fn open() -> Option<Project> {
    read(&ask(&["status"])?)
}

fn read(answer: &str) -> Option<Project> {
    serde_json::from_str(answer.lines().last()?).ok()
}

impl Project {
    /// How many windows of this app are in it.
    pub fn windows(&self, own: impl Fn(&str) -> bool) -> usize {
        self.apps.iter().filter(|a| own(&a.id)).map(|a| a.windows).sum()
    }

    /// Have the window of this app in front that is in this project. `app` is
    /// what the window says itself. Test versions before 8 can't do that.
    pub fn show(&self, app: &str) -> bool {
        self.screens.iter().find(|s| s.here).is_some_and(|s| did(ask(&["project", &s.project, app])))
    }
}

/// Have the desktop do what a click on an app's icon does: bring up a window of
/// this project, or else start the app, ask it for one more window, or fetch its
/// only one from another project. `id` is the name of its desktop entry. Test
/// versions before 10 don't know the word.
pub fn click(id: &str) -> bool {
    did(ask(&["open", id]))
}

/// The desktop only has something to say when it couldn't do it.
fn did(answer: Option<String>) -> bool {
    answer.is_some_and(|said| said.trim().is_empty())
}

/// What the desktop answers. Nothing if it doesn't, or doesn't know the words.
fn ask(words: &[&str]) -> Option<String> {
    let mut child = Command::new(DESKTOP)
        .args(words)
        .env_remove(freefall_client_core::owner::TOKEN_ENV)
        // With another alphabet Qt complains, right where the answer is.
        .env("LC_ALL", "C.UTF-8")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    let mut said = child.stdout.take()?;
    let (tell, hear) = mpsc::channel();
    std::thread::spawn(move || {
        let mut text = String::new();
        let _ = tell.send(said.read_to_string(&mut text).map(|_| text));
    });
    let answer = hear.recv_timeout(ANSWERS);
    if answer.is_err() {
        let _ = child.kill();
    }
    let fine = child.wait().is_ok_and(|how| how.success());
    answer.ok()?.ok().filter(|_| fine)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_desktops_answer() {
        // From the real version 9, with most of it left out.
        let said = r#"{"time":"2026-12-29 14:24","project":"Novel","projects":[{"key":"short-film","windows":4}],
            "screens":[{"name":"Meta-0","here":true,"project":"novel","apps":["miracleos-settings"]}],"hidden":3,
            "apps":[{"id":"org.gnome.texteditor","own":true,"windows":0,"front":false},
                    {"id":"miracleos-settings","own":false,"windows":1,"front":true}]}"#
            .replace('\n', "");
        let novel = read(&format!("a warning\n{said}\n")).unwrap();
        let count = |app: &str| novel.windows(|id| id.eq_ignore_ascii_case(app));
        assert_eq!((count("miracleos-settings"), count("org.gnome.TextEditor"), count("steam")), (1, 0, 0));
        assert_eq!(novel.screens[0].project, "novel");
        for other in ["", "Function not found.", r#"{"project":"Novel"}"#] {
            assert_eq!(read(other), None, "{other}");
        }
    }

    #[test]
    fn it_only_answers_when_it_could_not() {
        assert!(did(Some("\n".into())));
        for said in ["Function not found.\n", "There is no app \"no.such.App\".\n"] {
            assert!(!did(Some(said.into())), "{said}");
        }
        assert!(!did(None), "it doesn't run");
    }
}
