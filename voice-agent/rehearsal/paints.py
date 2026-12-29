"""paints.py: who has the engine paint while nobody does anything (a throwaway question).

    paints.py SECONDS WHAT...    how often the engine paints, whose windows get new pictures, who works
                                 (ends with 3 when our own Files works though nothing happens in it)
    paints.py front APP          has the window of an app in front, from inside the engine
    paints.py browse             what the engine knows of Browse's windows
"""
import json, os, sys, time
from gi.repository import Gio, GLib

bus = Gio.bus_get_sync(Gio.BusType.SESSION)
TICK = os.sysconf("SC_CLK_TCK")
BEGIN = """(() => {
  for (const [a, id] of global._counts ?? []) try { a.disconnect(id); } catch {}
  const seen = global._seen = {}, all = global._counts = [], up = k => () => { seen[k] = (seen[k] ?? 0) + 1; };
  all.push([global.stage, global.stage.connect('after-paint', up('painted'))]);
  for (const a of global.get_window_actors()) { const w = a.meta_window;
    const k = `${w.get_wm_class()} “${(w.get_title() ?? '').slice(0, 24)}”${w.minimized ? ' put away' : ''}${a.mapped ? '' : ' hidden'}${w.has_focus() ? ' in front' : ''}`;
    seen[k] = 0; all.push([a, a.connect('damaged', up(k))]); }
  return all.length; })()"""
END = """(() => { for (const [a, id] of global._counts ?? []) try { a.disconnect(id); } catch {} global._counts = []; return global._seen; })()"""
FRONT = """(() => { const w = global.get_window_actors().map(a => a.meta_window).find(w => w.get_wm_class() === '%s');
  if (!w) return 'no window'; w.activate(global.get_current_time()); return w.get_title(); })()"""
BROWSE = """global.get_window_actors().map(a => a.meta_window).filter(w => w.get_wm_class() === 'miracleos-browser').map(w => { const r = w.get_frame_rect();
  return `${r.width}x${r.height}${w.is_hidden() ? ' hidden' : ' seen'}${w.maximized_horizontally ? ' maximized' : ''}`; })"""


def ask(code):
    good, said = bus.call_sync("org.gnome.Shell", "/org/gnome/Shell", "org.gnome.Shell", "Eval", GLib.Variant("(s)", (code,)), None, Gio.DBusCallFlags.NONE, 20000, None).unpack()
    return (json.loads(said) if said else None) if good else f"(it says no: {said!r})"


def works():
    out = {}
    for pid in filter(str.isdigit, os.listdir("/proc")):
        try:
            if os.stat(f"/proc/{pid}").st_uid != os.getuid():
                continue
            name, rest = open(f"/proc/{pid}/stat").read().split("(", 1)[1].rsplit(")", 1)
            out[pid] = (name, sum(map(int, rest.split()[11:13])))
        except OSError:
            pass
    return out


if sys.argv[1] == "front":
    print(ask(FRONT % sys.argv[2]))
elif sys.argv[1] == "browse":
    print(ask(BROWSE))
else:
    ask(BEGIN)
    before, began = works(), time.monotonic()
    time.sleep(float(sys.argv[1]))
    after, took, seen = works(), time.monotonic() - began, ask(END)
    busy = sorted(((after[p][1] - before[p][1]) * 100 / TICK / took, after[p][0], p) for p in after if p in before)[::-1]
    print(f"{' '.join(sys.argv[2:])}: the engine paints {seen.pop('painted', 0) / took:.0f} times a second", flush=True)
    print("     works:  " + ", ".join(f"{n} {c:.0f}%" for c, n, p in busy if c >= 2))
    for k, n in seen.items():
        print(f"     {n / took:5.1f} pictures a second  {k}")
    sys.exit(3 if any(n == "qs" and c > 6 for c, n, p in busy) else 0)
