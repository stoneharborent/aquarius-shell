#!/bin/bash
# Each kind of disk in a file, mounted as a desktop does it.
set -u
for kind in vfat exfat ntfs3; do
  modinfo "$kind" > /dev/null 2>&1 || { echo "$kind: not in this kernel"; continue; }
  truncate -s 300M "/tmp/$kind.img"
  case $kind in
    vfat) mkfs.vfat -F 32 "/tmp/$kind.img" > /dev/null; o=uid=0,gid=0,shortname=mixed,utf8=1,showexec,flush ;;
    exfat) mkfs.exfat "/tmp/$kind.img" > /dev/null; o=uid=0,gid=0,iocharset=utf8,errors=remount-ro ;;
    ntfs3) mkfs.ntfs -F -Q "/tmp/$kind.img" > /dev/null 2>&1; o=uid=0,gid=0 ;;
  esac
  mkdir -p "/mnt/$kind"
  mount -t "$kind" -o "loop,$o" "/tmp/$kind.img" "/mnt/$kind" && node names/names.mjs "$kind" "/mnt/$kind"
  umount "/mnt/$kind"
done
echo "--- exfat with keep_last_dots"
mount -t exfat -o loop,iocharset=utf8,keep_last_dots /tmp/exfat.img /mnt/exfat && node names/names.mjs dots /mnt/exfat/t1
umount /mnt/exfat
