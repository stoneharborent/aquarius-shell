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

/// When the last question left the screen.
static LEFT: Mutex<Option<Instant>> = Mutex::new(None);

/// How long ago that was. An app may not know yet that it has the keyboard back.
pub fn over() -> Option<Duration> {
    LEFT.lock().ok()?.map(|t| t.elapsed())
}

fn leaves() {
    if let Ok(mut left) = LEFT.lock() {
        *left = Some(Instant::now());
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
    fn a_question_can_be_taken_away() {
        let mut q = asked("sleep 30");
        q.ask("Still there?").unwrap();
        assert_eq!(q.answer(), None);
        q.cancel();
        assert_eq!(q.answer(), None);
        assert!(q.open.is_none());
    }
}
