import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { buildApp, packApp, readManifest } from '../tools/bundle.mjs';

const manifest = {
  id: 'example', name: 'Example', description: '', version: '1.0.0', runtime: 2,
  author: { name: 'Example author', url: 'https://github.com/example' },
  icon: 'Progman1',
  categories: ['Utility'],
};

test('the archive preserves the manifest and is reproducible', async context => {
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

test('the manifest requires distinct application categories', async context => {
  const root = await mkdtemp(join(tmpdir(), 'cld-app-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  for (const categories of [undefined, [], ['Unknown'], ['Utility', 'Utility']]) {
    await writeFile(join(root, 'manifest.json'), JSON.stringify({ ...manifest, categories }));
    await assert.rejects(readManifest(root), /categories/);
  }
});

test('optional coauthors use the author profile format and are preserved in packages', async context => {
  const root = await mkdtemp(join(tmpdir(), 'cld-credits-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  const path = join(root, 'manifest.json');
  const coauthors = [{ name: 'Another author', url: 'https://github.com/contributor' }];
  const withCredits = { ...manifest, coauthors, icon: 'Winmine1' };
  await writeFile(path, JSON.stringify(withCredits));
  await writeFile(join(root, 'index.html'), '<!doctype html>');
  const archive = await packApp(root, join(root, 'app.zip'));
  assert.deepEqual(JSON.parse(strFromU8(unzipSync(await readFile(archive.file))['manifest.json'])).coauthors, coauthors);
  for (const invalid of [[], { ...coauthors[0] }, [null], [{ name: 'Invalid', url: 'https://github.com/' }]]) {
    await writeFile(path, JSON.stringify({ ...withCredits, coauthors: invalid }));
    await assert.rejects(readManifest(root));
  }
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
  await writeFile(path, JSON.stringify({ ...manifest, icon: undefined }));
  await assert.rejects(readManifest(root), /React95 icon name/);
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

test('a web shortcut uses a standalone HTTPS address and no document permission', async context => {
  const root = await mkdtemp(join(tmpdir(), 'cld-app-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  const path = join(root, 'manifest.json');
  const shortcut = { ...manifest, webUrl: 'https://example.org/game/', icon: 'icons/favicon.png' };
  await writeFile(path, JSON.stringify(shortcut));
  assert.deepEqual(await readManifest(root), shortcut);
  for (const fields of [{ webUrl: 'http://example.org/' }, { permissions: ['documents'] },
    { icon: 'data:image/png;base64,iVBORw0KGgo=' }, { icon: '../outside.png' }, { icon: '/favicon.png' }]) {
    await writeFile(path, JSON.stringify({ ...shortcut, ...fields }));
    await assert.rejects(readManifest(root));
  }
});

test('named app icons are packaged from React95', async context => {
  const root = await mkdtemp(join(tmpdir(), 'cld-app-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, 'index.html'), '<title>Example</title>');
  await writeFile(join(root, 'manifest.json'), JSON.stringify({ ...manifest, icon: 'Winmine1' }));
  const release = await packApp(root, root + '.zip');
  context.after(() => rm(release.file));
  const bundle = unzipSync(await readFile(release.file));
  assert.equal(JSON.parse(strFromU8(bundle['manifest.json'])).icon, 'Winmine1');
  assert.match(strFromU8(bundle['react95-icons/Winmine1.svg']), /^<svg /);
});

test('build resolves PNG icons relative to the manifest', async context => {
  const root = await mkdtemp(join(tmpdir(), 'cld-app-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  const source = join(root, 'app');
  const output = join(root, 'dist');
  const icon = 'icons/app.png';
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jfssAAAAASUVORK5CYII=', 'base64');
  await mkdir(join(source, 'public', 'icons'), { recursive: true });
  await writeFile(join(source, 'index.html'), '<title>Example</title>');
  await writeFile(join(source, 'manifest.json'), JSON.stringify({ ...manifest, icon }));
  await writeFile(join(source, 'public', icon), Buffer.concat([png, Buffer.from([1])]));
  await assert.rejects(buildApp(source, output), { code: 'ENOENT' });

  await mkdir(join(source, 'icons'));
  await writeFile(join(source, icon), png);
  await buildApp(source, output);
  assert.deepEqual(await readFile(join(output, icon)), png);
  const release = await packApp(output, join(root, 'app.zip'));
  const bundle = unzipSync(await readFile(release.file));
  assert.equal(JSON.parse(strFromU8(bundle['manifest.json'])).icon, icon);
  assert.deepEqual(Buffer.from(bundle[icon]), png);
});
