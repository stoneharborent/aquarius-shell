//! `miracle try ORDER...`: the hands without the brain.
//!
//! Everything runs as it does for a real request, only that a list decides
//! what happens and no model does. It shows on a new system in half a minute
//! whether apps open, clicks land and words arrive.
//!
//! An order is a line as the brain writes it, with names instead of numbers:
//!
//! ```text
//! open "Text Editor"
//! type [New Document] Hello       into the field with this name
//! press [Save]                    the button with this name
//! click [Downloads]               a real click in the middle of it
//! press ctrl+s                    keys
//! ask Delete it?                  the question with Yes and No
//! now                             what a key would meet
//! has Downloads                   something says this now
//! lacks Downloads                 nothing does
//! fails off_target_window: click 5 5
//! ```

use std::path::PathBuf;
use std::time::{Duration, Instant};

use freefall_client_core::media;
use freefall_client_core::protocol::{AxElement, ev};
use freefall_client_core::transport::{Incoming, Transport};
use serde_json::{Value, json};

/// How long to wait for the end of an order. An app may take its time to start.
const PATIENCE: Duration = Duration::from_secs(20);
/// How long to look for something that should show up.
const SEARCH: Duration = Duration::from_secs(6);

pub struct Script<T: Transport> {
    line: T,
    /// Where every picture is kept, for a person to look at.
    keep: Option<PathBuf>,
    table: String,
    things: Vec<AxElement>,
    seq: u32,
    /// When the last picture was taken whose list is here, on the session's
    /// clock, and the one whose list may still come.
    seen_at: f64,
    coming: f64,
    front: String,
    sent: usize,
    note: Box<dyn FnMut(String) + Send>,
}

fn says(e: &AxElement) -> String {
    let words = [&e.title, &e.label, &e.value, &e.dialog];
    words.iter().filter_map(|w| w.as_deref()).collect::<Vec<_>>().join(" \u{b7} ")
}

/// The thing with this name: the whole name first, then a part of it.
fn named<'a>(things: &'a [AxElement], name: &str) -> Option<&'a AxElement> {
    let (role, name) = match name.split_once(':') {
        Some((role, rest)) if things.iter().any(|t| t.role == role) => (Some(role), rest.trim()),
        _ => (None, name),
    };
    let things = || things.iter().filter(|t| role.is_none_or(|r| t.role == r));
    let is = |t: &&AxElement| [&t.title, &t.label].iter().any(|w| w.as_deref() == Some(name));
    let part = |t: &&AxElement| says(t).to_lowercase().contains(&name.to_lowercase());
    things().find(is).or_else(|| things().find(part))
}

/// `press [Save]` as the session reads it. `None`: nothing has that name.
fn written(order: &str, things: &[AxElement]) -> Option<String> {
    let Some((verb, rest)) = order.split_once(" [") else { return Some(order.into()) };
    if verb.contains(' ') {
        return Some(order.into());
    }
    let (name, after) = rest.split_once(']')?;
    let thing = named(things, name)?;
    let after = after.trim();
    Some(match verb {
        "type" => format!("type #{} {}", thing.n?, Value::from(after)),
        "press" | "focus" => format!("{verb} #{}", thing.n?),
        _ => format!("{verb} {} {} {after}", thing.x + thing.w / 2, thing.y + thing.h / 2).trim_end().into(),
    })
}

impl<T: Transport> Script<T> {
    pub fn new(line: T, keep: Option<PathBuf>, note: Box<dyn FnMut(String) + Send>) -> Script<T> {
        Script {
            line,
            keep,
            table: String::new(),
            things: Vec::new(),
            seq: 0,
            seen_at: 0.0,
            coming: 0.0,
            front: String::new(),
            sent: 0,
            note,
        }
    }

    fn say(&mut self, kind: &str, data: Value) -> Result<(), String> {
        let line = json!({ "type": kind, "id": "evt_script", "session": "s_1", "ts": 1.0, "data": data });
        self.line.send_text(line.to_string())
    }

