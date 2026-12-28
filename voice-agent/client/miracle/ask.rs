//! The question before anything risky, with a Yes and a No.
//!
//! `ask.js` puts it up through GNOME's own system prompt: over everything, out
//! of the reach of every app, and out of ours too. The agent's own mouse and
//! keys can't answer it by accident, because nothing is sent while it is open.

use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use freefall_client_core::session::Asker;

/// Return says yes. One that was meant for the app a moment earlier must not.
const TOO_SOON: Duration = Duration::from_millis(400);

/// The questions so far, for everyone who has to know about them.
struct Times {
    /// Since when one is on the screen.
    open: Option<Instant>,
    /// When the last one left it.
    left: Option<Instant>,
    /// How long all the ones before were there.
    all: Duration,
}

static TIMES: Mutex<Times> = Mutex::new(Times { open: None, left: None, all: Duration::ZERO });

impl Times {
    fn comes(&mut self, now: Instant) {
        self.open = Some(now);
    }

    fn leaves(&mut self, now: Instant) {
        self.all = self.waited(now);
        self.open = None;
        self.left = Some(now);
    }

    fn waited(&self, now: Instant) -> Duration {
        self.all + self.open.map_or(Duration::ZERO, |since| now.saturating_duration_since(since))
    }
}

/// How long ago the last question left the screen. An app may not know yet
/// that it has the keyboard back.
pub fn over() -> Option<Duration> {
    TIMES.lock().ok()?.left.map(|t| t.elapsed())
}

/// How long the person has been asked for, all questions together.
pub fn waited() -> Duration {
    TIMES.lock().map(|t| t.waited(Instant::now())).unwrap_or_default()
}

fn comes() {
    if let Ok(mut t) = TIMES.lock() {
        t.comes(Instant::now());
    }
}

fn leaves() {
    if let Ok(mut t) = TIMES.lock() {
        t.leaves(Instant::now());
    }
}

pub struct Question {
    /// The program that asks. The question is added as its last two words:
    /// first what it is about, then everything else.
    program: Vec<String>,
    open: Option<(Child, Instant)>,
    text: String,
}

impl Question {
    pub fn new(script: PathBuf) -> Question {
        Question {
            program: vec!["gjs".into(), "-m".into(), script.to_string_lossy().into_owned()],
            open: None,
            text: String::new(),
        }
    }

    fn show(&mut self) -> Result<(), String> {
        let (title, more) = self.text.split_once('\n').unwrap_or((&self.text, ""));
        let child = Command::new(&self.program[0])
            .args(&self.program[1..])
            .args([title.trim(), more.trim()])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .spawn()
            .map_err(|e| format!("{}: {e}", self.program[0]))?;
        self.open = Some((child, Instant::now()));
        comes();
        Ok(())
    }
}

impl Asker for Question {
    fn ask(&mut self, question: &str) -> Result<(), String> {
        self.cancel();
        self.text = question.trim().to_string();
        self.show()
    }

    fn answer(&mut self) -> Option<bool> {
        let (child, since) = self.open.as_mut()?;
        let yes = match child.try_wait() {
            Ok(None) => return None,
            Ok(Some(end)) => end.success(),
            Err(_) => false,
        };
        let soon = since.elapsed() < TOO_SOON;
        self.open = None;
        leaves();
        if yes && soon && self.show().is_ok() {
            return None;
        }
        Some(yes && !soon)
    }

    fn cancel(&mut self) {
        if let Some((mut child, _)) = self.open.take() {
            let _ = child.kill();
            let _ = child.wait();
            leaves();
        }
    }
}

impl Drop for Question {
    fn drop(&mut self) {
        self.cancel();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn asked(script: &str) -> Question {
        let mut q = Question::new(PathBuf::new());
        q.program = vec!["sh".into(), "-c".into(), script.into(), "sh".into()];
        q
    }

    fn wait(q: &mut Question) -> bool {
        let until = Instant::now() + Duration::from_secs(10);
        while Instant::now() < until {
            if let Some(yes) = q.answer() {
                return yes;
            }
            std::thread::sleep(Duration::from_millis(5));
        }
        panic!("no answer");
    }

    #[test]
    fn only_a_clear_yes_is_a_yes() {
        let mut q = asked("sleep 0.5; [ \"$1\" = 'Delete it?' ] && [ \"$2\" = 'From Files' ]");
        q.ask("Delete it?\nFrom Files").unwrap();
        assert!(wait(&mut q));
        assert!(over().is_some());
        q.ask("Something else?").unwrap();
        assert!(!wait(&mut q));
        let mut gone = Question::new(PathBuf::new());
        gone.program = vec!["/no/such/program".into()];
        assert!(gone.ask("Anyone there?").is_err());
    }

    #[test]
    fn a_yes_at_once_is_asked_again() {
        // The first time it ends at once, the second time it takes its time.
        let mark = std::env::temp_dir().join(format!("miracle-ask-{}", std::process::id()));
        let _ = std::fs::remove_file(&mark);
        let mut q = asked(&format!("[ -e {0} ] && sleep 0.5; echo x >> {0}", mark.display()));
        q.ask("Send it?").unwrap();
        assert!(wait(&mut q));
        assert_eq!(std::fs::read_to_string(&mark).unwrap(), "x\nx\n");
        let _ = std::fs::remove_file(&mark);
    }

    #[test]
    fn the_time_of_all_questions_is_added_up() {
        let start = Instant::now();
        let at = |s| start + Duration::from_secs(s);
        let mut t = Times { open: None, left: None, all: Duration::ZERO };
        assert_eq!(t.waited(at(5)), Duration::ZERO);
        t.comes(at(5));
        assert_eq!(t.waited(at(9)), Duration::from_secs(4));
        t.leaves(at(10));
        assert_eq!((t.waited(at(60)), t.left), (Duration::from_secs(5), Some(at(10))));
        t.comes(at(70));
        assert_eq!(t.waited(at(72)), Duration::from_secs(7));
    }

    #[test]
    fn a_question_can_be_taken_away() {
        let mut q = asked("sleep 30");
        q.ask("Still there?").unwrap();
        assert_eq!(q.answer(), None);
        q.cancel();
        assert_eq!(q.answer(), None);
        assert!(q.open.is_none());
    }
}
