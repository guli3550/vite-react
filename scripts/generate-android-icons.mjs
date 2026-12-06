// Generates every Android launcher icon resource from public/guli-logo.png and
// removes whatever launcher resources `cap add android` created (default Capacitor
// icon, vector foreground/background). Runs automatically after every `cap sync`
// through the "capacitor:sync:after" hook in package.json, so no other step can
// leave an old icon behind. Safe to run repeatedly.
import fs from 'node:fs/promises';
import path from 'node:path';

const RES = 'android/app/src/main/res';

async function exists(p) {
  try { await fs.access(p); return true; } catch { return false; }
}

// The hook also fires inside `cap add` (before sharp is installed in CI) and on
// machines without the Android platform. Skip quietly there; the final sync
// regenerates everything.
if (!(await exists(RES))) {
  console.log(`[guli-icons] ${RES} not present yet; skipping`);
  process.exit(0);
}
let lib;
try {
  lib = await import('./lib/android-icons.mjs');
} catch (error) {
  if (process.env.GULI_ICONS_REQUIRED === '1') {
    console.error('::error::sharp is required to generate launcher icons: ' + (error?.message || error));
    process.exit(1);
  }
  console.log('[guli-icons] sharp is not installed yet; skipping (run again after installing sharp)');
  process.exit(0);
}
const { DENSITIES, LEGACY_DP, ADAPTIVE_DP, loadSource, renderLegacy, renderRound, renderForeground } = lib;

async function removeLauncherResources() {
  const removed = [];
  for (const dir of await fs.readdir(RES)) {
    const full = path.join(RES, dir);
    const isMipmap = dir.startsWith('mipmap');
    const isDrawable = dir.startsWith('drawable');
    const isValues = dir === 'values';
    if (!isMipmap && !isDrawable && !isValues) continue;
    for (const file of await fs.readdir(full)) {
      if (!file.startsWith('ic_launcher')) continue;
      await fs.rm(path.join(full, file), { force: true });
      removed.push(path.join(dir, file));
    }
  }
  return removed;
}

const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
`;

async function main() {
  const src = await loadSource();
  console.log(`[guli-icons] Source: public/guli-logo.png ${src.width}x${src.height}, adaptive background ${src.bg}`);

  const removed = await removeLauncherResources();
  console.log(`[guli-icons] Removed ${removed.length} existing launcher resources: ${removed.join(', ')}`);

  for (const [density, scale] of Object.entries(DENSITIES)) {
    const dir = path.join(RES, `mipmap-${density}`);
    await fs.mkdir(dir, { recursive: true });
    const legacy = Math.round(LEGACY_DP * scale);
    const adaptive = Math.round(ADAPTIVE_DP * scale);
    await fs.writeFile(path.join(dir, 'ic_launcher.png'), await renderLegacy(src, legacy));
    await fs.writeFile(path.join(dir, 'ic_launcher_round.png'), await renderRound(src, legacy));
    await fs.writeFile(path.join(dir, 'ic_launcher_foreground.png'), await renderForeground(src, adaptive));
    console.log(`[guli-icons] mipmap-${density}: legacy ${legacy}px, adaptive foreground ${adaptive}px`);
  }

  const anydpi = path.join(RES, 'mipmap-anydpi-v26');
  await fs.mkdir(anydpi, { recursive: true });
  await fs.writeFile(path.join(anydpi, 'ic_launcher.xml'), adaptiveXml);
  await fs.writeFile(path.join(anydpi, 'ic_launcher_round.xml'), adaptiveXml);

  await fs.mkdir(path.join(RES, 'values'), { recursive: true });
  await fs.writeFile(
    path.join(RES, 'values', 'ic_launcher_background.xml'),
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${src.bg}</color>\n</resources>\n`
  );

  const manifest = await fs.readFile('android/app/src/main/AndroidManifest.xml', 'utf8');
  if (!manifest.includes('android:icon="@mipmap/ic_launcher"') || !manifest.includes('android:roundIcon="@mipmap/ic_launcher_round"')) {
    throw new Error('AndroidManifest.xml does not reference @mipmap/ic_launcher and @mipmap/ic_launcher_round');
  }
  console.log('[guli-icons] AndroidManifest.xml icon/roundIcon references OK');
}

main().catch((error) => {
  console.error('::error::' + (error?.message || error));
  process.exit(1);
});