    /// The next message, after noting what it says about the screen.
    fn next(&mut self, wait: Duration) -> Result<Option<(String, Value)>, String> {
        let text = match self.line.recv(wait)? {
            None => return Ok(None),
            Some(Incoming::Closed) => return Err("the session is over".into()),
            Some(Incoming::Text(t)) => t,
            Some(Incoming::Binary(b)) => {
                if let Some(folder) = &self.keep
                    && let Ok((_, _, seq, jpeg)) = media::decode(&b)
                {
                    let _ = std::fs::write(folder.join(format!("{seq:03}.jpg")), jpeg);
                }
                return Ok(Some((String::new(), Value::Null)));
            }
        };
        let v: Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
        let (kind, data) = (v["type"].as_str().unwrap_or_default().to_string(), v["data"].clone());
        match kind.as_str() {
            ev::FRAME_META => {
                self.seq = data["seq"].as_u64().unwrap_or_default() as u32;
                self.seen_at = self.coming;
                self.coming = data["captured"].as_f64().unwrap_or_default();
            }
            ev::AX_ELEMENTS => {
                self.seen_at = self.coming;
                self.table = data["table"].as_str().unwrap_or_default().into();
                if data["elements"].is_array() {
                    self.things = serde_json::from_value(data["elements"].clone()).map_err(|e| e.to_string())?;
                }
            }
            ev::CLIENT_STATE => {
                let front = data["frontmost_app"].as_str().unwrap_or_default().to_string();
                if front != self.front {
                    // The numbers of the app before mean nothing here.
                    self.things.clear();
                    self.front = front;
                }
            }
            _ => {}
        }
        Ok(Some((kind, data)))
    }

    fn wait_for(&mut self, kind: &str, wait: Duration) -> Result<Value, String> {
        let until = Instant::now() + wait;
        while let Some(left) = until.checked_duration_since(Instant::now()) {
            if let Some((k, data)) = self.next(left)?
                && k == kind
            {
                return Ok(data);
            }
        }
        Err(format!("no {kind} came"))
    }

    /// Read what comes until this is so.
    fn until(&mut self, wait: Duration, mut so: impl FnMut(&Self) -> bool) -> Result<bool, String> {
        let until = Instant::now() + wait;
        loop {
            if so(self) {
                return Ok(true);
            }
            let Some(left) = until.checked_duration_since(Instant::now()) else { return Ok(false) };
            self.next(left)?;
        }
    }

    fn order(&mut self, order: &str) -> Result<String, String> {
        if let Some(name) = order.strip_prefix("has ") {
            let there = self.until(SEARCH, |s| named(&s.things, name).is_some())?;
            let what = named(&self.things, name).map(|t| format!("{} {:?}", t.role, says(t)));
            return if there { Ok(what.unwrap_or_default()) } else { Err(format!("nothing says {name:?}")) };
        }
        if let Some(name) = order.strip_prefix("lacks ") {
            let gone = self.until(SEARCH, |s| named(&s.things, name).is_none())?;
            return if gone { Ok(String::new()) } else { Err(format!("{name:?} is still there")) };
        }
        if let Some(app) = order.strip_prefix("in ") {
            let there = self.until(SEARCH, |s| s.front == app)?;
            return if there { Ok(String::new()) } else { Err(format!("{:?} is in front", self.front)) };
        }
        if order == "see" {
            let all = self.things.iter().map(|t| format!("\n    #{} {} {:?}", t.n.unwrap_or(0), t.role, says(t)));
            return Ok(format!("{}: {}", self.front, all.collect::<String>()));
        }
        self.sent += 1;
        let id = format!("c_{}", self.sent);
        if order == "now" {
            self.say(ev::AX_QUERY, json!({ "query_id": id, "now": true }))?;
            return Ok(self.wait_for(ev::AX_RESULT, SEARCH)?["now"].to_string());
        }
        if let Some(question) = order.strip_prefix("ask ") {
            self.say(ev::CONFIRM_REQUEST, json!({ "confirm_id": id, "summary": question, "countdown_s": 60 }))?;
            let answer = self.wait_for(ev::CONFIRM_REPLY, Duration::from_secs(58))?;
            return if answer["approved"] == true { Ok("yes".into()) } else { Err("no".into()) };
        }
        if written(order, &self.things).is_none() {
            self.until(SEARCH, |s| written(order, &s.things).is_some())?;
        }
        let line = written(order, &self.things).ok_or(format!("nothing is called that: {order}"))?;
        let mut cmd = json!({ "cmd_id": id, "line": line, "mode": "drive", "frame_seq": self.seq });
        if let Some(n) = line.split(' ').find_map(|w| w.strip_prefix('#')?.parse::<u32>().ok()) {
            cmd["element"] = json!({ "table": self.table, "n": n });
        }
        self.say(ev::COMMANDS, json!({ "cmds": [cmd] }))?;
        let result = self.wait_for(ev::COMMAND_RESULTS, PATIENCE)?["results"][0].clone();
        let at = result["at"].as_f64().unwrap_or_default();
        if result["ok"] != true {
            return Err(result["error"].as_str().unwrap_or("no reason").into());
        }
        // What it did shows in the picture after the next one at the latest.
        self.until(Duration::from_secs(4), |s| s.seen_at > at + 0.25)?;
        Ok(result["observed"].to_string())
    }

