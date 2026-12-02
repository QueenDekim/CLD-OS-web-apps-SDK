import { listenToShell } from '@cld-os/web-apps-sdk';
import { postToShell } from '@cld-os/web-apps-sdk';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '@react95/core/Button';
import { Frame } from '@react95/core/Frame';
import { Input } from '@react95/core/Input';
import { TextArea } from '@react95/core/TextArea';
import { Tabs } from '@react95/core/Tabs';
import { Tab } from '@react95/core/Tab';
import { FileFind } from '@react95/icons/FileFind';
import { DiscardDialog, FileBar, shellOrigin, useAppState, useShell } from '@cld-os/web-apps-sdk';
import './style.css';

const pageSize = 256;
type Snapshot = { data: string; filename: string; path: string; dirty: boolean };
type SymbolRecord = { name: string; address: string; section: string; offset: number };
type Assembly = { text: string; listing: string; offset: number; next: number | null; end: number; total: number; address?: string };
type Symbols = { symbols: SymbolRecord[]; symbolTotal: number };
type Reference = { address: string; bytes: string; mnemonic: string; operands: string; target?: string };
type ListingLine = { banner: string; symbol: boolean } | Reference;
const empty: Snapshot = { data: '', filename: '', path: '', dirty: false };
function decode(data: string) { return Uint8Array.from(atob(data), char => char.charCodeAt(0)); }
function encode(bytes: Uint8Array) {
  const parts: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += 4096) parts.push(String.fromCharCode(...bytes.subarray(offset, offset + 4096)));
  return btoa(parts.join(''));
}
function pageHex(bytes: Uint8Array) {
  const rows: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += 16) {
    rows.push(Array.from(bytes.subarray(offset, offset + 16), value => value.toString(16).padStart(2, '0')).join(' '));
  }
  return rows.join('\n');
}

function listingLines(text: string): ListingLine[] {
  return text.split('\n').filter(line => line.trim()).map(line => {
    const match = /^\s*([\da-f]+):\s*(.*)$/i.exec(line);
    if (!match) return { banner: line.trim(), symbol: /<.+>:$/.test(line.trimEnd()) };
    const address = match[1].toLowerCase().replace(/^0+(?=.)/, '');
    const fields = match[2].split(/\t+| {2,}/).map(field => field.trim()).filter(Boolean);
    const bytes = fields.shift() ?? '';
    const instruction = fields.join(' ');
    const [, mnemonic = '', operands = ''] = /^(\S+)\s*(.*)$/.exec(instruction) ?? [];
    const branch = /^(?:j\w*|call\w*|b[lrx]?|b\.\w+|jal\w*)$/i.test(mnemonic);
    const target = branch ? /^(?:0x)?([\da-f]+)\s+<.+>/i.exec(operands)?.[1] : undefined;
    return { address, bytes, mnemonic, operands, target };
  });
}

