import { useEffect, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '@react95/core/Button';
import { Frame } from '@react95/core/Frame';
import { Tab } from '@react95/core/Tab';
import { Tabs } from '@react95/core/Tabs';
import { Refresh } from '@react95/icons/Refresh';
import { useShell } from '@cld-os/web-apps-sdk';
import { useHostRequest } from '@cld-os/web-apps-sdk';
import './style.css';

type Disk = { id: string; values: string[] };
type Smart = { health: number | null; passed?: boolean; kind: string; sensors: Record<string, number>;
  defects: Record<string, number>; hours?: number; report: string };
type Sample = { read: number; write: number; time: number };
type Rate = Pick<Sample, 'read' | 'write'>;
const readColor = '#83d5dd';
const writeColor = '#e8bc68';
const speed = (value: number) => value >= 1024 ** 2 ? (value / 1024 ** 2).toFixed(1) + ' MiB/s' : Math.round(value / 1024) + ' KiB/s';

function Chart({ samples, label }: { samples: Rate[]; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    function draw() {
      const scale = devicePixelRatio;
      const { clientWidth: width, clientHeight: height } = canvas;
      if (!width || !height) return;
      canvas.width = width * scale; canvas.height = height * scale;
      const ctx = canvas.getContext('2d')!;
      ctx.scale(scale, scale); ctx.fillStyle = '#14252c'; ctx.fillRect(0, 0, width, height);
      ctx.strokeStyle = '#29454b'; ctx.beginPath();
      for (let i = 1; i < 10; i++) { ctx.moveTo(width * i / 10, 0); ctx.lineTo(width * i / 10, height); }
      for (let i = 1; i < 5; i++) { ctx.moveTo(0, height * i / 5); ctx.lineTo(width, height * i / 5); }
      ctx.stroke();
      const peak = Math.max(1024, ...samples.flatMap(rate => [rate.read, rate.write]));
      for (const [key, color] of [['read', readColor], ['write', writeColor]] as const) {
        ctx.strokeStyle = color; ctx.beginPath();
        samples.forEach((sample, index) => {
          const x = width * (60 - samples.length + index) / 59;
          const y = height - 2 - (height - 4) * sample[key] / peak;
          if (index) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        });
        ctx.stroke();
      }
      ctx.fillStyle = '#def1ec'; ctx.font = '11px monospace'; ctx.fillText(speed(peak), 5, 14);
    }
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [samples]);
  return <canvas ref={ref} role="img" aria-label={label}/>;
}

function DiskMonitor() {
  const { connected, t } = useShell();
  const request = useHostRequest();
  const [rows, setRows] = useState<Disk[]>([]);
  const [disk, setDisk] = useState('');
  const [smart, setSmart] = useState<Smart>();
  const [page, setPage] = useState('smart');
  const [samples, setSamples] = useState<Rate[]>([]);
  const [error, setError] = useState('');
  const overview = t('Состояние', 'Health');
  const activity = t('Чтение и запись', 'Read and write');
  const report = t('Отчёт SMART', 'SMART report');
  const selected = rows.find(row => row.id === disk);
  const last = samples.at(-1);
  function refresh() {
    setError('');
    void request<{ rows: Disk[] }>('list').then(reply => {
      setRows(reply.rows);
      setDisk(current => reply.rows.some(row => row.id === current) ? current : reply.rows.find(row => row.values[1] === 'disk')?.id ?? '');
    }, failure => setError(failure.message));
  }
  useEffect(() => { if (connected) refresh(); }, [connected]);
  useEffect(() => {
    if (!connected || !disk) return;
    let active = true;
    setSmart(undefined); setError('');
    void request<Smart>('smart', { target: disk }).then(result => { if (active) setSmart(result); },
      failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [request, connected, disk]);
  useEffect(() => {
    setSamples([]);
    if (!connected || !disk || page !== 'activity') return;
    let active = true;
    let timer = 0;
    let old: Sample | undefined;
    async function poll() {
      try {
        const { sample } = await request<{ sample: Sample }>('activity', { target: disk });
        if (!active) return;
        if (old && sample.time > old.time && sample.read >= old.read && sample.write >= old.write) {
          const elapsed = sample.time - old.time;
          const rate = { read: (sample.read - old.read) / elapsed, write: (sample.write - old.write) / elapsed };
          setSamples(history => [...history.slice(-59), rate]);
        }
        old = sample;
        timer = window.setTimeout(poll, 1000);
      } catch (failure) { if (active) setError((failure as Error).message); }
    }
    void poll();
    return () => { active = false; clearTimeout(timer); };
  }, [request, connected, disk, page]);
  return <Frame className="standard-app disk-console" onContextMenu={(event: MouseEvent) => event.preventDefault()}>
    <Frame className="app-toolbar"><Button onClick={refresh} disabled={!connected}><Refresh variant="16x16_4"/>
      {t('Обновить', 'Refresh')}</Button><strong>{disk}</strong></Frame>
    <Frame className="disk-inventory" boxShadow="$in">
      <table><thead><tr><th>{t('Устройство', 'Device')}</th><th>{t('Тип', 'Type')}</th><th>{t('Размер', 'Size')}</th>
        <th>{t('Занято', 'Used')}</th><th>{t('Подключение', 'Mounts')}</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.id} className={disk === row.id ? 'selected' : ''}>
          <td className={row.values[1] === 'part' ? 'disk-partition' : undefined}>{row.values[1] === 'disk' ? <Frame as="button" type="button" onClick={() => setDisk(row.id)}
            aria-pressed={disk === row.id}>{row.id}</Frame> : row.id}</td>
          <td>{row.values[7] || row.values[3] || row.values[1]}</td><td>{row.values[2]}</td><td>{row.values[4]}</td><td>{row.values[5]}</td>
        </tr>)}</tbody>
      </table>
    </Frame>
    <Tabs key={overview} className="disk-tabs" defaultActiveTab={page === 'activity' ? activity : page === 'report' ? report : overview}
      onChange={title => setPage(title === activity ? 'activity' : title === report ? 'report' : 'smart')}>
      <Tab title={overview}>
        <Frame className="disk-health">
          <dl><dt>{t('Тип накопителя', 'Drive type')}</dt><dd>{smart?.kind || selected?.values[7] || '—'}</dd>
            <dt>{t('Модель', 'Model')}</dt><dd>{selected?.values[6] || '—'}</dd>
            <dt>{t('Здоровье (оценка)', 'Estimated health')}</dt><dd>{smart?.health != null ? smart.health + '%' : '—'}</dd>
            <dt>SMART</dt><dd>{smart?.passed == null ? '—' : !smart.passed ? t('Ошибка', 'Failed') :
              Object.values(smart.defects).some(Boolean) ? t('Есть дефекты секторов', 'Sector defects reported') : t('Исправен', 'Passed')}</dd>
            {smart?.hours != null && <><dt>{t('Наработка', 'Power-on hours')}</dt><dd>{smart.hours} h</dd></>}
          </dl>
          <dl>{Object.entries(smart?.sensors ?? {}).map(([name, value]) => <Frame key={name}>
            <dt>{name === 'temperature' ? t('Температура', 'Temperature') : t('Датчик', 'Sensor') + ' ' + name.split('_').at(-1)}</dt>
            <dd>{value} °C</dd>
          </Frame>)}
            {smart?.defects['5'] != null && <><dt>{t('Переназначенные', 'Reallocated sectors')}</dt><dd>{smart.defects['5']}</dd></>}
            {smart?.defects['197'] != null && <><dt>{t('Ожидающие', 'Pending sectors')}</dt><dd>{smart.defects['197']}</dd></>}
            {smart?.defects['198'] != null && <><dt>{t('Неисправимые', 'Uncorrectable sectors')}</dt><dd>{smart.defects['198']}</dd></>}
          </dl>
        </Frame>
      </Tab>
      <Tab title={activity}>
        <Frame className="disk-activity-chart">
          <Chart samples={samples} label={activity}/>
          <span><i style={{ background: readColor }}/>{t('Чтение', 'Read')} · {last ? speed(last.read) : '—'}</span>
          <span><i style={{ background: writeColor }}/>{t('Запись', 'Write')} · {last ? speed(last.write) : '—'}</span>
        </Frame>
      </Tab>
      <Tab title={report}><pre>{smart?.report || '—'}</pre></Tab>
    </Tabs>
    <Frame className="app-status" role={error ? 'alert' : 'status'}>{error || disk || t('Выберите диск', 'Select a disk')}</Frame>
  </Frame>;
}

createRoot(document.getElementById('root')!).render(<DiskMonitor/>);
