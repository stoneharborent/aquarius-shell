"""One sector of a folder can't be read any more. What does each program say?"""
import os
import re
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
CLIPS = 300


def run(*command, check=True):
    done = subprocess.run(command, capture_output=True, text=True)
    if check and done.returncode:
        sys.exit(f"{command}: {done.returncode}\n{done.stdout}{done.stderr}")
    return done


def card(kind, make, find):
    print(f"\n===== {kind} =====")
    work = tempfile.mkdtemp()
    image, there = f"{work}/card.img", f"{work}/there"
    os.mkdir(there)
    run("truncate", "-s", "96M", image)
    run(*make, image)
    first = run("mount", "-o", "loop", image, there, check=False)
    if first.returncode:
        print("not possible here:", first.stderr.strip())
        return
    folder = f"{there}/DCIM/100NIKON"
    os.makedirs(folder)
    for n in range(1, CLIPS + 1):
        with open(f"{folder}/C{n:04}.MOV", "w") as file:
            file.write(f"clip {n}\n" * 40)
    run("sync")
    run("umount", there)
    with open(image, "rb") as file:
        at = find(file.read())
    sector = at // 512
    loop = run("losetup", "-f", "--show", image).stdout.strip()
    size = int(run("blockdev", "--getsz", loop).stdout)
    table = f"0 {sector} linear {loop} 0\n{sector} 1 error\n{sector + 1} {size - sector - 1} linear {loop} {sector + 1}\n"
    subprocess.run(["dmsetup", "create", "dying"], input=table, text=True, check=True)
    print(f"sector {sector} of {size} can't be read")
    since = time.time()
    mounted = run("mount", "-t", kind, "-o", "ro", "/dev/mapper/dying", there, check=False)
    if mounted.returncode:
        print("it can't even be mounted:", mounted.stderr.strip())
    else:
        wanted = {f"C{n:04}.MOV" for n in range(1, CLIPS + 1)}

        def told(who, names, code, said):
            missing = sorted(wanted - set(names))
            print(f"{who:28} {len(set(names) & wanted):4} of {CLIPS}, exit {code}, says {said.strip()[:160]!r}; missing {missing[:3]}{'...' if len(missing) > 3 else ''}")

        def fresh():
            open("/proc/sys/vm/drop_caches", "w").write("3")

        for command in (["ls", "-U1A"], ["ls", "-la"], ["find"]):
            fresh()
            done = run(*command, folder, check=False)
            told(" ".join(command), re.findall(r"C\d{4}\.MOV", done.stdout), done.returncode, done.stderr)
        fresh()
        try:
            told("python os.listdir", os.listdir(folder), 0, "")
        except OSError as error:
            told("python os.listdir", [], 1, str(error))
        for command in (["cp", "-r"], ["rsync", "-a"]):
            fresh()
            to = tempfile.mkdtemp()
            done = run(*command, folder, to, check=False)
            told(" ".join(command), [name for _, _, names in os.walk(to) for name in names], done.returncode, done.stderr)
        fresh()
        done = run("gjs", "-m", f"{HERE}/list.js", folder, check=False)
        print("GLib, as Files reads it:     ", " | ".join((done.stdout + done.stderr).strip().split("\n"))[:300])
        run("umount", there)
    print("--- what the kernel noted")
    notes = run("journalctl", "-k", "-q", "-o", "cat", "--since", f"@{int(since)}", check=False).stdout.strip().split("\n")
    print("\n".join(notes[:8]), f"\n({len(notes)} lines)")
    run("dmsetup", "remove", "--retry", "dying")
    run("losetup", "-d", loop)


def wide(name):
    return name.encode("utf-16-le")


card("exfat", ["mkfs.exfat", "-L", "EOS_DIGITAL"], lambda all: all.index(wide("C0150.MOV")))
card("vfat", ["mkfs.vfat", "-F", "32", "-s", "1"], lambda all: all.index(b"C0150   MOV"))
card("ext4", ["mkfs.ext4", "-q"], lambda all: all.index(b"C0150.MOV"))
