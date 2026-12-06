// Inspects the SIGNED APK and fails when the launcher icon is not the GULI logo.
// Usage: node scripts/verify-apk-icons.mjs <apk> <aapt2> <versionName> <versionCode>
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { DENSITIES, LEGACY_DP, ADAPTIVE_DP, loadSource, renderLegacy, renderRound, renderForeground, meanAbsDiff } from './lib/android-icons.mjs';

const [apk, aapt2, versionName, versionCode] = process.argv.slice(2);
const MAX_DIFF = 3;
const lines = [];
let failed = false;

function log(msg) { console.log(msg); lines.push(msg); }
function fail(msg) { failed = true; console.log('::error::' + msg); lines.push('FAIL: ' + msg); }
function run(cmd, args, opts = {}) { return execFileSync(cmd, args, { maxBuffer: 64 * 1024 * 1024, ...opts }); }

const entries = run('unzip', ['-Z1', apk]).toString('utf8').split('\n').filter(Boolean);
const badging = run(aapt2, ['dump', 'badging', apk]).toString('utf8');

const pkgLine = badging.split('\n').find((l) => l.startsWith('package:')) || '';
log(pkgLine);
if (!pkgLine.includes("name='uz.gulii.market'")) fail('package name is not uz.gulii.market');
if (!pkgLine.includes(`versionName='${versionName}'`)) fail(`versionName is not ${versionName}`);
if (!pkgLine.includes(`versionCode='${versionCode}'`)) fail(`versionCode is not ${versionCode}`);

const appLine = badging.split('\n').find((l) => l.startsWith('application:')) || '';
log(appLine);
if (!/ic_launcher\.(xml|png)/.test(appLine)) fail('application icon does not point at ic_launcher');

const forbidden = entries.filter((e) => /guli-launcher-maskable|(^|\/)logo\.svg$/i.test(e) || /^res\/drawable[^/]*\/ic_launcher_(foreground|background)\.xml$/.test(e));
if (forbidden.length) fail('legacy/default icon files still inside APK: ' + forbidden.join(', '));

const src = await loadSource();
log(`Reference: public/guli-logo.png ${src.width}x${src.height}, background ${src.bg}`);

for (const name of ['ic_launcher', 'ic_launcher_round']) {
  const xml = entries.find((e) => new RegExp(`^res/mipmap-anydpi(-v\\d+)?/${name}\\.xml$`).test(e));
  if (!xml) { fail(`adaptive ${name}.xml missing in APK`); continue; }
  const tree = run(aapt2, ['dump', 'xmltree', '--file', xml, apk]).toString('utf8');
  if (!/adaptive-icon/.test(tree) || !/foreground/.test(tree) || !/background/.test(tree)) fail(`${xml} is not a valid adaptive icon`);
  else log(`OK ${xml}`);
}

const targets = [
  ['ic_launcher', LEGACY_DP, renderLegacy],
  ['ic_launcher_round', LEGACY_DP, renderRound],
  ['ic_launcher_foreground', ADAPTIVE_DP, renderForeground],
];
for (const [density, scale] of Object.entries(DENSITIES)) {
  for (const [name, dp, render] of targets) {
    const re = new RegExp(`^res/mipmap-${density}(-v\\d+)?/${name}\\.png$`);
    const matches = entries.filter((e) => re.test(e));
    if (matches.length !== 1) { fail(`expected exactly one ${name}.png in mipmap-${density}, found ${matches.length}`); continue; }
    const actual = run('unzip', ['-p', apk, matches[0]]);
    const expected = await render(src, Math.round(dp * scale));
    const diff = await meanAbsDiff(actual, expected);
    if (diff > MAX_DIFF) fail(`${matches[0]} does not match the GULI logo (mean diff ${diff.toFixed(2)})`);
    else log(`OK ${matches[0]} (mean diff ${diff.toFixed(2)})`);
  }
}

fs.writeFileSync('apk-icon-report.txt', lines.join('\n') + '\n');
if (failed) process.exit(1);
log('APK launcher icon verification PASSED');
