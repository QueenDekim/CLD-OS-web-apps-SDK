import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { packApp, readManifest } from '../tools/bundle.mjs';

const manifest = {
  id: 'example', name: 'Example', description: '', version: '1.0.0', runtime: 2,
  author: { name: 'Example author', url: 'https://github.com/example' },
};

test('the archive preserves the author and is reproducible', async context => {
  const root = await mkdtemp(join(tmpdir(), 'cld-app-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, 'index.html'), '<title>Example</title>');
  await writeFile(join(root, 'manifest.json'), JSON.stringify(manifest));
  const first = await packApp(root, root + '-first.zip');
  context.after(() => rm(first.file));
  const second = await packApp(root, root + '-second.zip');
  context.after(() => rm(second.file));
  const zip = await readFile(first.file);
  assert.equal(first.sha256, createHash('sha256').update(zip).digest('hex'));
  assert.equal(first.sha256, second.sha256);
  assert.deepEqual(JSON.parse(strFromU8(unzipSync(zip)['manifest.json'])), manifest);
});

test('the manifest rejects unsafe links and unknown permissions', async context => {
  const root = await mkdtemp(join(tmpdir(), 'cld-app-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  const path = join(root, 'manifest.json');
  for (const url of ['javascript:alert(0)', 'https://user@github.com/example', 'https://github.com/']) {
    await writeFile(path, JSON.stringify({ ...manifest, author: { ...manifest.author, url } }));
    await assert.rejects(readManifest(root), /HTTPS profile/);
  }
  await writeFile(path, JSON.stringify({ ...manifest, permissions: ['admin'] }));
  await assert.rejects(readManifest(root), /permission/);
});

test('a media handler declares document permission', async context => {
  const root = await mkdtemp(join(tmpdir(), 'cld-app-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  const path = join(root, 'manifest.json');
  await writeFile(path, JSON.stringify({ ...manifest, mediaHandler: true }));
  await assert.rejects(readManifest(root), /document permission/);
  const player = { ...manifest, permissions: ['documents'], mediaHandler: true };
  await writeFile(path, JSON.stringify(player));
  assert.deepEqual(await readManifest(root), player);
});
