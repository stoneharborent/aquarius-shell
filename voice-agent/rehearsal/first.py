"""first.py: asks the engine about its windows (a throwaway question).

    first.py engine      what the engine knows of every window
    first.py activate    has Browse's window in front, straight from inside the engine
    first.py topics      has it say who gets the keyboard, and why
"""
import json, sys
from gi.repository import Gio, GLib

bus = Gio.bus_get_sync(Gio.BusType.SESSION)

LOOK = """(() => {
  const box = r => [r.x, r.y, r.width, r.height].join(' ');
  const say = f => { try { return f(); } catch (e) { return `(${e.message})`; } };
  const all = global.display.list_all_windows ? global.display.list_all_windows() : global.get_window_actors().map(a => a.meta_window);
  return { now: global.get_current_time(), clock: Math.round(imports.gi.GLib.get_monotonic_time() / 1000), last_user_time: say(() => global.display.get_last_user_time()),
    space: say(() => global.workspace_manager.get_active_workspace_index()), grabbed: say(() => global.display.is_grabbed?.() ?? global.stage.get_grab_actor?.()?.toString() ?? null), focus: say(() => global.display.focus_window?.get_wm_class() ?? null), modals: say(() => global.stage.key_focus?.toString() ?? null),
    windows: all.map(w => { const a = w.get_compositor_private(); return {
      id: w.get_id(), app: w.get_wm_class(), title: w.get_title(), pid: w.get_pid(), type: w.get_window_type(), frame: say(() => box(w.get_frame_rect())), buffer: say(() => box(w.get_buffer_rect())),
      minimized: w.minimized, hidden: say(() => w.is_hidden()), showing: say(() => w.showing_on_its_workspace()), focus: say(() => w.has_focus()), shines: say(() => w.appears_focused),
      attention: say(() => w.demands_attention), over: say(() => w.get_transient_for()?.get_id() ?? null), modal: say(() => w.is_attached_dialog()), wants_keys: say(() => w.can_focus?.() ?? null), skipped: say(() => w.skip_taskbar), space: say(() => w.get_workspace()?.index()), user_time: say(() => w.get_user_time()), can: say(() => w.can_minimize()),
      actor: a ? { mapped: a.mapped, visible: a.visible, opacity: a.opacity, scale: a.scale_x, size: `${a.width}x${a.height}`, at: `${a.x} ${a.y}`, kids: a.get_children().map(c => `${c} ${c.width}x${c.height} mapped ${c.mapped} content ${!!c.content}`) } : null }; }) };
})()"""
FRONT = """(() => { const w = global.get_window_actors().map(a => a.meta_window).find(w => w.get_wm_class() === 'miracleos-browser');
  if (!w) return 'it has no window'; w.activate(global.get_current_time()); return `asked for ${w.get_id()} ${w.get_title()}`; })()"""
TOPICS = """(() => { const { Meta } = imports.gi, T = Meta.DebugTopic; for (const t of [T.FOCUS, T.STACK, T.PLACEMENT, T.WINDOW_STATE, T.WINDOW_OPS, T.WAYLAND, T.STARTUP]) if (t) Meta.add_debug_topic(t); return Object.keys(T).join(' '); })()"""


def ask(code):
    good, said = bus.call_sync("org.gnome.Shell", "/org/gnome/Shell", "org.gnome.Shell", "Eval", GLib.Variant("(s)", (code,)), None, Gio.DBusCallFlags.NONE, 20000, None).unpack()
    if not good:
        return f"(it says no: {said!r})"
    return json.loads(said) if said else None


what = sys.argv[1]
if what == "engine":
    print(json.dumps(ask(LOOK), indent=1))
elif what == "activate":
    print(ask(FRONT))
else:
    print(ask(TOPICS))
