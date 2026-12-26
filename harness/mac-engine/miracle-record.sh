# shellcheck shell=bash
# shellcheck disable=SC2034,SC2154  # shares its variables with check.sh
# =============================================================================
# miracle-record.sh: pictures and videos of the screen, with and without a camera
# =============================================================================
# Read in by miracle.sh, which has the helpers.
# =============================================================================
say "Pictures and videos of the screen"
echo "  this image can make video with: $(gjs -c 'const Gst = imports.gi.Gst; Gst.init(null); print(Gst.ElementFactory.list_get_elements(Gst.ELEMENT_FACTORY_TYPE_ENCODER | Gst.ELEMENT_FACTORY_TYPE_MEDIA_VIDEO, Gst.Rank.NONE).map(e => e.get_name()).join(" "))' 2>&1 | tail -1)"
# A pretend camera too, with a ball that moves. It is only used once it is asked for.
export MIRACLE_CAMERA="videotestsrc is-live=true pattern=ball background-color=0xff8a5a3c ! video/x-raw,width=1280,height=720,framerate=30/1"
start_at 2026-12-26T18:40; settle
# A pretend microphone, that hears nothing.
pw-cli create-node adapter '{ factory.name=support.null-audio-sink node.name=microphone media.class=Audio/Source/Virtual object.linger=true audio.position=[FL FR] }' >> "${OUT}/pipewire.log" 2>&1
panel() { timeout 10 "${QS}" ipc --pid "${shell}" call miracle toggle "$1" > /dev/null; sleep 2; settle; }
gnome-calculator > /dev/null 2>&1 & sleep 6
panel shot; shot 13-part
press 461 693; sleep 1
read -r x y < <(busctl --user --json=short call org.gnome.Shell /io/github/stoneharborent/Miracle/Pictures io.github.stoneharborent.Miracle.Pictures Windows \
    | python3 -c 'import json,sys; w=json.loads(json.load(sys.stdin)["data"][0])[0]; print(w["x"] + w["width"] // 2, w["y"] + w["height"] // 3)')
press "${x:-600}" "${y:-300}"; sleep 1; settle; shot 13-window
AQ_HOLD=2 hands key Return; sleep 4; shot 13-saved
is "Return takes the picture and says so" 's["panel"] == "" and "Picture saved" in str(s["notices"])'
found="$(find "${HOME}/Pictures" -name '*.png' | head -1)"
if [ -n "${found}" ]; then ok "it is in $(dirname "${found#"${HOME}"/}")"; cp "${found}" "${OUT}/13-picture-of-a-window.png"
else bad "there is no picture. $(grep -A3 'a picture of the screen' "${OUT}/gnome-shell.log" | head -5)"; fi
sleep 6; panel shot; press 774 693; sleep 1; press 442 693; sleep 1; settle; shot 13-video
press 998 693
for _ in $(seq 45); do sleep 1; status | grep -q '"video":"[0-9]' && break; done
is "it records" 's["video"] not in ("", "starting") and s["panel"] == ""'
sleep 5; shot 13-recording
press 950 24; for _ in $(seq 20); do sleep 1; status | grep -q '"video":""' && break; done; shot 13-stopped
is "Stop ends it and it is saved" 's["video"] == "" and str(s["notices"]).count("Video saved") == 1'
found="$(find "${HOME}/Videos" -name '*.mp4' -o -name '*.webm' | head -1)"
if [ -n "${found}" ]; then
    about="$(ffprobe -v error -show_entries stream=codec_name,width,height,duration -of csv "${found}" | tr '\n' ' ')"
    if [[ "${about}" == *1444,752* && "${about}" == *aac* || "${about}" == *1444,752* && "${about}" == *opus* ]]; then ok "with sound, in the right size: ${about}"; else bad "the video is not what it should be: ${about}"; fi
    cp "${found}" "${OUT}/13-video.${found##*.}"
else bad "there is no video"; fi

# With you in it. "Your video" shows it before it is made.
sleep 6; panel shot; press 749 693; sleep 6
is "the camera is seen, and only now" 's["camera"] == "classic, seen"'
shot 14-camera
press 1084 128; sleep 3; shot 14-camera-tall
is "a tall one has the layouts for shorts" 's["camera"] == "split, seen"'
press 1015 693
for _ in $(seq 45); do sleep 1; status | grep -q '"video":"[0-9]' && break; done
is "it records with you in it" 's["video"] not in ("", "starting")'
if [ -z "$(ls -A "${XDG_RUNTIME_DIR}/miracleos-camera" 2> /dev/null)" ]; then ok "nothing of the small pictures stays behind"
else bad "small pictures stay behind: $(find "${XDG_RUNTIME_DIR}/miracleos-camera" -type f | head -3)"; fi
# Three videos at once, on a machine without any help from a graphics card.
sleep 6; press 950 24; for _ in $(seq 90); do sleep 1; status | grep -q '"video":""' && break; done
is "and that is saved too" 's["video"] == "" and str(s["notices"]).count("Video saved") == 2'
newest="$(find "${HOME}/Videos" -name '*, camera.*' | head -1)"; both="${newest/, camera/}"
if [ -s "${newest}" ] && [ -s "${newest/, camera/, screen}" ] && [ "$(ffprobe -v error -select_streams v -show_entries stream=width,height -of csv=p=0 "${both}")" = "1080,1920" ]
then ok "a tall video, and the screen and the camera apart"; cp "${both}" "${OUT}/14-video-with-camera.${both##*.}"
    # The screen is in the lower half. In the very first picture too.
    light="$(ffmpeg -v error -i "${both}" -frames:v 1 -vf crop=iw:ih/2:0:ih/2,scale=1:1 -pix_fmt gray -f rawvideo - | od -An -tu1 | tr -d ' ')"
    if [ "${light:-0}" -gt 24 ]; then ok "it does not begin in black"; else bad "it begins in black (${light:-nothing})"; fi
else bad "not all three videos are there: $(ls -la "${HOME}/Videos/Screen videos")"; fi
pkill -x gnome-calculato; sleep 2
