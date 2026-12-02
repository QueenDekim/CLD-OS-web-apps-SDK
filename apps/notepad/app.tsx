import { useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '@react95/core/Button';
import { Checkbox } from '@react95/core/Checkbox';
import { Frame } from '@react95/core/Frame';
import { Input } from '@react95/core/Input';
import { TextArea } from '@react95/core/TextArea';
import { FileFind } from '@react95/icons/FileFind';
import { DiscardDialog, documentLimit, FileBar, useAppState, useShell } from '@cld-os/web-apps-sdk';
import './style.css';

function Notepad() {
  const { t, documentRequest, busy, connected } = useShell();
  const [text, setText, textReady] = useAppState('text', '');
  const [saved, setSaved] = useAppState('saved', '');
  const [name, setName] = useAppState('name', '');
  const [format, setFormat] = useAppState('format', { bom: false, crlf: false });
  const [wrap, setWrap] = useAppState('wrap', true);
  const [find, setFind] = useAppState('find', false);
  const [query, setQuery] = useAppState('query', '');
  const [selection, setSelection, selectionReady] = useAppState<[number, number]>('selection', [0, 0]);
  const [position] = selection;
  const [notice, setNotice] = useState('');
  const [discard, setDiscard] = useState<() => void>();
  const editor = useRef<HTMLTextAreaElement>(null);
  const restored = useRef(false);
  const search = useRef<HTMLInputElement>(null);
  const dirty = text !== saved;
  const preceding = text.slice(0, position);
  const line = 1 + (preceding.match(/\n/g)?.length ?? 0);
  const column = position - preceding.lastIndexOf('\n');
  useLayoutEffect(() => {
    if (!textReady || !selectionReady || restored.current) return;
    restored.current = true;
    editor.current?.setSelectionRange(...selection);
  }, [textReady, selectionReady, selection]);

  function replace(value: string, fileName = '') {
    setText(value); setSaved(value); setName(fileName); setSelection([0, 0]); setNotice('');
    editor.current?.setSelectionRange(0, 0);
    editor.current?.focus();
  }
  function changeDocument(action: () => void) {
    if (busy) return;
    if (dirty) setDiscard(() => action);
    else action();
  }
  async function open() {
    const file = await documentRequest({ action: 'open' });
    if (file?.error) { setNotice(file.error); return; }
    if (!file?.name || !file.contents) return;
    const bytes = new Uint8Array(file.contents);
    try {
      const content = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      if (content.includes('\0')) throw new Error();
      setFormat({ bom: bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf, crlf: content.includes('\r\n') });
      replace(content.replace(/\r\n?/g, '\n'), file.name);
    } catch { setNotice(t('Файл не является текстом UTF-8', 'The file is not UTF-8 text')); }
  }
  async function save() {
    const content = (format.bom ? '\ufeff' : '') + (format.crlf ? text.replace(/\n/g, '\r\n') : text);
    const { buffer: contents } = new TextEncoder().encode(content);
    if (contents.byteLength > documentLimit) { setNotice(t('Максимальный размер файла — 4 МиБ', 'Maximum file size is 4 MiB')); return; }
    const result = await documentRequest({ action: 'save', name: name || t('Без имени.txt', 'Untitled.txt'), contents }, [contents]);
    if (result?.error) setNotice(result.error);
    if (result?.name) { setSaved(text); setName(result.name); setNotice(t('Файл сохранён', 'File saved')); }
  }
  function showSearch() {
    setFind(true);
    requestAnimationFrame(() => search.current?.focus());
  }
  function findNext() {
    const area = editor.current;
    if (!area || !query) return;
    const next = text.indexOf(query, area.selectionEnd);
    const match = next === -1 ? text.indexOf(query) : next;
    if (match === -1) { setNotice(t('Совпадений нет', 'No matches')); return; }
    setNotice('');
    area.focus(); area.setSelectionRange(match, match + query.length);
    setSelection([match, match + query.length]);
  }

  return <Frame className="standard-app notepad-app" onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || discard) return;
    const key = event.key.toLowerCase();
    if (key === 's') { event.preventDefault(); if (!busy && connected) void save(); }
    if (key === 'f') { event.preventDefault(); showSearch(); }
  }}>
    <FileBar t={t} enabled={connected} busy={busy} onNew={() => changeDocument(() => {
      setFormat({ bom: false, crlf: false }); replace('');
    })} onOpen={() => changeDocument(() => void open())} onSave={() => void save()}>
      <Button className="tool-button" title={t('Найти', 'Find')} aria-label={t('Найти', 'Find')} onClick={showSearch}>
        <FileFind aria-hidden="true" className="tool-icon"/>
      </Button>
      <Checkbox label={t('Перенос строк', 'Word wrap')} checked={wrap} onChange={event => setWrap(event.currentTarget.checked)}/>
    </FileBar>
    {find && <Frame className="app-toolbar notepad-find">
      <Input ref={search} aria-label={t('Поиск текста', 'Find text')} value={query} onChange={event => setQuery(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); findNext(); } }}/>
      <Button disabled={!query} onClick={findNext}>{t('Найти далее', 'Find Next')}</Button>
      <Button aria-label={t('Закрыть поиск', 'Close search')} onClick={() => { setFind(false); editor.current?.focus(); }}>×</Button>
    </Frame>}
    <TextArea ref={editor} className="notepad-text" aria-label={t('Текст документа', 'Document text')} value={text} wrap={wrap ? 'soft' : 'off'}
      spellCheck={false} readOnly={!textReady || !!discard || busy} onChange={event => {
        setText(event.target.value); setSelection([event.target.selectionStart, event.target.selectionEnd]); setNotice('');
      }} onSelect={event => setSelection([event.currentTarget.selectionStart, event.currentTarget.selectionEnd])}/>
    <Frame className="app-status notepad-status" role="status">
      <span>{notice || `${name || t('Без имени', 'Untitled')}${dirty ? ' *' : ''}`}</span>
      <span>{t('Стр.', 'Ln')} {line}, {t('столб.', 'col.')} {column} · UTF-8</span>
    </Frame>
    {discard && <DiscardDialog t={t} cancel={() => setDiscard(undefined)} accept={() => { setDiscard(undefined); discard(); }}/>}
  </Frame>;
}

createRoot(document.getElementById('root')!).render(<Notepad/>);
