import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, realpath, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { zipSync } from 'fflate';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build, createServer } from 'vite';

const iconName = /^[A-Z][A-Za-z0-9]{0,63}$/;
const iconPath = /^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-][A-Za-z0-9_.-]*\.png$/;
const pngSignature = Buffer.from('89504e470d0a1a0a', 'hex');
const maxIconBytes = 128 * 1024;
const categories = new Set([
  'AudioVideo', 'Development', 'Education', 'Game', 'Graphics', 'HealthFitness',
  'Network', 'Office', 'Science', 'Settings', 'System', 'Utility',
]);

async function renderIcon(name) {
  const module = await import(`@react95/icons/${name}`).catch(error => {
    throw new Error(`Unknown React95 icon: ${name}`, { cause: error });
  });
  const svg = renderToStaticMarkup(createElement(module[name]));
  if (!svg.startsWith('<svg ') || Buffer.byteLength(svg) > maxIconBytes) throw new Error(`Invalid React95 icon: ${name}`);
  return svg;
}

function verifyPng(bytes, path) {
  if (!bytes || bytes.length > maxIconBytes || !bytes.subarray(0, 8).equals(pngSignature))
    throw new Error(`Expected a PNG icon up to 128 KiB at ${path}`);
}

async function readSourceIcon(directory, path) {
  const root = await realpath(directory);
  const source = await realpath(join(root, path));
  const within = relative(root, source);
  if (within === '..' || within.startsWith(`..${sep}`) || isAbsolute(within))
    throw new Error(`Icon must be inside the manifest directory: ${path}`);
  const info = await lstat(source);
  if (!info.isFile() || info.size > maxIconBytes) throw new Error(`Expected a PNG icon up to 128 KiB at ${path}`);
  const bytes = await readFile(source);
  verifyPng(bytes, path);
  return bytes;
}

function validateProfile(profile) {
  if (!profile || typeof profile.name !== 'string' || !profile.name.trim() || profile.name.length > 100
    || /[\u0000-\u001f]/.test(profile.name) || typeof profile.url !== 'string' || profile.url.length > 512
    || !profile.url.startsWith('https://') || /[\s\\\x00-\x1f]/.test(profile.url))
    throw new Error('Set a credit name and an HTTPS profile URL');
  const url = new URL(profile.url);
  if (!url.hostname || url.username || url.password || url.search || url.hash || url.pathname === '/' || url.port === '0')
    throw new Error('Use an HTTPS profile URL without credentials, query or fragment');
}

export async function readManifest(directory) {
  const app = JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8'));
  if (!app || app.runtime !== 2 || typeof app.id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,62}$/.test(app.id)
    || typeof app.version !== 'string' || !/^\d{1,6}(\.\d{1,6}){2}$/.test(app.version)
    || typeof app.name !== 'string' || !app.name.trim() || app.name.length > 100
    || typeof app.description !== 'string' || app.description.length > 500) {
    throw new Error('Invalid runtime-2 app manifest');
  }
  const { author, coauthors, permissions } = app;
  if (!Array.isArray(app.categories) || !app.categories.length
    || new Set(app.categories).size !== app.categories.length || app.categories.some(value => !categories.has(value)))
    throw new Error('Declare one or more distinct application categories');
  validateProfile(author);
  if (coauthors !== undefined) {
    if (!Array.isArray(coauthors) || !coauthors.length || coauthors.length > 16)
      throw new Error('Declare 1 to 16 coauthors or omit the field');
    coauthors.forEach(validateProfile);
  }
  if (permissions !== undefined && (!Array.isArray(permissions) || permissions.length > 1
    || permissions.some(value => value !== 'documents'))) throw new Error('Unknown or duplicate app permission');
  if ('mediaHandler' in app && (app.mediaHandler !== true || !permissions?.includes('documents')))
    throw new Error('A media handler requires document permission');
  if (typeof app.icon !== 'string' || app.icon.length > 255 || (!iconName.test(app.icon) && !iconPath.test(app.icon)))
    throw new Error('Use a PNG path relative to the manifest or a React95 icon name');
  if ('webUrl' in app) {
    if (typeof app.webUrl !== 'string' || !app.webUrl.startsWith('https://') || app.webUrl.length > 512
      || /[\s\\\x00-\x1f]/.test(app.webUrl) || permissions?.length) throw new Error('Invalid HTTPS web shortcut');
    const target = new URL(app.webUrl);
    if (target.username || target.password || target.port === '0') throw new Error('Invalid HTTPS web shortcut');
  }
  return app;
}

