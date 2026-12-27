// Bundles the extension into dist/, ready for chrome://extensions > Load unpacked,
// and the same code into dist-firefox/ with Firefox's manifest.
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

/** Firefox add-on id; the desktop app allows it in its native messaging manifest. */
const GECKO_ID = 'bedside@debojitsaha.github.io';

rmSync('dist', { recursive: true, force: true });
rmSync('dist-firefox', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });
await build({
  entryPoints: ['src/background.ts', 'src/content.ts', 'src/popup.ts'],
  bundle: true,
  format: 'esm',
  target: 'chrome120',
  outdir: 'dist',
  logLevel: 'info',
});
cpSync('static', 'dist', { recursive: true });

// Firefox runs the background as an event page and has no use for Chrome's key.
cpSync('dist', 'dist-firefox', { recursive: true });
const { key, minimum_chrome_version, background, ...manifest } = JSON.parse(readFileSync('static/manifest.json', 'utf8'));
manifest.background = { scripts: [background.service_worker], type: background.type };
manifest.browser_specific_settings = {
  gecko: {
    id: GECKO_ID,
    // 128 runs scripts in the page's world; 140 reads data_collection_permissions.
    strict_min_version: '140.0',
    // Nothing leaves the computer except to the user's own paired phone.
    data_collection_permissions: { required: ['none'] },
  },
};
writeFileSync('dist-firefox/manifest.json', JSON.stringify(manifest, null, 2) + '\n');
