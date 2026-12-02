# 3-4-Go!

The CLD/OS package runs the original Mode 7 racing engine from [Playground 95](https://github.com/lassedtu/playground-95/tree/3ff485bc5cf44d6557051f8492ea5e0eb11450e7/src/programs/three-four-go). The Store edition supports four tracks, time trials and races against up to seven computer drivers. Its race settings, driver name and personal records use the CLD/OS SDK's desktop window state.

Use the arrow keys or WASD to drive. Hold Shift or Space while steering to drift. Press P to pause and F2 to restart a solo race. Touch screens have on-screen controls.

On CLD/OS 1.15.1 or later, **Race → Play Online** opens the lobby browser. Join a game by code or create a lobby and share its code. The lobby host chooses the track, number of laps and how many computer drivers can fill empty seats. **Race → Records** shows global times alongside your personal records. Online play uses the [Store race service](../../services/three-four-go).

From the SDK root, run `npm ci` and `npm run build:apps -- three-four-go`. The build verifies the pinned background layers and embeds them in the game bundle. On a fresh checkout, it downloads the layers from the original project. The Store's offline build receives the same layers from its private build cache.

The original game is by [lassedtu](https://github.com/lassedtu). [Nasha](https://nanasha.itch.io/) created the backgrounds. The car sprites are based on the CC0 [Low Poly Cars](https://cosmo-art.itch.io/low-poly-cars) pack by Cosmo. The complete credits ship in [CREDITS.txt](public/CREDITS.txt) and appear in the game's Help menu.
