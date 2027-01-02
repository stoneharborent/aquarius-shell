//! One request from the words to the end: `miracle run`.
//!
//! The program behind the key starts this, writes one line of JSON with the
//! words, and reads what happens as lines of JSON. When its end of the line
//! closes, or on SIGUSR1, everything stops at once.

use std::cell::RefCell;
use std::io::{BufRead, Write};
use std::path::PathBuf;
use std::rc::Rc;
use std::sync::mpsc;
use std::time::{Duration, Instant};

use freefall_client_core::owner;
use freefall_client_core::privacy::CaptureScope;
use freefall_client_core::protocol::{BrainEvent, DEFAULT_BRAIN_URL, Mode, Point};
use freefall_client_core::session::{Client, ClientConfig};
use freefall_client_core::transport::{Transport, WsTransport, mem_pair};
use serde::Deserialize;
use serde_json::{Value, json};

use super::apps::Apps;
use super::ask::{self, Question};
use super::desk::LOCKED;
use super::script::Script;
use super::stop;
use super::world::{Moved, Shared, World, backends};

/// Pictures after something was done: when most things have stopped moving,
/// and once more for what takes longer.
const AFTER: [Duration; 2] = [Duration::from_millis(300), Duration::from_millis(750)];
/// And without anything done: a page may still be loading.
const STEADY: Duration = Duration::from_secs(1);
/// And this long after an answer that says that the last one is too old. An
/// order that comes sooner goes first.
const SOON: Duration = Duration::from_millis(30);
/// Errors after which no task will ever start.
const REFUSED: [&str; 4] = ["missing_key", "dry_run_only", "bad_config", "bad_request"];

pub struct Setup {
    pub brain: String,
    pub apps: PathBuf,
    pub ask: PathBuf,
    /// The brain has a limit of its own. This one is for a brain that hangs.
    /// The time a question is open doesn't count.
    pub most: Duration,
    /// Only for `try`: a folder for every picture.
    pub keep: Option<PathBuf>,
    /// Only for `try`: what to do.
    pub orders: Vec<String>,
}

pub fn setup(args: &[String]) -> Result<Setup, String> {
    let mut s = Setup {
        brain: DEFAULT_BRAIN_URL.into(),
        apps: PathBuf::new(),
        ask: PathBuf::new(),
        most: Duration::from_secs(150),
        keep: None,
        orders: Vec::new(),
    };
    let mut args = args.iter();
    while let Some(name) = args.next() {
        if !name.starts_with("--") {
            s.orders.push(name.clone());
            continue;
        }
        let value = args.next().ok_or(format!("{name} needs a value"))?;
        match name.as_str() {
            "--brain" => s.brain = value.clone(),
            "--apps" => s.apps = value.into(),
            "--ask" => s.ask = value.into(),
            "--keep" => s.keep = Some(value.into()),
            "--seconds" => s.most = Duration::from_secs(value.parse().map_err(|_| "--seconds needs a number")?),
            _ => return Err(format!("{name}: unknown")),
        }
    }
    Ok(s)
}

#[derive(Deserialize)]
struct Request {
    text: String,
}

fn tell(line: Value) {
    let mut out = std::io::stdout().lock();
    // Nobody listens any more: the end of our input says so too.
    let _ = writeln!(out, "{line}").and_then(|()| out.flush());
}

/// The words, and a watch on the line they come from.
fn listen() -> mpsc::Receiver<Result<Request, String>> {
    let (tx, rx) = mpsc::channel();
    std::thread::spawn(move || {
        let mut lines = std::io::stdin().lock().lines();
        if let Some(Ok(line)) = lines.next() {
            let _ = tx.send(serde_json::from_str(&line).map_err(|e| format!("bad request: {e}")));
            while let Some(Ok(_)) = lines.next() {}
        }
        stop::ask();
    });
    rx
}

/// How a request ended.
#[derive(Debug, PartialEq)]
enum End {
    Done,
    Stopped(String),
    Failed(String),
}

