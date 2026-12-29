#!/usr/bin/env python3
# Throwaway: what our browser and Firefox itself have written down about the pages of today.
import datetime, glob, json, os, shutil, sqlite3, sys, tempfile
home = os.path.expanduser("~/.local/share/miracleos/browser")
place = tempfile.mkdtemp()
for name in glob.glob(f"{home}/miracle.sqlite*") + glob.glob(f"{home}/places.sqlite*"):
    shutil.copy(name, place)
clock = lambda ms: datetime.datetime.fromtimestamp(ms / 1000).strftime("%H:%M:%S.%f")[:-3]
only = sys.argv[1] if len(sys.argv) > 1 else ""
print("  -- ours")
for id, changed, record in sqlite3.connect(f"{place}/miracle.sqlite").execute("SELECT id, changed, record FROM records WHERE type = 'History' ORDER BY changed"):
    one = json.loads(record); fields = one.get("fields") or {}
    if one.get("deletedAt") or only in (fields.get("url") or ""):
        print("  ", clock(changed), "GONE" if one.get("deletedAt") else "    ", id[:8], json.dumps(fields.get("title")), fields.get("url", "")[:140], fields.get("visitCount", ""))
print("  -- Firefox's")
for time, kind, source, hidden, title, url in sqlite3.connect(f"{place}/places.sqlite").execute("SELECT visit_date / 1000, visit_type, from_visit, hidden, title, url FROM moz_historyvisits JOIN moz_places ON moz_places.id = place_id ORDER BY visit_date"):
    if only in url:
        print("  ", clock(time), f"kind {kind}", "from another" if source else "typed", "hidden" if hidden else "", json.dumps(title), url[:140])
shutil.rmtree(place)
