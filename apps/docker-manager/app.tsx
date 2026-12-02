import { listenToShell } from '@cld-os/web-apps-sdk';
import { postToShell } from '@cld-os/web-apps-sdk';
import { useFollowTail } from '@cld-os/web-apps-sdk';
import { useEffect, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '@react95/core/Button';
import { Frame } from '@react95/core/Frame';
import { Fieldset } from '@react95/core/Fieldset';
import { Input } from '@react95/core/Input';
import { Modal } from '@react95/core/Modal';
import { TitleBar } from '@react95/core/TitleBar';
import { Taskman100 } from '@react95/icons/Taskman100';
import { Packager } from '@react95/icons/Packager';
import { Network } from '@react95/icons/Network';
import { Shell328 } from '@react95/icons/Shell328';
import { Refresh } from '@react95/icons/Refresh';
import { shellOrigin, useShell } from '@cld-os/web-apps-sdk';
import { adminLabel } from '../_shared/admin-language';
import './style.css';

const views = {
  list: { title: 'Containers', icon: Taskman100, columns: ['Name', 'Image', 'Status', 'Published ports'] },
  images: { title: 'Images', icon: Packager, columns: ['Repository', 'Tag', 'Size'] },
  networks: { title: 'Networks', icon: Network, columns: ['Name', 'Driver', 'Scope'] },
  volumes: { title: 'Volumes', icon: Shell328, columns: ['Name', 'Driver', 'Scope'] },
};
const labels: Record<string, string> = { inspect: 'Inspect', stats: 'Resource usage', logs: 'Logs', start: 'Start', stop: 'Stop',
  restart: 'Restart', pause: 'Pause', unpause: 'Resume', rename: 'Rename…', rm: 'Remove container…', 'pull-image': 'Pull image…',
  'remove-image': 'Remove image…', job: 'Pull log' };
type View = keyof typeof views;
type Row = { id: string; values: string[] };
type Reply = { rows?: Row[]; details?: Record<string, string | null>; text?: string; job?: string; missing?: string;
  logJob?: string; pending?: boolean };
type Command = { action: string; target: string; name?: string };
const isView = (action: string): action is View => Object.prototype.hasOwnProperty.call(views, action);
const rowKey = (view: View, row: Row) => view === 'images' ? JSON.stringify([row.id, row.values[0], row.values[1]]) : row.id;
const clock = 15_000;

function DockerManager() {
  const { connected, language, t } = useShell();
  const l = (text: string) => adminLabel(language, text);
  const [view, setView] = useState<View>('list');
  const [rows, setRows] = useState<Row[]>([]);
  const [selected, select] = useState<Row>();
  const [response, setResponse] = useState<Reply>({});
  const [operation, setOperation] = useState('');
  const [query, setQuery] = useState('');
  const [image, setImage] = useState('');
  const [rename, setRename] = useState('');
  const [dialog, setDialog] = useState<Command>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<{ id: string; command: Command; timer: number }>();
  const location = views[view];
  const tail = useFollowTail<HTMLDivElement>(response.text);
  const followingLog = operation === 'logs' || operation === 'job';
  const shown = rows.filter(row => row.values.join(' ').toLowerCase().includes(query.trim().toLowerCase()));

  function send(command: Command) {
    if (!shellOrigin || request.current) return;
    const id = crypto.randomUUID();
    const timer = window.setTimeout(() => {
      request.current = undefined; setBusy(false); setError(l('The host did not answer in time'));
    }, clock);
    request.current = { id, command, timer };
    setBusy(true); setError('');
    postToShell({ kind: 'cld:host-admin', id, payload: { section: 'docker', ...command } }, shellOrigin);
  }

  function read(action: string, target = selected?.id ?? '') {
    send({ action, target });
  }

  useEffect(() => {
    function receive(event: MessageEvent) {
      const pending = request.current;
      if (!pending || event.origin !== shellOrigin || event.source !== window.parent
          || event.data?.kind !== 'cld:host-admin-result' || event.data.id !== pending.id) return;
      window.clearTimeout(pending.timer); request.current = undefined; setBusy(false);
      if (event.data.error) { setError(event.data.error); return; }
      const result: Reply = event.data.value;
      if (isView(pending.command.action)) {
        const list = result.rows ?? [];
        setRows(list);
        select(row => row && list.find(value => rowKey(view, value) === rowKey(view, row)));
        if (result.missing) setResponse(result);
      } else if (pending.command.action === 'log-state') {
        setOperation('logs');
        setResponse({ ...result, logJob: result.pending ? pending.command.target : undefined });
      } else {
        setOperation(pending.command.action); setResponse(result);
        if (!['inspect', 'stats', 'logs', 'pull-image', 'job'].includes(pending.command.action)) {
          read(view);
        }
      }
    }
    const stopListening = listenToShell(receive);
    return () => stopListening();
  }, [view]);
  useEffect(() => {
    if (connected) read('list');
    return () => { if (request.current) window.clearTimeout(request.current.timer); };
  }, [connected]);
  useEffect(() => {
    if (!response.logJob || !response.pending || busy || view !== 'list') return;
    const timer = window.setTimeout(() => read('log-state', response.logJob), 1000);
    return () => window.clearTimeout(timer);
  }, [response, busy, view]);
  function open(next: View) {
    if (busy) return;
    setView(next); setRows([]); select(undefined); setResponse({}); setQuery(''); setOperation('');
    read(next);
  }
  function choose(row: Row) {
    select(row); setResponse({}); setError(''); tail.jump();
  }
  function command(action: string) {
    if (!selected) return;
    if (['inspect', 'stats', 'logs'].includes(action)) read(action);
    else {
      setRename(selected.values[0]);
      setDialog({ action, target: selected.id });
    }
  }

  return <Frame className="docker-app" onContextMenu={(event: MouseEvent) => event.preventDefault()}>
    <Frame className="docker-toolbar" role="toolbar" aria-label={l('Docker objects')}>
      {(Object.keys(views) as View[]).map(id => {
        const { icon: Icon, title } = views[id];
        return <Button key={id} type="button" className="docker-mode" aria-pressed={view === id} disabled={!connected || busy}
          onClick={() => open(id)}><Icon width={20} height={20}/>{l(title)}</Button>;
      })}
    </Frame>
    <Frame className="docker-actions">
      <Input aria-label={l('Filter')} value={query} onChange={event => setQuery(event.currentTarget.value)} placeholder={l('Filter ' + location.title.toLowerCase())}/>
      <Button className="docker-refresh" disabled={busy || !connected} onClick={() => read(view)}><Refresh variant="16x16_4"/>{l('Refresh')}</Button>
      {view === 'images' && <>
        <Input aria-label={l('Image reference')} value={image} maxLength={255} placeholder="repository:tag" onChange={event => setImage(event.currentTarget.value)}/>
        <Button disabled={!image.trim() || busy || !connected} onClick={() => setDialog({ action: 'pull-image', target: image.trim() })}>{l('Pull image…')}</Button>
        <Button disabled={!selected || busy} onClick={() => command('remove-image')}>{l('Remove image…')}</Button>
      </>}
    </Frame>
    <Frame className="docker-catalog" data-docker-view={view} boxShadow="$in">
      <table aria-label={l(location.title)}>
        <thead><tr>{location.columns.map(label => <th key={label}>{l(label)}</th>)}</tr></thead>
        <tbody>{shown.map(row => <tr key={rowKey(view, row)} className={selected && rowKey(view, selected) === rowKey(view, row) ? 'active' : ''}
          onClick={() => choose(row)} onDoubleClick={() => { if (view === 'list' && !busy) read('inspect', row.id); }}>
          {row.values.map((value, index) => <td key={index} title={value}>
            {index === 0 ? <Frame as="button" type="button" onClick={() => choose(row)}>{value}</Frame> : value || '—'}
          </td>)}
        </tr>)}</tbody>
      </table>
      {!shown.length && <p>{busy ? l('Loading…') : l('No entries')}</p>}
    </Frame>
    {view === 'list' && selected && <Fieldset legend={selected.values[0]} className="docker-controls">
      <Frame className="docker-inspect">{['inspect', 'stats', 'logs'].map(action =>
        <Button key={action} disabled={busy} aria-pressed={operation === action} onClick={() => command(action)}>{l(labels[action])}</Button>)}</Frame>
      <Frame className="docker-lifecycle">{['start', 'stop', 'restart', 'pause', 'unpause', 'rename', 'rm'].map(action =>
        <Button key={action} disabled={busy} onClick={() => command(action)}>{l(labels[action])}</Button>)}</Frame>
    </Fieldset>}
    {(error || response.missing || response.details || response.text != null || response.job || response.logJob) && <Frame className="docker-output" boxShadow="$in"
      ref={followingLog ? tail.ref : undefined} onScroll={followingLog ? tail.scroll : undefined}>
      <header>{l(labels[operation] ?? 'Docker')}{followingLog && !tail.following && <Button onClick={tail.jump}>{t('В конец', 'Jump to end')}</Button>}</header>
      {error && <p role="alert">{error}</p>}
      {response.missing && <p role="alert">{t('Не установлен пакет', 'Required package is missing:')} {response.missing}</p>}
      {response.details && <dl>{Object.entries(response.details).map(([name, value]) => <div key={name}><dt>{l(name)}</dt><dd>{value || '—'}</dd></div>)}</dl>}
      {response.text != null && <pre tabIndex={0}>{l(response.text) || (response.pending ? '' : l('Operation completed'))}</pre>}
      {response.pending && <p>{l('Reading container logs…')}</p>}
      {response.job && <Button disabled={busy} onClick={() => read('job', response.job)}>{l('View pull log')}</Button>}
    </Frame>}
    <Frame className="app-status" role="status">{busy ? l('Working…') : l(location.title) + ' · ' + shown.length}</Frame>
    {dialog && <Frame className="app-modal-backdrop"><Modal hasWindowButton={false} title={l(labels[dialog.action])}
      dragOptions={{ disabled: true }} titleBarOptions={<TitleBar.Close aria-label={l('Close')} onClick={() => setDialog(undefined)}/>}>
      <Modal.Content><p>{dialog.action === 'pull-image' ? dialog.target : selected?.values[0]}</p>
        {dialog.action === 'rename' && <Input aria-label={l('New container name')} value={rename} maxLength={64}
          onChange={event => setRename(event.currentTarget.value)}/>}
        <Frame className="app-toolbar">
          <Button disabled={dialog.action === 'rename' && !rename.trim()} onClick={() => {
            send(dialog.action === 'rename' ? { ...dialog, name: rename.trim() } : dialog); setDialog(undefined);
          }}>{l('Apply')}</Button><Button onClick={() => setDialog(undefined)}>{l('Cancel')}</Button>
        </Frame>
      </Modal.Content>
    </Modal></Frame>}
  </Frame>;
}
createRoot(document.getElementById('root')!).render(<DockerManager/>);
