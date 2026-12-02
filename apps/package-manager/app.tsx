import { useEffect, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '@react95/core/Button';
import { Dropdown } from '@react95/core/Dropdown';
import { Frame } from '@react95/core/Frame';
import { Input } from '@react95/core/Input';
import { Modal } from '@react95/core/Modal';
import { Tab } from '@react95/core/Tab';
import { Tabs } from '@react95/core/Tabs';
import { Refresh } from '@react95/icons/Refresh';
import { useShell } from '@cld-os/web-apps-sdk';
import { useHostRequest } from '@cld-os/web-apps-sdk';
import './style.css';

type Row = { id: string; values: string[]; origin?: string };
type Reply = { rows?: Row[]; paths?: string[]; job?: string; text?: string };
type Mode = 'list' | 'search';
const sources = ['apt', 'snap', 'flatpak', 'flatpak-user', 'pipx'] as const;
type Source = typeof sources[number];

function PackageManager() {
  const { connected, t } = useShell();
  const request = useHostRequest();
  const [source, setSource] = useState<Source>('apt');
  const [mode, setMode] = useState<Mode>('list');
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [selected, setSelected] = useState<Row>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [job, setJob] = useState('');
  const [confirmation, setConfirmation] = useState<{ action: string; title: string }>();
  const requestSequence = useRef(0);
  const installedTab = t('Установлено', 'Installed');
  const searchTab = t('Репозитории', 'Repositories');
  const labels: Record<Source, string> = { apt: 'APT', snap: 'Snap', 'flatpak': t('Flatpak (система)', 'Flatpak (system)'),
    'flatpak-user': t('Flatpak (пользователь)', 'Flatpak (user)'), pipx: 'pipx / PyPI' };
  const sourceLabel = labels[source];

  async function load(action: Mode, repository: Source, phrase: string) {
    const sequence = ++requestSequence.current;
    setSelected(undefined); setRows([]); setBusy(true); setError('');
    try {
      const data = await request<Reply>(action, { source: repository, query: phrase.trim() });
      if (sequence === requestSequence.current) setRows(data.rows ?? []);
    } catch (failure) {
      if (sequence === requestSequence.current) setError((failure as Error).message);
    } finally { if (sequence === requestSequence.current) setBusy(false); }
  }
  useEffect(() => { if (connected) void load('list', 'apt', ''); }, [connected]);

  async function perform(action: string) {
    if (!selected && action !== 'job') return;
    setBusy(true); setError(''); setConfirmation(undefined);
    try {
      const result = await request<Reply>(action, { source, target: action === 'job' ? job : selected?.id, origin: selected?.origin });
      if (result.job) setJob(result.job);
      setMessage(result.paths ? (result.paths.join('\n') || t('Исполняемые файлы не найдены', 'No executable files found')) : result.text ?? '');
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }
  const disabled = !connected || busy;
  const mutate = (action: string, title: string) =>
    <Button disabled={disabled || !selected} onClick={() => setConfirmation({ action, title })}>{title}</Button>;
  function inventory() {
    return <Frame className="package-rows" boxShadow="$in">
      <table aria-label={mode === 'list' ? installedTab : searchTab}>
        <thead><tr><th>{t('Пакет', 'Package')}</th><th>{mode === 'list' ? t('Версия', 'Version') : t('Описание', 'Description')}</th>
          {mode === 'search' && <th>{t('Репозиторий', 'Remote')}</th>}</tr></thead>
        <tbody>{rows.map(row => <tr key={row.id + ':' + (row.origin ?? '')} className={row === selected ? 'selected' : ''}
          onClick={() => setSelected(row)}>
          <td><Frame as="button" type="button" onClick={() => setSelected(row)} aria-pressed={row === selected}>{row.id}</Frame></td>
          <td>{row.values[1]}</td>{mode === 'search' && <td>{row.origin || sourceLabel}</td>}
        </tr>)}</tbody>
      </table>
    </Frame>;
  }
  return <Frame className="standard-app packages-window" onContextMenu={(event: MouseEvent) => event.preventDefault()}>
    <Frame className="app-toolbar">
      <Dropdown aria-label={t('Источник', 'Source')} options={sources.map(id => labels[id])} value={sourceLabel}
        onChange={event => {
          const next = sources.find(id => labels[id] === event.currentTarget.value) ?? 'apt';
          setSource(next); void load(mode, next, query);
        }} disabled={disabled}/>
      <Input aria-label={t('Поиск пакета', 'Search packages')} value={query} maxLength={80}
        placeholder={source === 'pipx' ? t('Точное имя на PyPI', 'Exact PyPI name') : t('Название пакета', 'Package name')}
        onChange={event => setQuery(event.currentTarget.value)}
        onKeyDown={event => { if (event.key === 'Enter' && !disabled) void load(mode, source, query); }}/>
      <Button disabled={disabled} onClick={() => void load(mode, source, query)}><Refresh variant="16x16_4"/>
        {mode === 'list' ? t('Обновить', 'Refresh') : t('Поиск', 'Search')}</Button>
    </Frame>
    <Tabs key={installedTab} className="package-tabs" defaultActiveTab={mode === 'list' ? installedTab : searchTab} onChange={label => {
      const next = label === installedTab ? 'list' : 'search';
      if (next !== mode) { setMode(next); void load(next, source, query); }
    }}>
      <Tab title={installedTab}>{mode === 'list' && inventory()}</Tab>
      <Tab title={searchTab}>{mode === 'search' && inventory()}</Tab>
    </Tabs>
    <Frame className="app-toolbar package-actions">
      {mode === 'search' ? mutate('install', t('Установить', 'Install')) : <>
        <Button disabled={disabled || !selected} onClick={() => void perform('binaries')}>{t('Исполняемые файлы', 'Executables')}</Button>
        {mutate(source === 'snap' ? 'refresh' : 'reinstall', source === 'snap' ? t('Обновить', 'Update') : t('Переустановить', 'Reinstall'))}
        {mutate('remove', t('Удалить', 'Remove'))}
        {mutate('purge', t('Полное удаление', 'Purge'))}
      </>}
      {job && <Button disabled={disabled} onClick={() => void perform('job')}>{t('Журнал операции', 'Operation log')}</Button>}
    </Frame>
    {message && <Frame className="package-output" boxShadow="$in"><pre>{message}</pre></Frame>}
    <Frame className="app-status" role={error ? 'alert' : 'status'}>{error || (busy ? t('Загрузка…', 'Loading…') : selected?.id ?? String(rows.length))}</Frame>
    {confirmation && <Frame className="app-modal-backdrop">
      <Modal title={confirmation.title} role="alertdialog" aria-modal="true" hasWindowButton={false} dragOptions={{ disabled: true }}>
        <Modal.Content>
          <p>{selected?.id} · {sourceLabel}</p>
          {confirmation.action === 'purge' && <p>{t('Будут удалены данные, которыми управляет пакетный менеджер.',
            'Data managed by this package manager will be removed.')}</p>}
          <Frame className="app-toolbar">
            <Button onClick={() => setConfirmation(undefined)}>{t('Отмена', 'Cancel')}</Button>
            <Button onClick={() => void perform(confirmation.action)}>{confirmation.title}</Button>
          </Frame>
        </Modal.Content>
      </Modal>
    </Frame>}
  </Frame>;
}

createRoot(document.getElementById('root')!).render(<PackageManager/>);
