import { listenToShell } from '@cld-os/web-apps-sdk';
import { postToShell } from '@cld-os/web-apps-sdk';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '@react95/core/Button';
import { Dropdown } from '@react95/core/Dropdown';
import { Frame } from '@react95/core/Frame';
import { Input } from '@react95/core/Input';
import { TextArea } from '@react95/core/TextArea';
import hljs from 'highlight.js/lib/core';
import apache from 'highlight.js/lib/languages/apache';
import bash from 'highlight.js/lib/languages/bash';
import ini from 'highlight.js/lib/languages/ini';
import json from 'highlight.js/lib/languages/json';
import nginx from 'highlight.js/lib/languages/nginx';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';
import { Refresh } from '@react95/icons/Refresh';
import { Save } from '@react95/icons/Save';
import { DiscardDialog, shellOrigin, useShell } from '@cld-os/web-apps-sdk';
import './style.css';

const sources = ['all', 'apt', 'snap', 'flatpak', 'flatpak-user', 'pipx'] as const;
type Source = typeof sources[number];
type App = { id: string; version: string; source: Exclude<Source, 'all'> };
type Inventory = { applications: App[]; total: number; unavailable: App['source'][] };
type Result = Partial<Inventory> & { files?: string[]; config?: string; saved?: boolean; missing?: string };
type Pending = { id: string; timer: number; resolve: (result: Result) => void; reject: (error: Error) => void };
const pageSize = 100;
for (const [language, definition] of Object.entries({ apache, bash, ini, json, nginx, xml, yaml }))
  hljs.registerLanguage(language, definition);

function syntax(path: string, text: string) {
  const extension = path.split('.').at(-1)?.toLowerCase();
  if (path.includes('/nginx/') || path.endsWith('/nginx.conf')) return 'nginx';
  if (path.includes('/apache2/') || path.includes('/httpd/')) return 'apache';
  if (text.startsWith('#!') || ['sh', 'bash', 'zsh'].includes(extension ?? '')) return 'bash';
  if (extension === 'yaml' || extension === 'yml') return 'yaml';
  if (extension === 'json' || extension === 'jsonc') return 'json';
  if (extension === 'xml' || /^\s*</.test(text)) return 'xml';
  return 'ini';
}

function CodeEditor({ path, value, readOnly, label, onChange }: {
  path: string; value: string; readOnly: boolean; label: string; onChange: (text: string) => void;
}) {
  const [scroll, setScroll] = useState({ x: 0, y: 0 });
  const html = useMemo(() => hljs.highlight(value, { language: syntax(path, value), ignoreIllegals: true }).value,
    [path, value]);
  const lines = useMemo(() => value.split('\n').map((_, index) => index + 1).join('\n'), [value]);
  return <Frame className="config-code" boxShadow="$in">
    <Frame className="config-gutter" aria-hidden="true">
      <pre style={{ transform: 'translateY(' + -scroll.y + 'px)' }}>{lines}</pre>
    </Frame>
    <Frame className="config-code-body">
      <pre aria-hidden="true" className="config-highlight" style={{ transform: 'translate(' + -scroll.x + 'px,' + -scroll.y + 'px)' }}
        dangerouslySetInnerHTML={{ __html: html + '\n' }}/>
      <TextArea aria-label={label} readOnly={readOnly} spellCheck={false} wrap="off" value={value}
        onScroll={event => setScroll({ x: event.currentTarget.scrollLeft, y: event.currentTarget.scrollTop })}
        onChange={event => onChange(event.currentTarget.value)}/>
    </Frame>
  </Frame>;
}

