"""One sector of a folder can't be read any more, or a name in it can't be opened. What does each program say?"""
import os
import re
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
CLIPS = 300


def run(*command, check=True, **more):
    done = subprocess.run(command, capture_output=True, text=True, **more)
    if check and done.returncode:
        sys.exit(f"{command}: {done.returncode}\n{done.stdout}{done.stderr}")
    return done


def fresh():
    with open("/proc/sys/vm/drop_caches", "w") as file:
        file.write("3")


def files(folder, *more):
    fresh()
    done = run("sudo", "-u", "runner", "env", f"PATH={os.environ['PATH']}", "HOME=/home/runner", "WAIT=20", "node", f"{HERE}/files.mjs", folder, *more, check=False)
    print("Files:", "\n       ".join((done.stdout + done.stderr).strip().split("\n")))


def programs(folder, wanted):
    def told(who, names, code, said):
        missing = sorted(wanted - set(names))
        print(f"{who:28} {len(set(names) & wanted):4} of {len(wanted)}, exit {code}, says {said.strip()[:200]!r}; missing {missing[:3]}{'...' if len(missing) > 3 else ''}")
    fresh()
    done = run("find", folder, "-mindepth", "1", check=False)
    told("find", [os.path.basename(line) for line in done.stdout.split("\n")], done.returncode, done.stderr)
    for command in (["cp", "-r"], ["rsync", "-a"]):
        fresh()
        to = tempfile.mkdtemp()
        done = run(*command, folder, to, check=False)
        told(" ".join(command), [name for _, inside, names in os.walk(to) for name in names + inside], done.returncode, done.stderr)
    fresh()
    done = run("gio", "list", "-l", folder, check=False)
    told("gio list -l", [line.split("\t")[0] for line in done.stdout.split("\n")], done.returncode, done.stderr)


OWN = "uid=1001,gid=1001"


def bad_spot(kind, make, find):
    """A card in a reader that isn't there: scsi_debug speaks like a real one."""
    print(f"\n===== {kind}, one sector of the folder can't be read =====")
    there = f"/run/media/runner/{kind.upper()} CARD"
    os.makedirs(there, exist_ok=True)
    known = set(os.listdir("/sys/block"))
    first = run("modprobe", "scsi_debug", "dev_size_mb=96", "opts=0", "removable=1", "medium_error_count=1", check=False)
    if first.returncode:
        print("no scsi_debug here:", first.stderr.strip())
        return
    run("udevadm", "settle")
    disk = next(iter(set(os.listdir("/sys/block")) - known))
    run(*make, f"/dev/{disk}")
    run("mount", "-o", OWN, f"/dev/{disk}", there)
    folder = f"{there}/DCIM/100NIKON"
    os.makedirs(folder)
    for n in range(1, CLIPS + 1):
        with open(f"{folder}/C{n:04}.MOV", "w") as file:
            file.write(f"clip {n}\n" * 40)
    run("umount", there)
    with open(f"/dev/{disk}", "rb") as file:
        sector = find(file.read()) // 512
    with open("/sys/module/scsi_debug/parameters/medium_error_start", "w") as file:
        file.write(str(sector))
    with open("/sys/bus/pseudo/drivers/scsi_debug/opts", "w") as file:
        file.write("2")
    time.sleep(1.1)
    since = int(time.time())
    fresh()
    mounted = run("mount", "-t", kind, "-o", OWN, f"/dev/{disk}", there, check=False)
    print(f"{disk}: sector {sector} can't be read;", mounted.stderr.strip() or "it can be mounted")
    if mounted.returncode == 0:
        programs(folder, {f"C{n:04}.MOV" for n in range(1, CLIPS + 1)})
        print("mounted, says systemd:", run("systemctl", "show", "--timestamp=unix", "--property=ActiveEnterTimestamp", "--value", there, check=False).stdout.strip(), "and it was", since)
        files(f"{there}/DCIM")
        files(folder, "each")
        run("umount", there)
    print("--- what the kernel noted")
    notes = run("journalctl", "-kq", "-o", "cat", f"--since=@{since}", check=False).stdout.strip().split("\n")
    print("\n".join(dict.fromkeys(notes[:24])), f"\n({len(notes)} lines)")
    run("modprobe", "-r", "scsi_debug", check=False)


def dots(kind, options, prepare):
    print(f"\n===== {kind} with {options or 'nothing special'}: names that end with a dot =====")
    work = tempfile.mkdtemp()
    os.chmod(work, 0o755)
    image, there = f"{work}/drive.img", f"{work}/MAC DRIVE"
    os.mkdir(there)
    run("truncate", "-s", "64M", image)
    prepare(image, there)
    mounted = run("mount", "-t", kind, "-o", ",".join(["loop", OWN, options]).strip(","), image, there, check=False)
    if mounted.returncode:
        print("not possible:", mounted.stderr.strip())
        return
    print(run("ls", "-la", there, check=False))
    programs(there, {"Vol. 1.", "Vol. 2", "Take 1.", "A001.MOV", "A002.MOV"})
    files(there)
    run("umount", there)


def by_fuse(image, there):
    run("mkfs.exfat", "-L", "MAC", image)
    loop = run("losetup", "-f", "--show", image).stdout.strip()
    print(run("mount.exfat-fuse", loop, there, check=False))
    fill(there, "Vol. 1.", "Take 1.")
    run("umount", there)
    time.sleep(0.5)
    run("losetup", "-d", loop, check=False)


def by_hand(image, there):
    run("mkfs.vfat", image)
    run("mount", "-o", "loop", image, there)
    fill(there, "Vol. 1x", "Take 1x")
    run("umount", there)
    with open(image, "rb") as file:
        text = file.read()
    for name in ("Vol. 1x", "Take 1x"):
        # Thirteen letters of a long name lie in three parts: five, six and two.
        part = "x".encode("utf-16-le") + b"\0\0"
        at = text.index(name[:5].encode("utf-16-le"))
        cut = text.index(part, at, at + 32)
        text = text[:cut] + ".".encode("utf-16-le") + text[cut + 2:]
    with open(image, "wb") as file:
        file.write(text)


def fill(there, odd, file_name):
    for folder, clip in ((odd, "A001.MOV"), ("Vol. 2", "A002.MOV")):
        os.mkdir(f"{there}/{folder}")
        with open(f"{there}/{folder}/{clip}", "w") as file:
            file.write(clip)
    with open(f"{there}/{file_name}", "w") as file:
        file.write("take")


bad_spot("vfat", ["mkfs.vfat", "-I", "-F", "32", "-s", "1"], lambda all: all.index(b"C0150   MOV"))
bad_spot("exfat", ["mkfs.exfat", "-L", "EOS_DIGITAL"], lambda all: all.index("C0150.MOV".encode("utf-16-le")))
dots("exfat", "", by_fuse)
dots("exfat", "keep_last_dots", by_fuse)
dots("vfat", "utf8", by_hand)