const viteOptions = root => ({
  configFile: false, root, base: './', resolve: { dedupe: ['react', 'react-dom'] },
});

export async function developApp(directory) {
  await readManifest(directory);
  const server = await createServer({ ...viteOptions(directory), server: { host: '127.0.0.1' } });
  await server.listen();
  server.printUrls();
}

export async function buildApp(directory, output) {
  const app = await readManifest(directory);
  const rel = relative(output, directory);
  if (!rel || (!isAbsolute(rel) && !rel.startsWith('..'))) throw new Error('Use a build directory separate from source files');
  const pages = (await readdir(directory, { withFileTypes: true }))
    .filter(entry => entry.isFile() && entry.name.endsWith('.html')).map(entry => join(directory, entry.name));
  if (!pages.includes(join(directory, 'index.html'))) throw new Error('Expected index.html');
  const namedIcon = iconName.test(app.icon);
  const icon = namedIcon ? await renderIcon(app.icon) : await readSourceIcon(directory, app.icon);
  const iconTarget = join(output, namedIcon ? `react95-icons/${app.icon}.svg` : app.icon);
  await build({ ...viteOptions(directory), build: { outDir: output, emptyOutDir: true, rollupOptions: {
    input: pages, treeshake: { moduleSideEffects: id => !id.replaceAll('\\', '/').includes('/node_modules/@react95/icons/esm/') },
  } } });
  await mkdir(dirname(iconTarget), { recursive: true });
  await writeFile(iconTarget, icon);
  await writeFile(join(output, 'manifest.json'), JSON.stringify(app, null, 2) + '\n');
}

export async function packApp(directory, output) {
  const app = await readManifest(directory);
  const entry = await lstat(join(directory, 'index.html'));
  if (!entry.isFile()) throw new Error('Expected an index.html');
  const files = Object.create(null);
  let expanded = 0;
  let count = 0;
  async function collect(folder, prefix) {
    for (const item of (await readdir(folder, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
      if (item.name.startsWith('.') || item.name.includes('\\')) throw new Error('Invalid package path: ' + item.name);
      const path = join(folder, item.name);
      if (item.isDirectory()) await collect(path, prefix + item.name + '/');
      else if (item.isFile()) {
        expanded += (await lstat(path)).size;
        if (++count > 4096 || expanded > 256 * 1024 * 1024) throw new Error('Package exceeds expanded size or file limit');
        files[prefix + item.name] = await readFile(path);
      } else throw new Error('Unsupported package entry: ' + item.name);
    }
  }
  await collect(directory, '');
  if (iconName.test(app.icon)) {
    const path = `react95-icons/${app.icon}.svg`;
    const rendered = Buffer.from(await renderIcon(app.icon));
    if (!files[path] && ++count > 4096) throw new Error('Package exceeds file limit');
    if (expanded - (files[path]?.length ?? 0) + rendered.length > 256 * 1024 * 1024)
      throw new Error('Package exceeds expanded size limit');
    files[path] = rendered;
  } else {
    verifyPng(files[app.icon], app.icon);
  }
  const archive = zipSync(files, { level: 6, mtime: new Date(1980, 0, 1) });
  if (archive.length > 128 * 1024 * 1024) throw new Error('Archive exceeds 128 MiB');
  const target = resolve(output || `${app.id}-${app.version}.zip`);
  await writeFile(target, archive, { flag: 'wx' });
  return { ...app, file: target, bytes: archive.length, sha256: createHash('sha256').update(archive).digest('hex') };
}
