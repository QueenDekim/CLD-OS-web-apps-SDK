import { copyFile, readdir, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp } from './bundle.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const apps = join(root, 'apps');
const output = resolve(process.env.CLD_APPS_OUTPUT || join(root, 'build'));
const known = (await readdir(apps, { withFileTypes: true }))
  .filter(entry => entry.isDirectory() && !entry.name.startsWith('_')).map(entry => entry.name).sort();
const selected = [...new Set(process.argv.slice(2))];
for (const id of selected.length ? selected : known) {
  if (!known.includes(id)) throw new Error('Unknown app: ' + id);
  const directory = join(output, id);
  if (id === 'three-four-go') await import('../apps/three-four-go/skies.mjs');
  await buildApp(join(apps, id), directory);
  if (id === 'doom') {
    await writeFile(join(directory, 'SOURCE.txt'),
      'DOOM by id Software\nhttps://github.com/id-Software/DOOM\n'
      + 'Browser port by Cornelius Diekmann\nhttps://github.com/diekmann/wasm-fizzbuzz/tree/main/doom\n'
      + 'wasm-doom renderer by Ilya Medvedev\nhttps://github.com/iam-medvedev/wasm-doom\n');
  }
  if (id === 'internet-radio') {
    if (process.env.CLD_RADIO_SNAPSHOT) {
      await copyFile(resolve(process.env.CLD_RADIO_SNAPSHOT), join(directory, 'stations.json'));
    } else {
      const result = spawnSync(process.platform === 'win32' ? 'python' : 'python3', [
        join(root, 'tools', 'pack-radio.py'), join(directory, 'stations.json'),
        resolve(process.env.CLD_RADIO_DATA || join(root, 'build', 'radio-browser.json')),
      ], { stdio: 'inherit' });
      if (result.error || result.status) throw result.error || new Error('Could not package the radio catalog');
    }
  }
}
