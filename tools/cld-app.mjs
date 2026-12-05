#!/usr/bin/env node
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { buildApp, developApp, packApp, readManifest } from './bundle.mjs';

async function main() {
  const [command, argument, option, authorName] = process.argv.slice(2);
  const directory = resolve(argument || '.');
  switch (command) {
    case 'create': {
      if (!argument || !option) throw new Error('Usage: cld-app create DIRECTORY HTTPS_AUTHOR_PROFILE [AUTHOR_NAME]');
      const id = basename(directory);
      const version = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version;
      const app = { id, name: id, description: '', version: '1.0.0', runtime: 2, icon: 'Progman1', categories: ['Utility'],
        author: { name: authorName || new URL(option).pathname.split('/').filter(Boolean).at(-1), url: option } };
      await mkdir(directory);
      await writeFile(join(directory, 'manifest.json'), JSON.stringify(app, null, 2) + '\n');
      await readManifest(directory);
      for (const file of ['index.html', 'app.tsx', 'tsconfig.json']) {
        await copyFile(new URL('template/' + file, import.meta.url), join(directory, file));
      }
      const project = { name: id, private: true, type: 'module', scripts: {
        dev: 'cld-app dev', build: 'tsc --noEmit && cld-app build', pack: 'cld-app pack dist',
      }, dependencies: { '@cld-os/web-apps-sdk': `github:QueenDekim/CLD-OS-web-apps-SDK#v${version}`,
        react: '18.3.1', 'react-dom': '18.3.1', '@react95/core': '10.4.8' },
      devDependencies: { '@types/react': '18.3.28', '@types/react-dom': '18.3.7', typescript: '5.9.3' } };
      await writeFile(join(directory, 'package.json'), JSON.stringify(project, null, 2) + '\n');
      break;
    }
    case 'validate': console.log(JSON.stringify(await readManifest(directory))); break;
    case 'dev': await developApp(directory); break;
    case 'build': await buildApp(directory, option ? resolve(option) : join(directory, 'dist')); break;
    case 'pack': console.log(JSON.stringify(await packApp(directory, option), null, 2)); break;
    case undefined:
    case '--help':
      console.log('cld-app create DIRECTORY HTTPS_AUTHOR_PROFILE [AUTHOR_NAME]\ncld-app dev [DIRECTORY]\ncld-app validate [DIRECTORY]\ncld-app build [DIRECTORY] [OUTPUT]\ncld-app pack [BUILD_DIRECTORY] [ARCHIVE]');
      break;
    default: throw new Error('Run cld-app --help for available commands');
  }
}

await main().catch(error => { console.error(error.message); process.exitCode = 1; });
