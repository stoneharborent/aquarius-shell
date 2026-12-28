# Only on this branch: several pulls in a row with the same hands, and what came of them.
import json, os, subprocess, sys, time
here = os.path.dirname(os.path.abspath(__file__))
text = open(f"{here}/hands.py").read()
exec(text[:text.index('do("Start")')])
QS, QML, F = sys.argv[1:4]
begin = time.time()
def st(*names):
    out = subprocess.run([QS, "-p", QML, "ipc", "call", "files", "status"], capture_output=True, text=True).stdout.strip().splitlines()
    now = json.loads(out[-1]) if out else {}
    return {name: now.get(name) for name in names}
def where(name):
    return sorted(os.path.relpath(os.path.join(d, n), F) for d, _, ns in os.walk(F) for n in ns if n.startswith(name))
def under():
    out = subprocess.run(["gdbus", "call", "--session", "-d", "org.gnome.Shell", "-o", "/io/github/stoneharborent/Miracle/Pictures", "-m", "io.github.stoneharborent.Miracle.Pictures.Under"], capture_output=True, text=True)
    return (out.stdout or out.stderr).strip()
def step(dx, dy): do("NotifyPointerMotionRelative", "(dd)", float(dx), float(dy))
def go(at, to, steps=12, wait=0.04):
    for _ in range(steps): step((to[0] - at[0]) / steps, (to[1] - at[1]) / steps); time.sleep(wait)
def say(*what): print(f"{time.time() - begin:6.1f} ({int(time.time() * 1000) % 1000000})", *what, flush=True)
def undo():
    key(KEYS["Control"], True); tap(ord("z")); key(KEYS["Control"], False); time.sleep(2.5)
def home(): move(*FOOTAGE); click(0x110); time.sleep(3)
CLIP, DAY, FOOTAGE, EXPORTS, BIN = (598, 183), (446, 183), (236, 170), (236, 284), (236, 477)
CLIP_NAME = os.environ.get("AQ_CLIP", "Clouds, drift")
OFF = float(os.environ.get("AQ_OFF", "0"))
CLIP, DAY, FOOTAGE, EXPORTS, BIN = ((x, y + OFF) for x, y in (CLIP, DAY, FOOTAGE, EXPORTS, BIN))
def pull(what, to, stay, held=None, last=0.0):
    say(what); move(*CLIP); do("NotifyPointerButton", "(ib)", 0x110, True); at = CLIP
    half = ((CLIP[0] + to[0]) / 2, (CLIP[1] + to[1]) / 2); go(at, half, 6)
    if held: key(KEYS[held], True); say("  key down", under())
    go(half, to, 6); time.sleep(stay); say("  there", st("title"), under())
    step(1, 0); do("NotifyPointerButton", "(ib)", 0x110, False); say("  let go")
    if held: time.sleep(0.5); key(KEYS[held], False); say("  key up")
    time.sleep(3); say("  then", where(CLIP_NAME), st("title", "past"))
    if where(CLIP_NAME) != [f"Footage/{CLIP_NAME}.mov"]: undo(); say("  undone", where(CLIP_NAME))
    home()
do("Start"); time.sleep(0.3); tap(KEYS["Shift"]); step(1, 1); time.sleep(0.7)
say("start", st("title", "names"), where(CLIP_NAME))
pull("onto the folder, at once", DAY, 0.2)
pull("onto the folder, until it opens", DAY, 4)
pull("the same", DAY, 4)
pull("onto Exports until it opens", EXPORTS, 4)
pull("onto the folder, two seconds", DAY, 2)
pull("Control on the way, onto Exports, at once", EXPORTS, 0.2, held="Control")
pull("Control on the way, onto Exports, two seconds", EXPORTS, 2, held="Control")
pull("onto the Trash", BIN, 2)
do("Stop")
