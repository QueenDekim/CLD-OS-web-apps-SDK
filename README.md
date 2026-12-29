# CLD/OS Web Apps SDK

Build browser applications that install from a ZIP and run from a CLD/OS host. This repository includes the SDK and the source of the public app catalog.

## Create an application

With Node.js 22 or later, run:

```sh
npx --package 'github:QueenDekim/CLD-OS-web-apps-SDK#v2.0.1' cld-app create my-app https://github.com/YOUR_USERNAME
cd my-app
npm install
npm run dev
npm run build
npm run pack
```

`dev` runs the application on loopback. CLD/OS integration is available when the built application runs inside the desktop. `pack` writes `my-app-1.0.0.zip` and prints the package size and SHA-256 digest. Keep application assets inside the project and reference them with relative URLs so the host can serve the package from its versioned path.

## Manifest

```json
{
  "id": "my-app",
  "name": "My App",
  "description": "A CLD/OS desktop application",
  "version": "1.0.0",
  "runtime": 2,
  "icon": "Progman1",
  "categories": ["Utility"],
  "author": {
    "name": "Your name",
    "url": "https://github.com/YOUR_USERNAME"
  }
}
```

Give each application a stable, lowercase ID and bump its version for each catalog release. The author name and HTTPS profile link appear in the Store. [Manifest schema](manifest.schema.json)

Use the optional `coauthors` array to credit additional contributors. Each entry takes the same `name` and HTTPS profile `url` as `author`. The Store shows these profiles alongside the main author.

Declare at least one entry in `categories`. Use the category IDs from the manifest schema, such as `Game`, `Graphics`, or `Utility`. CLD/OS groups installed apps by these categories in Programs.

Set `icon` to a PNG path relative to `manifest.json`, or to a component name from `@react95/icons` such as `Winmine1`. For `"icon": "icons/app.png"`, put the file at `icons/app.png` under the directory containing `manifest.json`. The SDK copies the PNG, up to 128 KiB, to the same relative path in the package. It renders named React95 icons into a package asset. CLD/OS displays the icon in the Store and in the desktop after installation.

For a shortcut to a site that allows framing, set `webUrl` to its HTTPS address and keep `index.html` as a fallback for older desktops. CLD/OS 1.15.5 and later open the address in a desktop window. The site runs on its own origin and the shortcut cannot request document permissions.

Set `"permissions": ["documents"]` to request access to the CLD/OS file picker. The desktop checks this declaration in the installed package's verified manifest. The user selects a file in Explorer.

- Use `documentRequest({ action: 'open' })` or `documentRequest({ action: 'save', name, contents })` for documents up to 4 MiB.
- Use `documentRequest({ action: 'open', format: 'media' })` for audio and video. When `useShell().canOpenMedia` is true, the shell streams the selected file through the app’s private message port. The SDK buffers it as a Blob and returns a window-local `result.media.url` suitable for media elements, seeking and range reads. Playback starts after the transfer. Never persist this URL. A replacement, window close or session lock invalidates it. Rebuild older packages with SDK 2.0.4 or newer.
- For incremental reads, use `documentRequest({ action: 'open', format: 'media', stream: true })`. Read `result.stream` as a single-use `ReadableStream<Uint8Array>` and use `result.type` for its MIME type. This mode skips URL creation. Cancel the reader when done. Browsers without transferable streams buffer the file before delivery.
- Set `"mediaHandler": true` alongside the document permission to register an installed app as a player. The first installed handler serves as the default. Subscribe to `useShell().mediaFile` to receive a file opened in Explorer or restored with the app window.

## Integrate with CLD/OS

```tsx
import { useAppState, useShell } from '@cld-os/web-apps-sdk';
import { Button } from '@react95/core/Button';

export function App() {
  const { t } = useShell();
  const [count, setCount] = useAppState('count', 0);

  return <Button onClick={() => setCount(count + 1)}>
    {t('Нажатия', 'Clicks')} {count}
  </Button>;
}
```

- `useShell()` provides language, theme, audio settings, the signed-in player profile and document picker requests.
- `useAppState(key, initial)` reads and writes JSON state for the current desktop window.
- `listenToShell()` and `postToShell()` expose the desktop message channel for integrations such as media playback. Use the `@cld-os/web-apps-sdk/bridge` entry point to import these functions without the SDK stylesheet.
- `FileBar`, `DiscardDialog` and `useFollowTail()` provide common document commands, unsaved-change confirmation and live log scrolling.
- `useHostRequest()` supports capabilities that the desktop grants to specific administration apps. Access is checked by the host.

See [Calculator](apps/calculator), [Notepad](apps/notepad) and [Media Player](apps/media-player) for complete examples.

[3-4-Go!](apps/three-four-go) shows how a port can use the SDK to store game settings and personal records.

[Yandex.Music ’95](apps/yandex-music-95) uses the layout of [Spotify ’95, the MIT-licensed Swift95 example](https://github.com/DimaMishchenko/swift95/tree/main/Examples/Spotify95) by Dima Mishchenko and the Swift95 contributors. The React app connects to Yandex Music through the CLD/OS Python backend.

## Build the catalog apps

```sh
npm ci
npm run check
npm test
npm run build:apps -- calculator notepad
```

Build outputs go to `build/<app-id>`. Omit the IDs to build every application in the checkout. Internet Radio accepts a public Radio Browser JSON export through `CLD_RADIO_DATA`. Its build can also retrieve a snapshot from Radio Browser. [Catalog build](tools/build-apps.mjs)

## Submit an app to the Store

Add your application under `apps/<id>`, including its manifest and source files. Open a pull request against `main`. For an update, increment the manifest version in the same PR. GitHub builds the catalog apps for review. After the PR merges, the Store publisher builds new or updated packages from `main` and makes them available to install.
