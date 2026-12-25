import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { zipSync, strToU8 } from 'fflate';

const read = file => readFile(file, 'utf8');
const manifest = JSON.parse(await read('manifest.json'));
if (manifest.version !== JSON.parse(await read('package.json')).version) {
  throw new Error('Package and plugin versions differ');
}
// Installed copies look here for new versions.
const [update] = JSON.parse(await read('updates.json')).addons[manifest.applications.zotero.id].updates;
if (update.version !== manifest.version || !update.update_link.endsWith(`/v${manifest.version}/ink-rescue-${manifest.version}.xpi`)) {
  throw new Error('updates.json does not offer this version');
}
const { outputFiles } = await build({
  entryPoints: ['src/plugin.js'], bundle: true, write: false,
  format: 'iife', globalName: 'InkRescue', target: 'firefox140',
  footer: { js: `
function startup(data) { return InkRescue.startup(data); }
function shutdown() { InkRescue.shutdown(); }
function install() {}
function uninstall() {}
function onMainWindowLoad(data) { InkRescue.onMainWindowLoad(data); }
function onMainWindowUnload() {}` },
});
const licenses = ['pdf-lib/LICENSE.md', '@pdf-lib/standard-fonts/LICENSE.md',
  '@pdf-lib/upng/LICENSE', 'pako/LICENSE', 'tslib/CopyrightNotice.txt', 'tslib/LICENSE.txt'];
const notices = await Promise.all(licenses.map(async path => path + '\n' + await read('node_modules/' + path)));
const bytes = zipSync({
  'manifest.json': strToU8(JSON.stringify(manifest, null, 2)),
  'bootstrap.js': outputFiles[0].contents,
  'icon.svg': strToU8(await read('icon.svg')),
  'sample.pdf': new Uint8Array(await readFile('output/pdf/field-notes.pdf')),
  'LICENSE': strToU8(await read('LICENSE')),
  'THIRD-PARTY.txt': strToU8(notices.join('\n\n')),
}, { mtime: new Date(2026, 0, 1) });
await mkdir('dist', { recursive: true });
const out = 'dist/ink-rescue-' + manifest.version + '.xpi';
await writeFile(out, bytes);
console.log(out);
