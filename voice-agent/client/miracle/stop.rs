//! One key stops everything. It reaches us as SIGUSR1 from the program behind
//! the key, or as the end of our input when that program is gone.

use std::sync::atomic::{AtomicBool, Ordering};
use std::thread::sleep;
use std::time::{Duration, Instant};

use freefall_client_core::session::UserMonitor;

use crate::monitor::stop_events;

static ASKED: AtomicBool = AtomicBool::new(false);

/// SIGHUP, SIGINT, SIGUSR1, SIGTERM.
const SIGNALS: [i32; 4] = [1, 2, 10, 15];

unsafe extern "C" {
    fn signal(number: i32, handler: usize) -> usize;
}

extern "C" fn on_signal(_: i32) {
    // Only an atomic store: safe in a signal handler.
    ASKED.store(true, Ordering::SeqCst);
}

pub fn listen() -> Result<(), String> {
    let handler: extern "C" fn(i32) = on_signal;
    for number in SIGNALS {
        // SAFETY: `on_signal` only stores to an atomic.
        if unsafe { signal(number, handler as usize) } == usize::MAX {
            return Err(format!("stop: signal {number} can't be used"));
        }
    }
    Ok(())
}

pub fn ask() {
    ASKED.store(true, Ordering::SeqCst);
}

pub fn asked() -> bool {
    ASKED.load(Ordering::SeqCst)
}

/// Sleep, but not through a stop. False: stop now.
pub fn nap(time: Duration) -> bool {
    let until = Instant::now() + time;
    loop {
        if asked() {
            return false;
        }
        let left = until.saturating_duration_since(Instant::now());
        if left.is_zero() {
            return true;
        }
        sleep(left.min(Duration::from_millis(10)));
    }
}

/// For the session: what it knows as Escape pressed twice.
pub fn monitor() -> UserMonitor {
    let start = Instant::now();
    let mut told = false;
    Box::new(move || {
        if told || !asked() {
            return Vec::new();
        }
        told = true;
        stop_events(start.elapsed().as_secs_f64()).to_vec()
    })
}
