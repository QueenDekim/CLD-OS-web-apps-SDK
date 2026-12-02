import { useEffect, useState } from 'react';
import type { MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '@react95/core/Button';
import { Dropdown } from '@react95/core/Dropdown';
import { Frame } from '@react95/core/Frame';
import { Input } from '@react95/core/Input';
import { Save } from '@react95/icons/Save';
import { useShell, useAppState } from '@cld-os/web-apps-sdk';
import { useHostRequest } from '@cld-os/web-apps-sdk';
import { useFollowTail } from '@cld-os/web-apps-sdk';
import './style.css';

type Capture = { capture: string; running: boolean };
type Status = { size: number; running: boolean; packets?: string[]; error?: string };
const factors = [0, 1, 60, 3600];

function NetworkAnalyzer() {
  const { connected, t } = useShell();
  const request = useHostRequest();
  const [identifier, setIdentifier, ready] = useAppState('capture', '');
  const [adapters, setAdapters] = useState<string[]>([]);
  const [adapter, setAdapter] = useState('');
  const [mode, setMode] = useState(0);
  const [amount, setAmount] = useState('30');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>();
  const [error, setError] = useState('');
  const tail = useFollowTail<HTMLDivElement>(status?.packets);
  const modes = [t('До остановки', 'Until stopped'), t('Секунды', 'Seconds'), t('Минуты', 'Minutes'), t('Часы', 'Hours')];
  const duration = Number(amount) * factors[mode];
  useEffect(() => {
    if (!connected || !ready) return;
    void request<{ rows: { id: string }[]; capture?: string }>('list').then(({ rows, capture }) => {
      const names = rows.map(row => row.id);
      setAdapters(names); setAdapter(current => current || names[0] || '');
      if (capture) setIdentifier(current => current || capture);
    }, failure => setError(failure.message));
  }, [connected, ready, request]);
  useEffect(() => {
    if (!connected || !ready || !identifier) return;
    let open = true;
    let timer = 0;
    let previous: Status | undefined;
    async function poll() {
      try {
        const next = await request<Status>('status', { capture: identifier, size: previous?.size, running: previous?.running });
        if (!open) return;
        previous = { ...next, packets: next.packets ?? previous?.packets };
        setStatus(previous);
        if (next.running) timer = window.setTimeout(poll, 1050);
      } catch (failure) {
        if (open) setError((failure as Error).message);
      }
    }
    void poll();
    return () => { open = false; clearTimeout(timer); };
  }, [identifier, ready, connected, request]);

  async function perform(work: () => Promise<void>) {
    setBusy(true); setError('');
    try { await work(); }
    catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }
  const start = () => void perform(async () => {
    const result = await request<Capture>('start', { target: adapter, duration });
    setStatus({ running: true, size: 0 });
    tail.jump();
    setIdentifier(result.capture);
  });
  const stop = () => void perform(async () => { await request('stop', { capture: identifier }); });
  const save = () => void perform(async () => {
    const parts: Uint8Array<ArrayBuffer>[] = [];
    let offset = 0;
    let size = 0;
    do {
      const result = await request<{ chunk: string; size: number }>('export', { capture: identifier, offset });
      const part = Uint8Array.from(atob(result.chunk), byte => byte.charCodeAt(0));
      size = result.size;
      if (!part.length) throw new Error(t('Захват больше недоступен', 'The capture is no longer available'));
      parts.push(part);
      offset += part.length;
    } while (offset < size);
    const url = URL.createObjectURL(new Blob(parts, { type: 'application/vnd.tcpdump.pcap' }));
    const link = document.createElement('a');
    link.href = url; link.download = 'capture-' + identifier.slice(0, 8) + '.pcap'; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  });
  const locked = !connected || !ready || busy || status?.running;
  return <Frame className="standard-app net-capture" onContextMenu={(event: MouseEvent) => event.preventDefault()}>
    <Frame className="app-toolbar">
      <label>{t('Интерфейс', 'Interface')}<Dropdown options={adapters} value={adapter} disabled={locked}
        onChange={event => setAdapter(event.currentTarget.value)}/></label>
      <label>{t('Длительность', 'Duration')}<Dropdown options={modes} value={modes[mode]} disabled={locked}
        onChange={event => setMode(modes.indexOf(event.currentTarget.value))}/></label>
      {!!mode && <Input aria-label={t('Продолжительность', 'Length')} type="number" min={1} max={86400 / factors[mode]}
        value={amount} disabled={locked} onChange={event => setAmount(event.currentTarget.value)}/>}
    </Frame>
    <Frame className="app-toolbar">
      <Button disabled={locked || !adapter || !Number.isInteger(duration) || (mode !== 0 && !(duration > 0 && duration <= 86400))}
        onClick={start}>{t('Начать', 'Start')}</Button>
      <Button disabled={busy || !status?.running} onClick={stop}>{t('Остановить', 'Stop')}</Button>
      <Button disabled={busy || status?.running || !status?.size} onClick={save}><Save variant="16x16_4"/>
        {t('Экспорт PCAP', 'Export PCAP')}</Button>
    </Frame>
    <Frame boxShadow="$in" className="capture-packets" aria-label={t('Пакеты', 'Packets')} ref={tail.ref}
      onScroll={tail.scroll} tabIndex={0}>
      <pre>{status?.packets?.join('\n') || t('Ожидание пакетов', 'Waiting for packets')}</pre>
    </Frame>
    {!tail.following && <Button onClick={tail.jump}>{t('В конец', 'Jump to end')}</Button>}
    <Frame className="app-status" role={error || status?.error ? 'alert' : 'status'}>
      {error || status?.error || (status?.running ? t('Захват выполняется', 'Capturing') : t('Захват остановлен', 'Capture stopped'))}
      {!!status?.size && <> · {Math.ceil(status.size / 1024)} KiB</>}
    </Frame>
  </Frame>;
}

createRoot(document.getElementById('root')!).render(<NetworkAnalyzer/>);
