// Copies what the phone app shares with the desktop app into docs/app (served by GitHub Pages and packed into the Android app).
// Run after changing src/shared, src/voice.js, src/ustoz.js or the mascot clips: npm run mobile:sync
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const app = path.join(root, 'docs', 'app');
const copies = [
  ['src/shared/theme.js', 'lib/theme.js'], ['src/shared/character.js', 'lib/character.js'], ['src/shared/prompt.js', 'lib/prompt.js'], ['src/shared/math-text.js', 'lib/math-text.js'],['src/shared/practice-core.js', 'lib/practice-core.js'], ['src/shared/office-core.js', 'lib/office-core.js'], ['src/shared/office-write.js', 'lib/office-write.js'], ['src/shared/memory.js', 'lib/memory.js'], ['src/shared/guard.js', 'lib/guard.js'], ['src/shared/jobs.js', 'lib/jobs.js'], ['src/shared/world.js', 'lib/world.js'],
  ['src/voice.js', 'lib/voice.js'], ['src/ustoz.js', 'lib/ustoz.js'],
  // Ustozim Nurim brand: 2D Pufak for every mood, the brand fonts and logos.
  ...['pufak', 'ustoz', 'fonts', 'brand'].flatMap(dir => fs.readdirSync(path.join(root, 'assets', dir)).filter(f => /\.(webp|woff2|svg)$/.test(f)).map(f => [`assets/${dir}/${f}`, `${dir}/${f}`])),
  // Capacitor's browser bundles (IIFE globals: capacitorExports, capacitorApp, capacitorLocalNotifications); on the web they stay idle.
  ['mobile/node_modules/@capacitor/core/dist/capacitor.js', 'lib/cap/capacitor.js'], ['mobile/node_modules/@capacitor/app/dist/plugin.js', 'lib/cap/app.js'],
  ['mobile/node_modules/@capacitor/local-notifications/dist/plugin.js', 'lib/cap/local-notifications.js']
].filter(([from]) => !from.startsWith('mobile/') || fs.existsSync(path.join(root, from))); // a fresh clone without mobile/node_modules keeps the committed copies
module.exports = { copies, app, root };
if (require.main === module) {
  for (const [from, to] of copies) { const target = path.join(app, to); fs.mkdirSync(path.dirname(target), { recursive: true }); fs.copyFileSync(path.join(root, from), target); }
  console.log(`docs/app: ${copies.length} files synced`);
}