    /// Go through the list. The number of orders that didn't go as they should.
    pub fn run(mut self, orders: &[String]) -> usize {
        let mut wrong = 0;
        let start = |s: &mut Self| {
            s.say(ev::SESSION_CREATED, json!({ "session": "s_1", "brain": "script" }))?;
            s.wait_for(ev::INPUT_TEXT_APPEND, PATIENCE)
        };
        if let Err(why) = start(&mut self) {
            (self.note)(format!("FAIL  the session didn't start: {why}"));
            return 1;
        }
        for order in orders {
            let began = Instant::now();
            let (code, plain) = match order.strip_prefix("fails ").and_then(|o| o.split_once(": ")) {
                Some((code, rest)) => (Some(code), rest),
                None => (None, order.as_str()),
            };
            let end = self.order(plain);
            let ms = began.elapsed().as_millis();
            let (good, words) = match (code, end) {
                (None, Ok(words)) => (true, words),
                (None, Err(why)) => (false, why),
                (Some(code), Err(why)) => (why.starts_with(code), why),
                (Some(_), Ok(words)) => (false, format!("it worked: {words}")),
            };
            wrong += usize::from(!good);
            (self.note)(format!("{}  {order}  ({ms} ms)  {words}", if good { "ok  " } else { "FAIL" }));
        }
        let _ = self.say(ev::TASK_UPDATED, json!({ "task_id": 1, "state": "done", "title": "" }));
        // The session closes its end when it is done.
        while self.next(Duration::from_secs(3)).is_ok_and(|m| m.is_some()) {}
        wrong
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_become_numbers_and_places() {
        let thing = |n, role: &str, title: &str, at: [i64; 4]| AxElement {
            n: Some(n),
            role: role.into(),
            title: Some(title.into()),
            x: at[0],
            y: at[1],
            w: at[2],
            h: at[3],
            ..Default::default()
        };
        let things = [
            thing(1, "button", "Save as", [0, 0, 10, 10]),
            thing(2, "button", "Save", [20, 40, 30, 10]),
            thing(3, "field", "Name", [0, 60, 100, 20]),
            thing(4, "row", "Name", [0, 90, 100, 20]),
        ];
        let is = |order: &str| written(order, &things);
        assert_eq!(is("press [Save]").as_deref(), Some("press #2"));
        assert_eq!(is("click [Save]").as_deref(), Some("click 35 45"));
        assert_eq!(is("click [Save] right").as_deref(), Some("click 35 45 right"));
        assert_eq!(is("type [Name] shoot \"list\"").as_deref(), Some(r#"type #3 "shoot \"list\"""#));
        assert_eq!(is("press [row: Name]").as_deref(), Some("press #4"));
        assert_eq!(is("press ctrl+s").as_deref(), Some("press ctrl+s"));
        assert_eq!(is("type \"a [Save] b\"").as_deref(), Some("type \"a [Save] b\""));
        assert_eq!(is("press [Delete]"), None);
    }
}