function BinaryEditor() {
  const { t, busy, connected, documentRequest } = useShell();
  const [document, setDocument] = useAppState('document', empty);
  const [offset, setOffset] = useAppState('offset', 0);
  const [draft, setDraft] = useState('');
  const [address, setAddress] = useState('0');
  const [notice, setNotice] = useState('');
  const [output, setOutput] = useState<Assembly>();
  const [trail, setTrail] = useState<number[]>([]);
  const [reading, setReading] = useState(false);
  const [functions, setFunctions] = useState<Symbols>();
  const [filter, setFilter] = useState('');
  const [symbolPage, setSymbolPage] = useState({ query: '', offset: 0 });
  const [jump, setJump] = useState('');
  const [instruction, setInstruction] = useState<Reference>();
  const [discard, setDiscard] = useState<() => void>();
  const request = useRef<{ id: string; trail: number[]; timer: number; symbols?: { query: string; offset: number } }>();
  const listing = useRef<HTMLDivElement>(null);
  const bytes = useMemo(() => decode(document.data), [document.data]);
  const lines = useMemo(() => listingLines(output?.text ?? ''), [output]);
  useEffect(() => {
    setAddress(offset.toString(16));
    setDraft(pageHex(bytes.subarray(offset, offset + pageSize)));
  }, [bytes, offset]);
  useEffect(() => {
    const shell = shellOrigin;
    const reply = (event: MessageEvent) => {
      if (event.origin !== shell || event.source !== window.parent || event.data?.kind !== 'cld:disassembly'
          || !request.current || request.current.id !== event.data.id) return;
      const pending = request.current;
      window.clearTimeout(pending.timer);
      request.current = undefined;
      setReading(false);
      const { value, error } = event.data;
      if (error || value?.missing) setNotice(error || `Required package ${value.missing} is not installed`);
      else if (pending.symbols) {
        setSymbolPage(pending.symbols); setFunctions(value);
      } else {
        setOutput(value); setTrail(pending.trail); setInstruction(undefined);
        if (value.symbols) { setFunctions(value); setSymbolPage({ query: '', offset: 0 }); setFilter(''); setJump(''); }
        if (value.address) setJump(value.address);
        if (listing.current) listing.current.scrollTop = 0;
      }
    };
    const stopListening = listenToShell(reply);
    return () => { stopListening(); window.clearTimeout(request.current?.timer); };
  }, []);
  function replace(next: Snapshot) {
    window.clearTimeout(request.current?.timer);
    setDocument(next); setOffset(0); setOutput(undefined); setFunctions(undefined); setInstruction(undefined);
    setNotice(''); setReading(false); request.current = undefined;
  }
  function change(action: () => void) {
    if (document.dirty || draft !== pageHex(bytes.subarray(offset, offset + pageSize))) setDiscard(() => action);
    else action();
  }
  async function open() {
    const file = await documentRequest({ action: 'open' });
    if (file?.error) setNotice(file.error);
    else if (file?.contents) replace({ data: encode(new Uint8Array(file.contents)), filename: file.name || '', path: file.path || '', dirty: false });
  }
  function apply() {
    if (!/^\s*(?:[\da-f]{2}(?:\s|$))*\s*$/i.test(draft)) {
      setNotice(t('Введите байты парами шестнадцатеричных цифр', 'Enter bytes as hexadecimal pairs'));
      return;
    }
    const replacement = Uint8Array.from(draft.match(/[\da-f]{2}/gi) ?? [], value => Number.parseInt(value, 16));
    const previousLength = Math.min(pageSize, Math.max(0, bytes.length - offset));
    if (replacement.length > pageSize || (offset + previousLength < bytes.length && replacement.length !== previousLength)
        || offset + replacement.length > 4 * 1024 * 1024) {
      setNotice(t('Размер можно менять только на последней странице', 'Change the file length on the final page only'));
      return;
    }
    const result = new Uint8Array(bytes.length - previousLength + replacement.length);
    result.set(bytes.subarray(0, offset));
    result.set(replacement, offset);
    result.set(bytes.subarray(offset + previousLength), offset + replacement.length);
    setDocument({ ...document, data: encode(result), dirty: true }); setNotice('');
    setDraft(pageHex(replacement));
  }
  function go(next: number) {
    if (draft !== pageHex(bytes.subarray(offset, offset + pageSize))) {
      setNotice(t('Сначала примените изменения страницы', 'Apply the page edits first'));
      return;
    }
    setOffset(next);
  }
  async function save() {
    if (draft !== pageHex(bytes.subarray(offset, offset + pageSize))) {
      setNotice(t('Сначала примените изменения страницы', 'Apply the page edits before saving'));
      return;
    }
    const contents = bytes.slice().buffer;
    const reply = await documentRequest({ action: 'save', name: document.filename || 'untitled.bin', contents }, [contents]);
    if (reply?.error) setNotice(reply.error);
    else if (reply?.name) setDocument({ ...document, filename: reply.name, path: reply.path || '', dirty: false });
  }
  function requestAssembly(message: object, trail: number[], symbols?: { query: string; offset: number }) {
    const shell = shellOrigin;
    if (!shell || !document.path || request.current) return;
    const id = crypto.randomUUID();
    const timer = window.setTimeout(() => {
      request.current = undefined; setReading(false); setNotice(t('Хост не ответил', 'The host did not answer'));
    }, 23000);
    request.current = { id, trail, timer, symbols };
    setNotice(''); setReading(true);
    postToShell({ kind: 'cld:disassemble', id, ...message }, shell);
  }
  function move(offset: number, history: number[]) {
    if (output) requestAssembly({ listing: output.listing, offset }, history);
  }
  function findAddress(address: string) {
    if (output && address.trim()) requestAssembly({ action: 'address', listing: output.listing, address: address.trim() }, [...trail, output.offset]);
  }
  function findSymbols(query: string, offset: number) {
    if (output) requestAssembly({ action: 'symbols', listing: output.listing, query, offset }, trail, { query, offset });
  }
  const assemblyLabel = t('Дизассемблер', 'Disassembly');
  return <Frame className="binary-app" onContextMenu={(event: MouseEvent) => event.preventDefault()}>
    <Frame className="binary-toolbar">
      <FileBar t={t} enabled={connected} busy={busy} onNew={() => change(() => replace(empty))}
        onOpen={() => change(() => void open())} onSave={() => void save()}/>
      <Button className="binary-inspect" disabled={reading || !document.path || document.dirty}
        onClick={() => requestAssembly({ path: document.path }, [])}>
        <FileFind width={16} height={16}/>{t('Дизассемблировать', 'Disassemble')}
      </Button>
    </Frame>
    <Tabs key={assemblyLabel} className="binary-tabs" aria-label={t('Рабочая область бинарника', 'Binary workspace')} defaultActiveTab={assemblyLabel}>
      <Tab title={assemblyLabel}>
        <Frame className="assembly-workbench">
          <Frame className="assembly-tools">
            <Button disabled={reading || !output || !trail.length} onClick={() => move(trail.at(-1)!, trail.slice(0, -1))}>{t('Назад', 'Back')}</Button>
            <Button disabled={reading || !output || output.next == null} onClick={() => move(output!.next!, [...trail, output!.offset])}>{t('Дальше', 'Next')}</Button>
            <form className="assembly-jump" onSubmit={event => { event.preventDefault(); findAddress(jump); }}>
              <Input aria-label={t('Адрес инструкции', 'Instruction address')} placeholder="0x…" value={jump} maxLength={18}
                onChange={event => setJump(event.currentTarget.value)}/>
              <Button type="submit" disabled={reading || !output || !jump.trim()}>{t('Перейти к адресу', 'Go to address')}</Button>
            </form>
          </Frame>
          <Frame className="assembly-split">
            <Frame className="assembly-symbols" boxShadow="$in">
              <header>{t('Функции и метки', 'Functions and labels')}</header>
              <form onSubmit={event => { event.preventDefault(); findSymbols(filter, 0); }}>
                <Input aria-label={t('Поиск символа', 'Filter symbols')} placeholder={t('Имя или адрес', 'Name or address')} value={filter}
                  maxLength={160} onChange={event => setFilter(event.currentTarget.value)}/>
                <Button type="submit" disabled={reading || !output}>{t('Найти', 'Find')}</Button>
              </form>
              <Frame className="assembly-symbol-list" role="list" aria-label={t('Функции и метки', 'Functions and labels')}>
                {functions?.symbols.map(symbol => <Frame as="button" type="button" key={symbol.offset} title={symbol.section + ' · ' + symbol.name}
                  aria-pressed={output?.offset === symbol.offset}
                  onClick={() => { if (output && !reading) move(symbol.offset, [...trail, output.offset]); }}>
                  <span>{symbol.name}</span><code>{symbol.address}</code>
                </Frame>)}
                {functions && !functions.symbols.length && <p>{t('Нет совпадений', 'No matching symbols')}</p>}
              </Frame>
              {functions && <Frame className="assembly-symbol-pages">
                <Button disabled={reading || !symbolPage.offset}
                  aria-label={t('Предыдущие символы', 'Previous symbols')}
                  onClick={() => findSymbols(symbolPage.query, Math.max(0, symbolPage.offset - 80))}>‹</Button>
                <span>{symbolPage.offset + functions.symbols.length} / {functions.symbolTotal}</span>
                <Button disabled={reading || symbolPage.offset + functions.symbols.length >= functions.symbolTotal}
                  aria-label={t('Следующие символы', 'Next symbols')}
                  onClick={() => findSymbols(symbolPage.query, symbolPage.offset + 80)}>›</Button>
              </Frame>}
            </Frame>
            <Frame ref={listing} className="assembly-listing" boxShadow="$in" tabIndex={0} aria-label={assemblyLabel}>
              <table aria-label={t('Инструкции', 'Instructions')}>
                <thead><tr><th>{t('Адрес', 'Address')}</th><th>{t('Байты', 'Bytes')}</th>
                  <th>{t('Команда', 'Opcode')}</th><th>{t('Операнды', 'Operands')}</th></tr></thead>
                <tbody>{lines.map((line, index) => 'banner' in line ? <tr key={index} className={line.symbol ? 'assembly-label' : 'assembly-banner'}>
                  <td colSpan={4}>{line.banner}</td>
                </tr> : <tr key={index} className={instruction?.address === line.address || output?.address === line.address ? 'current' : ''}
                  onClick={() => setInstruction(line)}>
                  <td><Frame as="button" type="button" onClick={() => setInstruction(line)}>{line.address}</Frame></td>
                  <td>{line.bytes}</td><td className="assembly-opcode">{line.mnemonic}</td>
                  <td>{line.target ? <Frame as="button" type="button" className="assembly-edge"
                    title={t('Перейти к адресу', 'Go to address') + ' ' + line.target} onClick={(event: MouseEvent) => {
                      event.stopPropagation(); if (!reading) findAddress(line.target!);
                    }}>{line.operands}</Frame> : line.operands}</td>
                </tr>)}</tbody>
              </table>
              {!output && <p>{t('Откройте исполняемый файл и нажмите «Дизассемблировать».', 'Open an executable and select Disassemble.')}</p>}
            </Frame>
          </Frame>
          <Frame className="assembly-info" boxShadow="$in">
            <span>{instruction ? ['0x' + instruction.address, instruction.mnemonic, instruction.operands].join(' ')
              : t('Выберите инструкцию', 'Select an instruction')}</span>
            {output && <span>{output.offset.toLocaleString()}–{output.end.toLocaleString()} / {output.total.toLocaleString()} B</span>}
          </Frame>
        </Frame>
      </Tab>
      <Tab title="HEX">
        <Frame className="hex-workbench">
          <form className="binary-tools" onSubmit={event => {
            event.preventDefault();
            const value = /^[\da-f]+$/i.test(address) ? Number.parseInt(address, 16) : -1;
            if (value >= 0 && value < bytes.length) go(Math.floor(value / pageSize) * pageSize);
          }}>
            <Input aria-label={t('Смещение HEX', 'Hex offset')} value={address} onChange={event => setAddress(event.currentTarget.value)}/>
            <Button type="submit">{t('Перейти', 'Go')}</Button>
            <Button type="button" disabled={!offset} onClick={() => go(Math.max(0, offset - pageSize))}>‹</Button>
            <Button type="button" disabled={offset + pageSize >= bytes.length} onClick={() => go(offset + pageSize)}>›</Button>
            <Button type="button" onClick={apply}>{t('Применить байты', 'Apply page')}</Button>
          </form>
          <TextArea className="binary-data" aria-label={t('Байты HEX', 'Hex bytes')} value={draft}
            maxLength={1024} spellCheck={false} onChange={event => setDraft(event.currentTarget.value)}/>
        </Frame>
      </Tab>
    </Tabs>
    <Frame className="app-status" role="status">{notice || (reading ? t('Чтение вывода…', 'Reading output…')
      : [document.filename || t('Файл не открыт', 'No file open'), bytes.length + ' B'].join(' · '))}</Frame>
    {discard && <DiscardDialog t={t} cancel={() => setDiscard(undefined)} accept={() => { setDiscard(undefined); discard(); }}/>}
  </Frame>;
}
createRoot(document.getElementById('root')!).render(<BinaryEditor/>);
