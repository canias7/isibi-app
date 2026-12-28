#!/usr/bin/env bash
# The trial run on an iPhone simulator, on a GitHub Mac (build-mobile.yml, "trial"). From coder/mobile, after `npm ci`.
# $1: the folder for the pictures, the video and the report. No secret is used and nothing is sent anywhere.
set -euo pipefail
OUT="$1"; WORK="$(mktemp -d "${RUNNER_TEMP:-/tmp}/trial-iphone.XXXXXX")"; mkdir -p "$OUT"
# The hands: Apple's own test tool behind a small web door on this machine (WebDriverAgent). One exact version, its file checked before it is opened.
WDA=appium-webdriveragent@17.2.4
WDA_SUM="sha512-arEI+SW5ByF57xuQhWsbfkrem+2auI7LDGum1iidRJ7QGfhieaESx9jfFrYfr58iElNZuNsyDBjB2WFy4GwVbQ=="

echo "::group::Pick and start the iPhone"
# (The newest iOS this Xcode builds for, on a plain iPhone; made new, so nothing of an earlier one is left in it.)
SDK="$(xcrun --sdk iphonesimulator --show-sdk-version)"
UDID="$(node trial/pick-iphone.mjs "$SDK")"
defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false
xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" -b
trap 'kill "${HANDS:-}" 2> /dev/null || true; xcrun simctl shutdown "$UDID" > /dev/null 2>&1 || true; xcrun simctl delete "$UDID" > /dev/null 2>&1 || true' EXIT
# (The keyboard's first-time tips would lie over the keys.)
for d in com.apple.keyboard.preferences com.apple.Preferences; do xcrun simctl spawn "$UDID" defaults write "$d" DidShowContinuousPathIntroduction -bool true || true; done
xcrun simctl status_bar "$UDID" override --time 9:41 --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularBars 4 || true
echo "::endgroup::"

echo "::group::Build the trial copy of the app"
node trial/copy.mjs "$WORK/app"
(cd "$WORK/app" && npx cap sync ios)
xcodebuild -project "$WORK/app/ios/App/App.xcodeproj" -scheme App -configuration Debug -sdk iphonesimulator \
  -destination "id=$UDID" -derivedDataPath "$WORK/build" CODE_SIGNING_ALLOWED=NO build | tail -n 15
xcrun simctl install "$UDID" "$WORK/build/Build/Products/Debug-iphonesimulator/App.app"
echo "::endgroup::"

echo "::group::Build the hands"
mkdir -p "$WORK/wda"
(cd "$WORK/wda" && npm pack "$WDA" --silent > name.txt && tar -tzf "$(cat name.txt)" > /dev/null)
TGZ="$WORK/wda/$(cat "$WORK/wda/name.txt")"
[ "sha512-$(openssl dgst -sha512 -binary "$TGZ" | openssl base64 -A)" = "$WDA_SUM" ] || { echo "::error::The file of $WDA is not the one that was checked."; exit 1; }
tar -xzf "$TGZ" -C "$WORK/wda"
xcodebuild build-for-testing -project "$WORK/wda/package/WebDriverAgent.xcodeproj" -scheme WebDriverAgentRunner \
  -destination "id=$UDID" -derivedDataPath "$WORK/hands" | tail -n 15
echo "::endgroup::"

USE_PORT=8100 USE_IP=127.0.0.1 xcodebuild test-without-building -project "$WORK/wda/package/WebDriverAgent.xcodeproj" \
  -scheme WebDriverAgentRunner -destination "id=$UDID" -derivedDataPath "$WORK/hands" > "$OUT/hands.log" 2>&1 &
HANDS=$!
for i in $(seq 1 120); do curl -fs -m 5 http://127.0.0.1:8100/status > /dev/null && break; kill -0 "$HANDS" || { tail -n 40 "$OUT/hands.log"; echo "::error::The hands stopped."; exit 1; }; sleep 2; done
curl -fs -m 10 http://127.0.0.1:8100/status > /dev/null || { tail -n 40 "$OUT/hands.log"; echo "::error::The hands did not start."; exit 1; }

code=0; node trial/run.mjs iphone --udid="$UDID" --out="$OUT" || code=$?
exit $code
