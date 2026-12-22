import fs from "node:fs/promises";

const manifestPath = "android/app/src/main/AndroidManifest.xml";
let xml = await fs.readFile(manifestPath, "utf8");

const permissions = [
  '  <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
  '  <uses-permission android:name="android.permission.CAMERA" />',
  '  <uses-permission android:name="android.permission.RECORD_AUDIO" />',
  '  <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />',
  '  <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />',
];

for (const permission of permissions) {
  const name = permission.match(/android:name="([^"]+)"/)?.[1];
  if (!name) throw new Error("Invalid permission declaration");
  if (!xml.includes(`android:name="${name}"`)) {
    xml = xml.replace("<application", `${permission}\n  <application`);
  }
}

if (!xml.includes("<manifest") || !xml.includes("<application")) {
  throw new Error("Unexpected generated AndroidManifest.xml structure");
}

await fs.writeFile(manifestPath, xml);
for (const permission of permissions) {
  const name = permission.match(/android:name="([^"]+)"/)?.[1];
  if (!xml.includes(`android:name="${name}"`)) throw new Error(`Missing Android permission: ${name}`);
}
console.log("[GULI Android permissions] Required notification, camera, microphone and location permissions are declared.");
