import { spawnSync } from "node:child_process";
import { statSync } from "node:fs";
import { isAbsolute } from "node:path";

const signingKeys = [
  "GYMLIC_ANDROID_KEYSTORE",
  "GYMLIC_ANDROID_STORE_PASSWORD",
  "GYMLIC_ANDROID_KEY_ALIAS",
  "GYMLIC_ANDROID_KEY_PASSWORD",
];

const args = process.argv.slice(2);
const unsigned = args.length === 1 && args[0] === "--unsigned";
if (args.length && !unsigned) throw new Error("Usage: npm run android:release -- [--unsigned]");

const env = { ...process.env, NEXT_PUBLIC_API_URL: "https://api.gymlic-panel.ir" };
if (unsigned) {
  for (const key of signingKeys) delete env[key];
} else {
  const missing = signingKeys.filter(key => !env[key]?.trim());
  if (missing.length) throw new Error(`Required signing settings: ${missing.join(", ")}`);
  if (!isAbsolute(env.GYMLIC_ANDROID_KEYSTORE) || !statSync(env.GYMLIC_ANDROID_KEYSTORE, { throwIfNoEntry: false })?.isFile()) {
    throw new Error("Set GYMLIC_ANDROID_KEYSTORE to the absolute path of your store keystore.");
  }
}

const windows = process.platform === "win32";
function run(command, args) {
  const result = spawnSync(command, args, { env, stdio: "inherit", shell: windows });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run("npm", ["run", "android:sync"]);
run(windows ? "android\\gradlew.bat" : "./android/gradlew", ["-p", "android", ":app:bundleRelease", ":app:assembleRelease"]);
console.log(unsigned
  ? "Unsigned AAB and APK created under android/app/build/outputs for verification."
  : "Signed AAB and APK created under android/app/build/outputs.");
