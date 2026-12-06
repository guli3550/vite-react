// Generates every Android launcher icon resource from public/guli-logo.png and
// removes whatever launcher resources `cap add android` created (default Capacitor
// icon, vector foreground/background). Run after `npx cap add android`.
import fs from 'node:fs/promises';
import path from 'node:path';
import { DENSITIES, LEGACY_DP, ADAPTIVE_DP, loadSource, renderLegacy, renderRound, renderForeground } from './lib/android-icons.mjs';

const RES = 'android/app/src/main/res';

async function exists(p) {
  try { await fs.access(p); return true; } catch { return false; }
}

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
  if (!(await exists(RES))) throw new Error(`${RES} not found: run "npx cap add android" first`);
  const src = await loadSource();
  console.log(`Source: public/guli-logo.png ${src.width}x${src.height}, adaptive background ${src.bg}`);

  const removed = await removeLauncherResources();
  console.log(`Removed ${removed.length} existing launcher resources:`, removed.join(', '));

  for (const [density, scale] of Object.entries(DENSITIES)) {
    const dir = path.join(RES, `mipmap-${density}`);
    await fs.mkdir(dir, { recursive: true });
    const legacy = Math.round(LEGACY_DP * scale);
    const adaptive = Math.round(ADAPTIVE_DP * scale);
    await fs.writeFile(path.join(dir, 'ic_launcher.png'), await renderLegacy(src, legacy));
    await fs.writeFile(path.join(dir, 'ic_launcher_round.png'), await renderRound(src, legacy));
    await fs.writeFile(path.join(dir, 'ic_launcher_foreground.png'), await renderForeground(src, adaptive));
    console.log(`mipmap-${density}: legacy ${legacy}px, adaptive foreground ${adaptive}px`);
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
  console.log('AndroidManifest.xml icon/roundIcon references OK');
}

main().catch((error) => {
  console.error('::error::' + (error?.message || error));
  process.exit(1);
});