pub fn main(args: &[String]) -> i32 {
    let end = match run(args) {
        Ok(end) => end,
        Err(why) if why == LOCKED => End::Stopped(why),
        Err(why) => End::Failed(why),
    };
    let (state, why) = match end {
        End::Done => ("done", String::new()),
        End::Stopped(why) => ("stopped", why),
        End::Failed(why) => ("failed", why),
    };
    tell(json!({ "event": "end", "state": state, "why": why }));
    i32::from(state == "failed")
}

fn run(args: &[String]) -> Result<End, String> {
    let setup = setup(args)?;
    stop::listen()?;
    let words = listen();
    let apps = Rc::new(Apps::load(&setup.apps)?);
    let world: Shared = Rc::new(RefCell::new(World::connect(apps.names())?));
    tell(json!({ "event": "ready" }));
    let request = loop {
        match words.recv_timeout(Duration::from_millis(50)) {
            Ok(r) => break r?,
            Err(mpsc::RecvTimeoutError::Timeout) if !stop::asked() => {}
            Err(_) => return Ok(End::Stopped(String::new())),
        }
    };
    // Not before: the brain closes a line on which nothing comes.
    let transport = WsTransport::connect(&setup.brain, Duration::from_secs(5))?;
    work(&setup, &apps, &world, transport, &request.text)
}

/// `miracle try ORDER...`: the same, but a list decides and no brain does.
pub fn script(args: &[String]) -> i32 {
    let go = || -> Result<usize, String> {
        let setup = setup(args)?;
        stop::listen()?;
        let apps = Rc::new(Apps::load(&setup.apps)?);
        let world: Shared = Rc::new(RefCell::new(World::connect(apps.names())?));
        let (here, there) = mem_pair();
        let list = Script::new(there, setup.keep.clone(), Box::new(|line| println!("{line}")));
        let orders = setup.orders.clone();
        let list = std::thread::spawn(move || list.run(&orders));
        let end = work(&setup, &apps, &world, here, "a list of orders")?;
        println!("{end:?}");
        list.join().map_err(|_| "the list broke off".into())
    };
    match go() {
        Ok(0) => 0,
        Ok(n) => {
            println!("{n} went wrong");
            1
        }
        Err(why) => {
            println!("FAIL  {why}");
            1
        }
    }
}

fn work<T: Transport>(setup: &Setup, apps: &Rc<Apps>, world: &Shared, transport: T, words: &str) -> Result<End, String> {
    let target = world.borrow_mut().aim_front()?;
    // It leaves some apps alone, so it doesn't say either that it works in one.
    if !target.is_unseen() {
        tell(json!({ "event": "app", "name": target.name }));
    }
    let mut config = ClientConfig::new("miracle-linux/0.1");
    config.mode = Mode::Drive;
    config.drive_consent = true;
    config.owner_token = owner::from_env(&setup.brain);
    config.scope = CaptureScope::Private {
        display: target.display,
        binding: target.binding,
        name: target.name.clone(),
    };
    let mut c = Client::new(config, transport, backends(world));
    c.set_user_monitor(stop::monitor());
    c.set_target_in_front(&target.app);
    c.set_asker(Box::new(Question::new(setup.ask.clone())));
    let (w, a) = (world.clone(), apps.clone());
    c.set_opener(Box::new(move |name| {
        let opened = w.borrow_mut().open(name, &a)?;
        tell(json!({ "event": "app", "name": opened.name }));
        Ok(opened)
    }));
    let w = world.clone();
    c.set_teller(Box::new(move |frame| w.borrow_mut().now(frame)));
    c.start(Duration::from_secs(5))?;
    // Which app this is about, before anything has the keyboard in it.
    c.send_state(Vec::new(), Point { x: 0.0, y: 0.0 }, None)?;
    let mut told = Told::default();
    if let Err(why) = c.capture_once() {
        c.log.push(why);
    }
    c.send_text(words)?;
    let end = attend(&mut c, world, setup.most, &mut told);
    c.release_input();
    told.news(&mut c);
    end
}

