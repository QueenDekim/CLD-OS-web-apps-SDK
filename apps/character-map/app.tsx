import { listenToShell } from '@cld-os/web-apps-sdk';
import { postToShell } from '@cld-os/web-apps-sdk';
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '@react95/core/Button';
import { Frame } from '@react95/core/Frame';
import { Tabs } from '@react95/core/Tabs';
import { Tab } from '@react95/core/Tab';
import { Input } from '@react95/core/Input';
import { Dropdown } from '@react95/core/Dropdown';
import { Copy } from '@react95/icons/Copy';
import { shellOrigin, useAppState, useShell } from '@cld-os/web-apps-sdk';
import './style.css';

const range = (start: number, end: number) => Array.from({ length: end - start + 1 }, (_, index) => String.fromCodePoint(start + index)).join('');
const groups = [
  ['Типографика', 'Typography', '«»‹›„“”‘’‚…–—‐‑•·§¶†‡©®™№℗€$¢¥£₽₴₿‰°′″¼½¾¹²³µ'],
  ['Математика', 'Math', '+−×÷±∓≠≈≡≤≥√∛∞∑∏∫∂∇∆∈∉∅∪∩⊂⊆∀∃∴∝∠⊥←↑→↓↔⇒⇔'],
  ['Латиница', 'Latin', range(0x41, 0x5a) + range(0x61, 0x7a) + range(0xc0, 0xff)],
  ['Кириллица', 'Cyrillic', 'Ё' + range(0x410, 0x44f) + 'ёЄєІіЇїҐґЎўЉљЊњЋћЂђ'],
  ['Греческий', 'Greek', range(0x391, 0x3a1) + range(0x3a3, 0x3a9) + range(0x3b1, 0x3c9)],
  ['Обозначения', 'Symbols', '☐☑☒✓✔✗★☆♠♣♥♦♩♪♫♬☎☀☁☂☃☕⚑⚠▲▼◆◇○●□■▌█'],
] as const;

const unicode = (symbol: string) => `U+${symbol.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`;
type HostFont = { id: string; family: string; style: string };

function CharacterMap() {
  const { t, connected, language } = useShell();
  const [group, setGroup, ready] = useAppState('group', 0);
  const [symbol, setSymbol] = useAppState('symbol', '«');
  const [text, setText] = useAppState('text', '');
  const [notice, setNotice] = useState('');
  const [fonts, setFonts] = useState<HostFont[]>([]);
  const [fontFamily, setFontFamily] = useState('');
  const [fontId, setFontId] = useAppState('font', '');
  const requested = useRef('');
  const loaded = useRef(new Map<string, string>());
  const fallback = t('Стандартный шрифт', 'Default font');
  const fontOptions = new Map<string, string>();
  for (const font of fonts) {
    const label = [font.family, font.style].filter(Boolean).join(' · ');
    fontOptions.set(fontOptions.has(label) ? `${label} (${font.id.slice(0, 6)})` : label, font.id);
  }
  useEffect(() => {
    if (!connected || !shellOrigin) return;
    const receive = (event: MessageEvent) => {
      if (event.origin !== shellOrigin || event.source !== window.parent || event.data?.kind !== 'cld:fonts-result') return;
      const { fonts, id, buffer, error } = event.data;
      if (Array.isArray(fonts)) setFonts(fonts);
      if (error && (!id || requested.current === id)) setNotice(error);
      if (typeof id !== 'string' || !(buffer instanceof ArrayBuffer)) return;
      const name = `CLD-${id}`;
      void new FontFace(name, buffer).load().then(font => {
        document.fonts.add(font);
        loaded.current.set(id, name);
        if (requested.current === id) { setFontFamily(name); setNotice(''); }
      }, error => { if (requested.current === id) setNotice(String(error)); });
    };
    const stopListening = listenToShell(receive);
    postToShell({ kind: 'cld:fonts' }, shellOrigin);
    return () => stopListening();
  }, [connected]);
  useEffect(() => {
    const id = fontId;
    requested.current = id;
    if (!id || loaded.current.has(id)) {
      setFontFamily(loaded.current.get(id) ?? ''); setNotice(''); return;
    }
    if (shellOrigin) {
      setNotice(t('Загрузка шрифта…', 'Loading font…'));
      postToShell({ kind: 'cld:fonts', id }, shellOrigin);
    }
  }, [fontId]);
  const result = useRef<HTMLInputElement>(null);
  function append(value: string) { setText(current => current + value); setNotice(''); }

  return <Frame className="standard-app charmap-app">
    <Frame className="app-toolbar">
      <label htmlFor="host-font">{t('Шрифт хоста', 'Host font')}</label>
      <Dropdown id="host-font" className="charmap-font" disabled={!fonts.length} options={[fallback, ...fontOptions.keys()]}
        value={[...fontOptions].find(([, id]) => id === fontId)?.[0] ?? fallback}
        onChange={event => setFontId(fontOptions.get(event.currentTarget.value) ?? '')}/>
    </Frame>
    {ready && <Tabs key={language} className="charmap-groups" aria-label={t('Набор символов', 'Character set')}
      defaultActiveTab={groups[group] && t(groups[group][0], groups[group][1])}
      onChange={title => {
        const index = groups.findIndex(([ru, en]) => t(ru, en) === title);
        if (index >= 0) { setGroup(index); setSymbol(Array.from(groups[index][2])[0]); setNotice(''); }
      }}>
      {groups.map(([ru, en, values]) => <Tab key={ru} title={t(ru, en)}>
        <Frame className="charmap-grid" role="group" aria-label={t('Символы', 'Characters')}>
          {Array.from(values).map(value => <Button key={value} aria-pressed={symbol === value} aria-label={value + ' · ' + unicode(value)}
            title={unicode(value)} style={fontFamily ? { fontFamily: '"' + fontFamily + '", "Segoe UI Symbol", sans-serif' } : undefined}
            onClick={() => { setSymbol(value); setNotice(''); }} onDoubleClick={() => append(value)}>{value}</Button>)}
        </Frame>
      </Tab>)}
    </Tabs>}
    <Frame className="app-toolbar charmap-actions">
      <Input ref={result} aria-label={t('Символы для копирования', 'Characters to copy')} value={text}
        style={fontFamily ? { fontFamily: `"${fontFamily}", "Segoe UI Symbol", sans-serif` } : undefined} onChange={event => {
        setText(event.target.value); setNotice('');
      }}/>
      <Button onClick={() => append(symbol)}>{t('Добавить', 'Add')}</Button>
      <Button className="tool-button" disabled={!text} aria-label={t('Копировать', 'Copy')} title={t('Копировать', 'Copy')} onClick={async () => {
        try { await navigator.clipboard.writeText(text); setNotice(t('Скопировано', 'Copied')); }
        catch {
          result.current?.focus(); result.current?.select();
          let copied = false;
          try { copied = document.execCommand('copy'); } catch { /* The field is selected for keyboard copying. */ }
          setNotice(copied ? t('Скопировано', 'Copied') : t('Нажмите Ctrl+C для копирования', 'Press Ctrl+C to copy'));
        }
      }}><Copy className="tool-icon" aria-hidden="true"/></Button>
    </Frame>
    <Frame className="app-status" role="status">{notice || `${symbol} · ${unicode(symbol)}`}</Frame>
  </Frame>;
}

createRoot(document.getElementById('root')!).render(<CharacterMap/>);
