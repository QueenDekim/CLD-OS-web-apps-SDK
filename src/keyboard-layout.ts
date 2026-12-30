import { typeInLayout } from './layout-key.js';

export type KeyboardLayout = 'RU' | 'EN';
type Layout = KeyboardLayout | null;
type KeyboardMap = Partial<EventTarget> & { getLayoutMap?: () => Promise<ReadonlyMap<string, string>> };

export function watchKeyboardLayout(report: (layout: Layout) => void) {
  let override: Layout = null;
  let chord = false;
  function settings(event: Event) {
    override = (event as CustomEvent<Layout>).detail;
  }
  function type(event: KeyboardEvent) { typeInLayout(event, override); }
  let previous: Layout | undefined;
  let revision = 0;
  let mapSignature = '';
  let blurTimer: number | undefined;
  const keyboard = (navigator as Navigator & { keyboard?: KeyboardMap }).keyboard;
  function update(layout: Layout) {
    if (previous === layout && layout !== null) return;
    previous = layout;
    report(layout);
  }
  function observe(value: string) {
    if (override) return;
    if (/^[а-яё]$/i.test(value)) { revision++; update('RU'); }
    else if (/^[a-z]$/i.test(value)) { revision++; update('EN'); }
  }
  function refresh() {
    if (!keyboard?.getLayoutMap || window !== window.top) return;
    const requested = ++revision;
    void keyboard.getLayoutMap().then(map => {
      if (requested !== revision) return;
      const letters = ['KeyQ', 'KeyW', 'KeyE', 'KeyA', 'KeyS'].map(key => map.get(key) ?? '').join('');
      // Some Chromium platforms return an ASCII-capable fallback whenever the active layout is Cyrillic.
      if (/[а-яё]/i.test(letters)) update('RU');
      else if (mapSignature && mapSignature !== letters && /^[a-z]{5}$/i.test(letters)) update('EN');
      mapSignature = letters;
    }).catch(() => {});
  }
  function invalidate() {
    revision++;
    update(null);
    refresh();
  }
  function key(event: KeyboardEvent) {
    if (event.isComposing) return;
    const shift = event.key === 'Shift' && (event.altKey || event.ctrlKey)
      || (event.key === 'Alt' || event.key === 'Control') && event.shiftKey;
    if (event.repeat) return;
    chord = shift;
    if (shift) return;
    if ((event.metaKey && event.code === 'Space') || /^Lang[1-5]$/.test(event.code)) {
      invalidate();
    } else if (!event.ctrlKey && !event.altKey && !event.metaKey) observe(event.key);
  }
  function released(event: KeyboardEvent) {
    if (chord && ['Alt', 'Control', 'Shift'].includes(event.key)) {
      chord = false;
      invalidate();
    }
  }
  function input(event: InputEvent) {
    if (event.isTrusted && event.inputType === 'insertText' && !event.isComposing && event.data)
      observe(event.data);
  }
  function visibility() { if (document.visibilityState === 'visible') refresh(); }
  function blur() {
    chord = false;
    window.clearTimeout(blurTimer);
    blurTimer = window.setTimeout(() => {
      if (window === window.top && !document.hasFocus()) {
        revision++;
        update(null);
      }
    }, 0);
  }
  document.addEventListener('keydown', key, true);
  document.addEventListener('keyup', released, true);
  document.addEventListener('keydown', type);
  window.addEventListener('cld:layout-override', settings);
  document.addEventListener('beforeinput', input, true);
  document.addEventListener('visibilitychange', visibility);
  keyboard?.addEventListener?.('layoutchange', invalidate);
  window.addEventListener('blur', blur);
  window.addEventListener('focus', refresh);
  refresh();
  return () => {
    revision++;
    document.removeEventListener('keydown', key, true);
    document.removeEventListener('keyup', released, true);
    document.removeEventListener('keydown', type);
    window.removeEventListener('cld:layout-override', settings);
    document.removeEventListener('beforeinput', input, true);
    document.removeEventListener('visibilitychange', visibility);
    keyboard?.removeEventListener?.('layoutchange', invalidate);
    window.clearTimeout(blurTimer);
    window.removeEventListener('blur', blur);
    window.removeEventListener('focus', refresh);
  };
}
