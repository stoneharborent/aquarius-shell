//! The client for MiracleOS: our own eyes and hands for the agent.

pub mod access;
pub mod apps;
pub mod ask;
pub mod desk;
pub mod elements;
pub mod hands;
pub mod page;
pub mod run;
pub mod script;
pub mod stop;
pub mod toplevels;
pub mod world;

use std::time::{Duration, Instant};

use serde_json::json;

/// `miracle look [APP]`: what the eyes see now, as JSON on stdout. For checks
/// on a new system, and to write real windows down for the tests.
fn look(app: Option<&str>) -> Result<serde_json::Value, String> {
    let session = zbus::blocking::Connection::session().map_err(|e| e.to_string())?;
    let runtime = std::env::var("XDG_RUNTIME_DIR").map_err(|e| e.to_string())?;
    let desk = desk::Desk::connect(session.clone(), std::path::Path::new(&runtime))?;
    let windows = desk.windows()?;
    let tops = toplevels::Toplevels::connect().and_then(|mut t| t.list());
    let mut access = access::Access::connect(&session)?;
    let start = Instant::now();
    let apps = access.apps()?;
    let found_apps = start.elapsed();
    let app = app.map(str::to_string).or(windows.first().map(|w| w.app.clone())).unwrap_or_default();
    let mine: Vec<desk::Win> = windows.iter().filter(|w| w.app == app).cloned().collect();
    let title = mine.first().map(|w| w.title.clone()).unwrap_or_default();
    let of = apps
        .iter()
        .find(|a| a.windows.iter().any(|w| w.name == title && w.is(access::state::ACTIVE)))
        .or_else(|| apps.iter().find(|a| a.windows.iter().any(|w| w.name == title)));
    let mut raw = access::Raw::default();
    let mut shown = elements::Shown::default();
    let start = Instant::now();
    if let Some(of) = of {
        let pairs = elements::pair(&of.windows, &mine);
        let objs: Vec<access::Obj> = pairs.iter().map(|(i, _)| of.windows[*i].obj.clone()).collect();
        raw = access.read(&objs, Duration::from_millis(3000));
        let places: Vec<(usize, elements::Place)> =
            raw.roots.iter().copied().zip(pairs.iter().map(|(_, p)| *p)).collect();
        shown = elements::shown(&raw, &places, true);
    }
    let read = start.elapsed();
    Ok(json!({
        "app": app,
        "screens": desk.screens()?.iter().map(|s| json!([s.connector, s.rect, s.scale])).collect::<Vec<_>>(),
        "windows": windows.iter().map(|w| json!([w.id, w.app, w.title, w.rect()])).collect::<Vec<_>>(),
        "tops": match tops {
            Ok(all) => json!(all.iter().map(|t| json!([t.app, t.title, t.activated, t.minimized])).collect::<Vec<_>>()),
            Err(why) => json!(why),
        },
        "apps": apps.iter().map(|a| json!([a.bus, a.pid, a.name, a.windows.iter().map(|w| json!([w.name, w.role, w.rect])).collect::<Vec<_>>()])).collect::<Vec<_>>(),
        "ms": { "apps": found_apps.as_millis() as u64, "read": read.as_millis() as u64 },
        "nodes": raw.nodes.len(),
        "partial": raw.partial,
        "popups": shown.popups,
        "dialogs": shown.dialogs,
        "items": shown.items.iter().map(elements::Item::line).collect::<Vec<_>>(),
        "raw": raw,
    }))
}

/// `miracle tree NAME`: everything the apps with this name on the bus tell.
fn tree(name: &str) -> Result<serde_json::Value, String> {
    let session = zbus::blocking::Connection::session().map_err(|e| e.to_string())?;
    let mut access = access::Access::connect(&session)?;
    let mut out = Vec::new();
    for app in access.apps()?.into_iter().filter(|a| a.name.to_lowercase().contains(&name.to_lowercase())) {
        for w in &app.windows {
            let start = Instant::now();
            let raw = access.read(std::slice::from_ref(&w.obj), Duration::from_millis(5000));
            out.push(json!({
                "app": app.name, "pid": app.pid, "window": w.name, "role": w.role, "rect": w.rect,
                "ms": start.elapsed().as_millis() as u64, "nodes": raw.nodes.len(), "partial": raw.partial, "raw": raw,
            }));
        }
    }
    Ok(json!(out))
}

/// Throwaway: who has the keyboard, each time that changes.
fn watch(seconds: u64) -> Result<(), String> {
    use std::io::Write;
    let session = zbus::blocking::Connection::session().map_err(|e| e.to_string())?;
    let mut tops = toplevels::Toplevels::connect()?;
    let mut access = access::Access::connect(&session)?;
    let start = Instant::now();
    let mut last = String::new();
    let mut looks = 0;
    let mut worst = (0, 0);
    while start.elapsed() < Duration::from_secs(seconds) {
        let began = Instant::now();
        let all = tops.list()?;
        let first = began.elapsed().as_millis();
        let apps = access.apps()?;
        let both = began.elapsed().as_millis();
        worst = (worst.0.max(first), worst.1.max(both - first));
        let mut now = String::from("on:");
        for t in all.iter().filter(|t| t.activated) {
            now += &format!(" {} \u{201c}{}\u{201d}", t.app, t.title);
        }
        for a in apps.iter().filter(|a| a.name == "quickshell" || a.windows.iter().any(|w| w.is(access::state::ACTIVE))) {
            now += &format!(" | {}:", a.pid);
            for w in &a.windows {
                let r = w.rect.unwrap_or_default();
                let is = |s, sign| if w.is(s) { sign } else { "" };
                now += &format!(
                    " {}{}x{}{}{}",
                    if w.name.is_empty() { String::new() } else { format!("\u{201c}{}\u{201d} ", w.name) },
                    r[2], r[3], is(access::state::ACTIVE, " ACTIVE"), is(access::state::FOCUSED, " FOCUSED"),
                );
                now += ",";
            }
        }
        looks += 1;
        if now != last {
            let clock = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_millis() % 1_000_000;
            println!("{:>6} [{clock}] ({first}+{} ms) {now}", start.elapsed().as_millis(), both - first);
            let _ = std::io::stdout().flush();
            last = now;
        }
        std::thread::sleep(Duration::from_millis(50));
    }
    println!("{looks} looks, the longest {} + {} ms", worst.0, worst.1);
    Ok(())
}

pub fn main(args: &[String]) -> i32 {
    let said = match args.iter().map(String::as_str).collect::<Vec<_>>()[..] {
        ["run", ..] => return run::main(&args[1..]),
        ["try", ..] => return run::script(&args[1..]),
        ["page", "--apps", file] => page::run(std::path::Path::new(file)),
        ["tree"] => tree("").map(|v| println!("{v}")),
        ["tree", name, ..] => tree(name).map(|v| println!("{v}")),
        ["watch", seconds] => watch(seconds.parse().unwrap_or(10)),
        ["look"] => look(None).map(|v| println!("{v}")),
        ["look", app, ..] => look(Some(app)).map(|v| println!("{v}")),
        _ => {
            eprintln!("miracle run|try --apps FILE --ask FILE [--brain URL] [ORDER...] | page --apps FILE | look [APP] | tree NAME");
            return 2;
        }
    };
    match said {
        Ok(()) => 0,
        Err(why) => {
            eprintln!("{why}");
            1
        }
    }
}
