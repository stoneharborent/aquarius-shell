# Throwaway: how often does the maker of small pictures fall, and how?
import collections, concurrent.futures, os, shlex, subprocess, sys, time
from urllib.parse import quote
label, seconds, clips = sys.argv[1], float(sys.argv[2]), sys.argv[3:]
line = next(l for l in open("/usr/share/thumbnailers/gst-video-thumbnailer.thumbnailer") if l.startswith("Exec=")).split("=", 1)[1].strip()
os.makedirs("/tmp/thumbs-out", exist_ok=True)
ends, words, took, number = collections.Counter(), collections.Counter(), [], 0
until = time.time() + seconds
def one(n):
    clip, out = clips[n % len(clips)], f"/tmp/thumbs-out/{label}-{n}.png"
    run = [w.replace("%s", "512").replace("%u", "file://" + quote(clip)).replace("%i", clip).replace("%o", out) for w in shlex.split(line)]
    began = time.time()
    try:
        done = subprocess.run(run, capture_output=True, timeout=90)
        code, said = done.returncode, done.stderr.decode(errors="replace")[-400:]
    except subprocess.TimeoutExpired:
        code, said = "stood still", ""
    there = os.path.exists(out) and os.path.getsize(out) > 0
    if there: os.remove(out)
    return clip, code, there, said, time.time() - began
with concurrent.futures.ThreadPoolExecutor(4) as pool:
    going = set()
    while time.time() < until or going:
        while time.time() < until and len(going) < 4:
            going.add(pool.submit(one, number)); number += 1
        done, going = concurrent.futures.wait(going, return_when=concurrent.futures.FIRST_COMPLETED)
        for r in done:
            clip, code, there, said, t = r.result()
            took.append(t); ends[(code, there)] += 1
            if code != 0 or not there: words[(os.path.basename(clip), code, said)] += 1
took.sort()
print(f"  {label}: {number} pictures, {took[len(took) // 2]:.2f} s in the middle, {took[-1]:.2f} s the longest. Ends (code, picture there): {dict(ends)}", flush=True)
for (clip, code, said), many in words.most_common(12): print(f"     {many} times {clip}, {code}: {said!r}", flush=True)
