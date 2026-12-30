const codes = ['Backquote', ...'QWERTYUIOP'.split('').map(k => 'Key' + k), 'BracketLeft', 'BracketRight',
  ...'ASDFGHJKL'.split('').map(k => 'Key' + k), 'Semicolon', 'Quote',
  ...'ZXCVBNM'.split('').map(k => 'Key' + k), 'Comma', 'Period', 'Slash', 'Backslash',
  ...'1234567890'.split('').map(n => 'Digit' + n)];
const characters = {
  RU: ['ёйцукенгшщзхъфывапролджэячсмитьбю.\\1234567890', 'ЁЙЦУКЕНГШЩЗХЪФЫВАПРОЛДЖЭЯЧСМИТЬБЮ,/!"№;%:?*()'],
  EN: ["`qwertyuiop[]asdfghjkl;'zxcvbnm,./\\1234567890", '~QWERTYUIOP{}ASDFGHJKL:"ZXCVBNM<>?|!@#$%^&*()'],
};

export function layoutKey(event: KeyboardEvent, override: 'RU' | 'EN' | null) {
  if (!override || event.key.length !== 1 || event.isComposing || event.ctrlKey || event.altKey || event.metaKey)
    return event.key;
  const index = codes.indexOf(event.code);
  if (index < 0) return event.key;
  const [normal, shifted] = characters[override];
  const caps = event.getModifierState('CapsLock') && normal[index].toUpperCase() !== normal[index];
  return (event.shiftKey !== caps ? shifted : normal)[index];
}

export function typeInLayout(event: KeyboardEvent, override: 'RU' | 'EN' | null) {
    // Let editors consume shortcuts first. insertText preserves selection and undo.
    if (!override || event.defaultPrevented || !(event.target instanceof HTMLElement)) return;
    const target = event.target;
    if (!target.isContentEditable && !(target instanceof HTMLTextAreaElement) &&
        !(target instanceof HTMLInputElement && /^(text|search|email|password|url|tel)$/.test(target.type))) return;
    const key = layoutKey(event, override);
    if (key !== event.key && document.execCommand('insertText', false, key)) event.preventDefault();
  }
