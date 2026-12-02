import { DOOM } from 'wasm-doom';
import './game.css';

const canvas = document.querySelector('canvas')!;
const context = canvas.getContext('2d')!;
const image = context.createImageData(canvas.width, canvas.height);
let ready = false;
const game = new DOOM({
  screenWidth: canvas.width,
  screenHeight: canvas.height,
  wasmURL: new URL('../../node_modules/wasm-doom/wasm/doom.wasm', import.meta.url).href,
  keyboardTarget: canvas,
  onFrameRender({ screen }) {
    image.data.set(screen);
    context.putImageData(image, 0, 0);
    if (!ready) {
      ready = true;
      window.parent.postMessage({ kind: 'doom:ready' }, '*');
    }
  },
});
canvas.focus();
canvas.addEventListener('pointerdown', () => canvas.focus());
canvas.addEventListener('contextmenu', event => event.preventDefault());
void game.start().catch(() => window.parent.postMessage({ kind: 'doom:error' }, '*'));