function ConfigurationEditor() {
  const { connected, t } = useShell();
  const sourceNames: Record<Source, string> = { all: t('Все источники', 'All sources'), apt: 'APT', snap: 'Snap',
    flatpak: t('Flatpak (системный)', 'Flatpak (system)'), 'flatpak-user': t('Flatpak (пользовательский)', 'Flatpak (user)'), pipx: 'pipx' };
  const [inventory, setInventory] = useState<Inventory>({ applications: [], total: 0, unavailable: [] });
  const [filter, setFilter] = useState({ source: 'all' as Source, query: '', offset: 0 });
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<App>();
  const [files, setFiles] = useState<string[]>([]);
  const [file, setFile] = useState('');
  const [text, setText] = useState('');
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [discard, setDiscard] = useState<() => void>();
  const pending = useRef<Pending>();

  useEffect(() => {
    function receive(event: MessageEvent) {
      const request = pending.current;
      if (!request || event.origin !== shellOrigin || event.source !== window.parent
          || event.data?.kind !== 'cld:host-admin-result' || event.data.id !== request.id) return;
      clearTimeout(request.timer);
      pending.current = undefined;
      if (event.data.error) request.reject(new Error(event.data.error));
      else request.resolve(event.data.value);
    }
    const stopListening = listenToShell(receive);
    return () => {
      stopListening();
      clearTimeout(pending.current?.timer);
      pending.current = undefined;
    };
  }, []);

  async function send(action: string, data: object, apply: (result: Result) => void) {
    if (!shellOrigin || pending.current) return;
    const origin = shellOrigin;
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await new Promise<Result>((resolve, reject) => {
        const id = crypto.randomUUID();
        const timer = window.setTimeout(() => {
          pending.current = undefined;
          reject(new Error(t('Сервер не ответил вовремя', 'The host did not answer in time')));
        }, 14_000);
        pending.current = { id, timer, resolve, reject };
        postToShell({ kind: 'cld:host-admin', id, payload: { action, ...data } }, origin);
      });
      if (result.missing) throw new Error(t('Не установлен пакет', 'Required package is missing:') + ' ' + result.missing);
      apply(result);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally { setBusy(false); }
  }

  function list(next: typeof filter) {
    void send('inventory', next, result => {
      setFilter(next);
      setInventory({ applications: result.applications ?? [], total: result.total ?? 0, unavailable: result.unavailable ?? [] });
    });
  }
  useEffect(() => { if (connected) list(filter); }, [connected]);

  function confirmChange(change: () => void) {
    if (text !== saved) setDiscard(() => change);
    else change();
  }
  function select(app: App) {
    confirmChange(() => {
      void send('files', { source: app.source, target: app.id }, result => {
        setSelected(app); setFiles(result.files ?? []); setFile(''); setText(''); setSaved('');
      });
    });
  }
  function open(filename: string) {
    if (!selected || file === filename) return;
    const app = selected;
    confirmChange(() => {
      void send('read', { source: app.source, target: app.id, file: filename }, result => {
        setFile(filename); setText(result.config ?? ''); setSaved(result.config ?? '');
      });
    });
  }
  function save() {
    if (!selected || !file) return;
    void send('save', { source: selected.source, target: selected.id, file, body: text }, result => {
      if (result.saved) {
        setSaved(text);
        setNotice(t('Изменения сохранены', 'Changes saved'));
      }
    });
  }
  const disabled = !connected || busy;
  const search = () => list({ ...filter, query: query.trim(), offset: 0 });
  return <Frame className="config-app" onContextMenu={(event: MouseEvent) => event.preventDefault()}>
    <Frame className="config-toolbar" role="toolbar" aria-label={t('Установленное ПО', 'Installed software')}>
      <Dropdown options={sources.map(source => sourceNames[source])} aria-label={t('Источник', 'Source')}
        disabled={disabled} value={sourceNames[filter.source]} onChange={event => {
          const source = sources.find(item => sourceNames[item] === event.currentTarget.value) ?? 'all';
          list({ source, query: query.trim(), offset: 0 });
        }}/>
      <Input aria-label={t('Поиск установленной программы', 'Find installed software')} value={query}
        placeholder={t('Имя программы или пакета', 'Application or package name')} maxLength={80}
        onChange={event => setQuery(event.currentTarget.value)}
        onKeyDown={event => { if (event.key === 'Enter' && !disabled) search(); }}/>
      <Button disabled={disabled} onClick={search}><Refresh variant="16x16_4"/>{t('Обновить', 'Refresh')}</Button>
    </Frame>
    {inventory.unavailable.length > 0 && <Frame role="status">{t('Не удалось прочитать источники', 'Unavailable sources')}
      {' · ' + inventory.unavailable.map(source => sourceNames[source]).join(', ')}</Frame>}
    <Frame className="config-workspace">
      <Frame className="config-applications">
        <Frame boxShadow="$in" className="config-list">
          <table aria-label={t('Установленное ПО', 'Installed software')}>
            <thead><tr><th>{t('Программа', 'Application')}</th><th>{t('Источник', 'Source')}</th></tr></thead>
            <tbody>{inventory.applications.map(app => {
              const active = selected?.id === app.id && selected.source === app.source;
              return <tr key={app.source + ':' + app.id} className={active ? 'selected' : ''}>
                <td><Frame as="button" type="button" disabled={disabled} onClick={() => select(app)}
                  aria-pressed={active} title={app.id + (app.version ? ' · ' + app.version : '')}>{app.id}</Frame></td>
                <td>{sourceNames[app.source]}</td>
              </tr>;
            })}</tbody>
          </table>
          {!inventory.applications.length && !busy && <p>{t('Программы не найдены', 'No applications found')}</p>}
        </Frame>
        <Frame className="config-pages">
          <Button disabled={disabled || filter.offset === 0} aria-label={t('Предыдущая страница', 'Previous page')}
            onClick={() => list({ ...filter, offset: filter.offset - pageSize })}>‹</Button>
          <span>{inventory.total ? filter.offset + 1 : 0}–{filter.offset + inventory.applications.length} / {inventory.total}</span>
          <Button disabled={disabled || filter.offset + pageSize >= inventory.total} aria-label={t('Следующая страница', 'Next page')}
            onClick={() => list({ ...filter, offset: filter.offset + pageSize })}>›</Button>
        </Frame>
      </Frame>
      <Frame className="config-detail">
        <strong>{selected?.id ?? t('Выберите программу', 'Select an application')}</strong>
        <Frame boxShadow="$in" className="config-list config-files" role="group" aria-label={t('Файлы конфигурации', 'Configuration files')}>
          {files.map(filename => <Frame as="button" type="button" key={filename} title={filename}
            className={filename === file ? 'selected' : ''} aria-pressed={filename === file} disabled={disabled}
            onClick={() => open(filename)}>{filename}</Frame>)}
          {selected && !files.length && <p>{t('Файлы конфигурации не найдены', 'No configuration files detected')}</p>}
        </Frame>
        {file && <>
          <CodeEditor key={file} path={file} label={t('Содержимое файла конфигурации', 'Configuration file contents')}
            readOnly={busy} value={text} onChange={setText}/>
          <Button disabled={disabled || saved === text} onClick={save}><Save variant="16x16_4"/>{t('Сохранить', 'Save')}</Button>
        </>}
      </Frame>
    </Frame>
    <Frame className="app-status" role={error ? 'alert' : 'status'}>
      {error || notice || (busy ? t('Загрузка…', 'Loading…') : file)}
    </Frame>
    {discard && <DiscardDialog t={t} accept={() => { setDiscard(undefined); discard(); }} cancel={() => setDiscard(undefined)}/>}
  </Frame>;
}

createRoot(document.getElementById('root')!).render(<ConfigurationEditor/>);
