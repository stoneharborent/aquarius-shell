//! Which window has the keyboard, and bringing one to the front, over the
//! foreign-toplevel protocol. Our desktop's bar and dock use the same one.
//!
//! The Mac's engine has it. GNOME as other systems ship it doesn't: there
//! `connect` fails, and the caller goes by the order of the windows.

use wayland_client::globals::{GlobalListContents, registry_queue_init};
use wayland_client::protocol::{wl_registry, wl_seat};
use wayland_client::{Connection, Dispatch, EventQueue, Proxy, QueueHandle, event_created_child};
use wayland_protocols_wlr::foreign_toplevel::v1::client::{
    zwlr_foreign_toplevel_handle_v1::{self as handle, ZwlrForeignToplevelHandleV1 as Handle},
    zwlr_foreign_toplevel_manager_v1::{self as manager, ZwlrForeignToplevelManagerV1 as Manager},
};

use super::desk::app_of;

/// `state` of a window: has the keyboard, is minimized.
const MINIMIZED: u32 = 1;
const ACTIVATED: u32 = 2;

#[derive(Debug, Clone, Default, PartialEq)]
pub struct Top {
    /// Its number on this connection.
    pub id: u32,
    pub app: String,
    pub title: String,
    pub activated: bool,
    pub minimized: bool,
}

#[derive(Default)]
struct Known {
    all: Vec<(Handle, Top)>,
}

pub struct Toplevels {
    queue: EventQueue<Known>,
    known: Known,
    seat: wl_seat::WlSeat,
    _manager: Manager,
}

fn e<E: std::fmt::Display>(err: E) -> String {
    format!("windows: {err}")
}

/// The states come as a row of 32-bit numbers in the computer's own order.
fn states(raw: &[u8]) -> (bool, bool) {
    let has = |want: u32| raw.chunks_exact(4).any(|c| u32::from_ne_bytes([c[0], c[1], c[2], c[3]]) == want);
    (has(ACTIVATED), has(MINIMIZED))
}

impl Toplevels {
    pub fn connect() -> Result<Toplevels, String> {
        let conn = Connection::connect_to_env().map_err(e)?;
        let (globals, mut queue) = registry_queue_init::<Known>(&conn).map_err(e)?;
        let qh = queue.handle();
        let seat = globals.bind(&qh, 1..=1, ()).map_err(e)?;
        let manager = globals.bind(&qh, 1..=3, ()).map_err(e)?;
        let mut known = Known::default();
        // Once for the list, once more for what each window says about itself.
        queue.roundtrip(&mut known).map_err(e)?;
        queue.roundtrip(&mut known).map_err(e)?;
        Ok(Toplevels {
            queue,
            known,
            seat,
            _manager: manager,
        })
    }

    /// Every window there is now, minimized ones too.
    pub fn list(&mut self) -> Result<Vec<Top>, String> {
        self.queue.roundtrip(&mut self.known).map_err(e)?;
        let own = |t: &Top| Top { app: app_of(&t.app, &t.title), ..t.clone() };
        Ok(self.known.all.iter().map(|(_, t)| own(t)).collect())
    }

    /// Bring the `nth` window of the last [`Toplevels::list`] to the front.
    pub fn activate(&mut self, nth: usize) -> Result<(), String> {
        let (window, top) = self.known.all.get(nth).ok_or("windows: that one is gone")?;
        if top.minimized {
            window.unset_minimized();
        }
        window.activate(&self.seat);
        self.queue.roundtrip(&mut self.known).map_err(e)?;
        Ok(())
    }
}

impl Dispatch<wl_registry::WlRegistry, GlobalListContents> for Known {
    fn event(
        _: &mut Self,
        _: &wl_registry::WlRegistry,
        _: wl_registry::Event,
        _: &GlobalListContents,
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
    }
}

impl Dispatch<wl_seat::WlSeat, ()> for Known {
    fn event(_: &mut Self, _: &wl_seat::WlSeat, _: wl_seat::Event, _: &(), _: &Connection, _: &QueueHandle<Self>) {}
}

impl Dispatch<Manager, ()> for Known {
    fn event(known: &mut Self, _: &Manager, event: manager::Event, _: &(), _: &Connection, _: &QueueHandle<Self>) {
        if let manager::Event::Toplevel { toplevel } = event {
            let id = toplevel.id().protocol_id();
            known.all.push((toplevel, Top { id, ..Top::default() }));
        }
    }
    event_created_child!(Known, Manager, [
        manager::EVT_TOPLEVEL_OPCODE => (Handle, ()),
    ]);
}

impl Dispatch<Handle, ()> for Known {
    fn event(known: &mut Self, window: &Handle, event: handle::Event, _: &(), _: &Connection, _: &QueueHandle<Self>) {
        if let handle::Event::Closed = event {
            known.all.retain(|(w, _)| w.id() != window.id());
            window.destroy();
            return;
        }
        let Some((_, top)) = known.all.iter_mut().find(|(w, _)| w.id() == window.id()) else {
            return;
        };
        match event {
            handle::Event::Title { title } => top.title = title,
            handle::Event::AppId { app_id } => top.app = app_id,
            handle::Event::State { state } => (top.activated, top.minimized) = states(&state),
            _ => {}
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn states_are_read_as_numbers() {
        let raw = |s: &[u32]| s.iter().flat_map(|n| n.to_ne_bytes()).collect::<Vec<u8>>();
        assert_eq!(states(&raw(&[0, 2])), (true, false), "maximized and in front");
        assert_eq!(states(&raw(&[1])), (false, true));
        assert_eq!(states(&[]), (false, false));
    }
}