/// Answer the brain until its task ends.
fn attend<T: Transport>(c: &mut Client<T>, world: &Shared, most: Duration, told: &mut Told) -> Result<End, String> {
    let start = Instant::now();
    let mut steady = start + STEADY;
    let mut soon: Vec<Instant> = Vec::new();
    let mut acted = None;
    let mut trouble = None;
    loop {
        if start.elapsed() > most + ask::waited() {
            return Ok(End::Failed("this took too long".into()));
        }
        c.poll_user()?;
        if c.stopped() {
            return Ok(End::Stopped(String::new()));
        }
        let next = soon.first().copied().unwrap_or(steady).min(steady);
        let wait = next.saturating_duration_since(Instant::now()).min(Duration::from_millis(50));
        let event = c.pump(wait)?;
        told.news(c);
        if c.stopped() {
            return Ok(End::Stopped(String::new()));
        }
        match event {
            Some(BrainEvent::Error(e)) if REFUSED.contains(&e.code.as_str()) => return Ok(End::Failed(e.message)),
            // The reason comes first, then the end of the task.
            Some(BrainEvent::Error(e)) => trouble = Some(e.message),
            Some(BrainEvent::TaskUpdated(t)) if t.state == "done" => return Ok(End::Done),
            Some(BrainEvent::TaskUpdated(t)) if t.state == "stopped" => {
                return Ok(End::Failed(trouble.unwrap_or_else(|| "it gave up".into())));
            }
            _ => {}
        }
        let last = world.borrow().last_act();
        if last != acted {
            acted = last;
            soon = last.map(|t| AFTER.map(|d| t + d).to_vec()).unwrap_or_default();
            // The brain takes the first picture that is newer than the act. One
            // from right after it would still show the time before.
            steady = steady.max(soon.first().copied().unwrap_or(steady));
        }
        if world.borrow_mut().is_behind() {
            let next = Instant::now() + SOON;
            steady = steady.min(last.map_or(next, |t| next.max(t + AFTER[0])));
        }
        if Instant::now() < next {
            continue;
        }
        let moved = world.borrow_mut().follow()?;
        match moved {
            Moved::No => {}
            Moved::Away(name) => {
                return Ok(End::Stopped(format!("You went to {name}, so I stopped.")));
            }
            Moved::To(t) => {
                if !t.is_unseen() {
                    tell(json!({ "event": "app", "name": t.name }));
                }
                c.retarget(t.display, t.binding, &t.name, &t.app)?;
            }
        }
        let taking = Instant::now();
        if let Err(why) = c.capture_once() {
            c.log.push(why);
        }
        let now = Instant::now();
        told.pictures.push([now - taking, world.borrow().looked()].map(|t| t.as_millis() as u64));
        soon.retain(|t| *t > now);
        steady = now + STEADY;
    }
}

/// What was passed on already. Typed words are never in it.
#[derive(Default)]
struct Told {
    said: usize,
    results: usize,
    /// How long each took, and how much of that was looking.
    pictures: Vec<[u64; 2]>,
}

impl Told {
    fn news<T: Transport>(&mut self, c: &mut Client<T>) {
        for text in c.said.iter().skip(self.said) {
            tell(json!({ "event": "say", "text": text }));
        }
        self.said = c.said.len();
        for r in c.results.iter().skip(self.results) {
            tell(json!({ "event": "did", "ok": r.ok, "error": r.error }));
        }
        self.results = c.results.len();
        for line in c.log.drain(..) {
            tell(json!({ "event": "log", "line": line }));
        }
        for [ms, look] in self.pictures.drain(..) {
            tell(json!({ "event": "picture", "ms": ms, "look": look }));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_way_it_is_started() {
        let words = |s: &str| s.split(' ').map(str::to_string).collect::<Vec<_>>();
        let s = setup(&words("--apps /a.json --ask /ask.js --seconds 9")).unwrap();
        assert_eq!((s.apps, s.ask, s.most), ("/a.json".into(), "/ask.js".into(), Duration::from_secs(9)));
        assert_eq!(s.brain, DEFAULT_BRAIN_URL);
        let s = setup(&["see".into(), "--keep".into(), "/tmp".into(), "press [Save]".into()]).unwrap();
        assert_eq!((s.orders.len(), s.keep), (2, Some("/tmp".into())));
        assert!(setup(&words("--apps")).is_err());
        assert!(setup(&words("--what ever")).is_err());
    }
}
