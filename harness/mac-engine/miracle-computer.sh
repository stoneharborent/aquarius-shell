# shellcheck shell=bash
# shellcheck disable=SC2034,SC2154  # shares its variables with check.sh
# =============================================================================
# miracle-computer.sh: passwords, pictures and videos of the screen, Wi-Fi and Bluetooth
# =============================================================================
# Read in by miracle.sh, which has the helpers. What our desktop does together with the rest of the computer.
# =============================================================================
start_at 2026-12-26T10:20; settle

say "Questions the engine asks, by day and in the evening"
# The rest is dimmed: a spot far away from the pane gets darker, the bar as well.
bright() { grim -g "$1" -t ppm - | python3 -c 'import sys; d=sys.stdin.buffer.read()[-3000:]; print(sum(d) // 30)'; }
dimmed() { if [ "$(bright "0,8 60x30")" -lt "$1" ] && [ "$(bright "1000,600 60x30")" -lt "$2" ]; then ok "the screen and the bar are dimmed"; else bad "the screen or the bar is not dimmed"; fi; }
bar_was="$(bright "0,8 60x30")"; screen_was="$(bright "1000,600 60x30")"
gjs -m "${HERE}/ask.js" permission > /tmp/permission.txt 2>&1 & sleep 4; settle; shot 12-day-permission
dimmed "${bar_was}" "${screen_was}"
AQ_HOLD=2 hands key Escape; sleep 3
if grep -q "answer: not allowed" /tmp/permission.txt; then ok "Escape does not allow it"; else bad "the permission: $(cat /tmp/permission.txt)"; fi
start_at 2026-12-26T18:40; settle
bar_was="$(bright "0,8 60x30")"; screen_was="$(bright "1000,600 60x30")"
gjs -m "${HERE}/ask.js" password > /tmp/password.txt 2>&1 & sleep 4; settle; shot 12-password
dimmed "${bar_was}" "${screen_was}"
AQ_HOLD=2 hands type "correct horse"; sleep 1; shot 12-password-typed; AQ_HOLD=2 hands key Return; sleep 3
if grep -q "answer: correct horse" /tmp/password.txt; then ok "the password arrives"; else bad "the password: $(cat /tmp/password.txt)"; fi
if grep -q "keeps its own clothes" "${OUT}/gnome-shell.log"; then bad "a question kept its own clothes"; else ok "nothing went wrong dressing them"; fi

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
sleep 6; press 950 24; for _ in $(seq 30); do sleep 1; status | grep -q '"video":""' && break; done
is "and that is saved too" 's["video"] == "" and str(s["notices"]).count("Video saved") == 2'
newest="$(find "${HOME}/Videos" -name '*, camera.*' | head -1)"; both="${newest/, camera/}"
if [ -s "${newest}" ] && [ -s "${newest/, camera/, screen}" ] && [ "$(ffprobe -v error -select_streams v -show_entries stream=width,height -of csv=p=0 "${both}")" = "1080,1920" ]
then ok "a tall video, and the screen and the camera apart"; cp "${both}" "${OUT}/14-video-with-camera.${both##*.}"
    # The screen is in the lower half. In the very first picture too.
    light="$(ffmpeg -v error -i "${both}" -frames:v 1 -vf crop=iw:ih/2:0:ih/2,scale=1:1 -pix_fmt gray -f rawvideo - | od -An -tu1 | tr -d ' ')"
    if [ "${light:-0}" -gt 24 ]; then ok "it does not begin in black"; else bad "it begins in black (${light:-nothing})"; fi
else bad "not all three videos are there: $(ls -la "${HOME}/Videos/Screen videos")"; fi
pkill -x gnome-calculato; sleep 2

say "Wi-Fi and Bluetooth, with pretend ones"
# Not from the start, because they add an icon to the bar and move the others.
touch /tmp/radios.please; sleep 3
if grep -q ready /tmp/radios.log; then ok "the pretend ones are there"; else bad "the pretend ones did not start: $(cat /tmp/radios.log)"; fi
quick() { timeout 10 "${QS}" ipc --pid "${shell}" call miracle toggle quick > /dev/null; sleep 2; settle; }
start_at 2026-12-26T18:40; settle; quick; shot 10-tiles
on() { echo "[n[\"name\"] for n in s[\"$1\"] if n[\"connected\"]]"; }
is "one of each is connected" "$(on networks) == [\"Studio\"] and $(on bluetooth) == [\"Headphones\"]"
press 890 110; sleep 1; settle; shot 10-wifi
is "the tile opens the page" 's["panel"] == "quick" and s["part"] == "wifi"'
effort "the networks on the screen" 10
press 900 201; sleep 1; AQ_HOLD=2 hands type "not this one"; settle; shot 10-wifi-password
AQ_HOLD=2 hands key Return; sleep 5; settle; shot 10-wifi-wrong
is "a wrong password does not connect" "$(on networks) == [\"Studio\"]"
AQ_HOLD=2 hands type "correct horse"; AQ_HOLD=2 hands key Return; sleep 4; settle; shot 10-wifi-right
is "it asks again in the same place, and the right one connects" "$(on networks) == [\"Kitchen\"]"
press 900 412; sleep 1; AQ_HOLD=2 hands type Attic; AQ_HOLD=2 hands key Return
AQ_HOLD=2 hands type "correct horse"; settle; shot 10-wifi-hidden; AQ_HOLD=2 hands key Return; sleep 6; settle
is "one that hides its name connects" "$(on networks) == [\"Attic\"]"
press 900 151; sleep 1; settle; shot 10-wifi-forget; press 908 193; sleep 3
is "and can be forgotten" '"Attic" not in [n["name"] for n in s["networks"]]'
AQ_HOLD=2 hands key Escape; sleep 1
is "Escape goes back to the tiles" 's["panel"] == "quick" and s["part"] == ""'
press 1080 110; sleep 1; settle; shot 10-bluetooth
is "Bluetooth has a page too" 's["part"] == "bluetooth"'
press 900 335; sleep 6; settle
is "a new speaker pairs and connects in one click" "sorted($(on bluetooth)) == [\"Headphones\", \"Living room speaker\"]"
press 900 335; sleep 5; settle; shot 10-bluetooth-refused
is "a keyboard that refuses is not paired" '"Keyboard K3" not in [n["name"] for n in s["bluetooth"]]'
AQ_HOLD=2 hands key Escape; AQ_HOLD=2 hands key Escape; AQ_HOLD=2 hands key Escape; sleep 2
is "Escape closes one thing at a time" 's["panel"] == ""'
if [ "$(grep 'looking for devices' /tmp/radios.log | tail -1)" = "no longer looking for devices" ]
then ok "it only looks for devices while the page is open"; else bad "it goes on looking for devices"; fi
start_at 2026-12-26T10:20; settle; quick; press 890 110; sleep 1; settle; shot 11-day-wifi
cp /tmp/radios.log "${OUT}/"
