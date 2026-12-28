#!/usr/bin/env bash
# The trial run on an Android emulator, on a GitHub Linux machine (build-mobile.yml, "trial"). From coder/mobile, after `npm ci`.
# $1: the folder for the pictures, the video and the report. No secret is used and nothing is sent anywhere.
set -euo pipefail
OUT="$1"; WORK="$(mktemp -d "${RUNNER_TEMP:-/tmp}/trial-android.XXXXXX")"; IMAGE="system-images;android-36;google_apis;x86_64"; mkdir -p "$OUT"
SDK="${ANDROID_HOME:?}"; export PATH="$SDK/platform-tools:$SDK/emulator:$SDK/cmdline-tools/latest/bin:$PATH"

echo "::group::Build the trial copy of the app"
node trial/copy.mjs "$WORK/app"
(cd "$WORK/app" && npx cap sync android && cd android && ./gradlew --no-daemon assembleDebug)
APK="$WORK/app/android/app/build/outputs/apk/debug/app-debug.apk"; test -f "$APK"
echo "::endgroup::"

echo "::group::Start the emulator"
# (GitHub's Linux machines have hardware help for emulators; the user is let in to it.)
if [ -e /dev/kvm ]; then sudo chmod 666 /dev/kvm; else echo "::warning::This machine has no /dev/kvm: the emulator is slow."; fi
command -v ffmpeg > /dev/null || { sudo apt-get update -qq && sudo apt-get install -y -qq ffmpeg > /dev/null; } || echo "No ffmpeg: the video stays in pieces."
set +o pipefail; yes | sdkmanager --licenses > /dev/null 2>&1; set -o pipefail
sdkmanager --install "platform-tools" "emulator" "$IMAGE" | tail -n 3
export ANDROID_AVD_HOME="$WORK/avd"; mkdir -p "$ANDROID_AVD_HOME"
echo no | avdmanager create avd -n trial -k "$IMAGE" -d pixel_7 --force
emulator -avd trial -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -memory 3072 -cores 3 > "$OUT/emulator.log" 2>&1 &
EMU=$!; trap 'adb emu kill > /dev/null 2>&1 || true; sleep 3; kill "$EMU" 2> /dev/null || true' EXIT
timeout 120 adb wait-for-device
for i in $(seq 1 150); do [ "$(adb shell getprop sys.boot_completed 2> /dev/null | tr -d '\r')" = 1 ] && break; kill -0 "$EMU" || { tail -n 40 "$OUT/emulator.log"; echo "::error::The emulator stopped."; exit 1; }; sleep 2; done
[ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1 ] || { echo "::error::The emulator did not start in five minutes."; exit 1; }
# (1080 by 2400 at this density is 360 by 800 for the page, the usual Android size; the keyboard on the screen, not a computer's.)
adb shell wm size 1080x2400; adb shell wm density 480
adb shell settings put secure show_ime_with_hard_keyboard 1
adb shell settings put secure stylus_handwriting_enabled 0
for s in window_animation_scale transition_animation_scale animator_duration_scale; do adb shell settings put global $s 0; done
echo "::endgroup::"

adb install -r -g "$APK"
adb shell pm grant dev.gofarther.app android.permission.POST_NOTIFICATIONS || true
code=0; node trial/run.mjs android --out="$OUT" || code=$?
adb logcat -d -t 3000 > "$OUT/android.log" 2>&1 || true
exit $code
