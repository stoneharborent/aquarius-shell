# shellcheck shell=bash
# shellcheck disable=SC2034,SC2154
# Throwaway: how often is a clip left without its small picture?
say "Small pictures, many times"
cat /usr/share/thumbnailers/gst-video-thumbnailer.thumbnailer
rpm -q gstreamer1 gstreamer1-plugins-base gst-thumbnailers orc gnome-desktop4 glib2 2> /dev/null
echo "  $(nproc) processors, $(free -m | awk '/^Mem/ {print $2}') MB"
W="${HOME}/Videos/Clips"; mkdir -p "${W}"
clip() {
    ffmpeg -v error -y -loop 1 -framerate 24000/1001 -i "${SHELL_DIR}/miracle/art/wallpaper/$3.jpg" -t 1 -vf "crop=$4,scale=3840:2160,format=yuv420p" -preset ultrafast /tmp/second.mov < /dev/null
    ffmpeg -v error -y -stream_loop "$(($2 - 1))" -i /tmp/second.mov -c copy -metadata com.apple.quicktime.model="NIKON ZR" -movflags use_metadata_tags "${W}/$1.mov" < /dev/null
}
clip "Tower, wide" 42 day-08 1600:900:700:300
clip "Clouds, drift" 30 clouds-evening 1500:844:400:500
clip "Folds" 25 silk-night 1500:844:300:400
clip "Walk back" 20 clouds-day 1500:844:500:400
ls -l "${W}"
say "The maker by itself"
python3 "${HERE}/thumbs.py" as-it-is 200 "${W}"/*.mov
ORC_CODE=backup python3 "${HERE}/thumbs.py" without-orc 200 "${W}"/*.mov
say "Through our helper"
timeout 200 gjs -m "${HERE}/thumbs.js" single 120 "${W}"/*.mov
timeout 200 gjs -m "${HERE}/thumbs.js" twice 100 "${W}"/*.mov
ORC_CODE=backup timeout 200 gjs -m "${HERE}/thumbs.js" without-orc 100 "${W}"/*.mov
ok "counted"
