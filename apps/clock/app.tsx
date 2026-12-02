import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '@react95/core/Button';
import { Frame } from '@react95/core/Frame';
import { Tabs } from '@react95/core/Tabs';
import { Tab } from '@react95/core/Tab';
import { Input } from '@react95/core/Input';
import { useAppState, useShell } from '@cld-os/web-apps-sdk';
import './style.css';

type Counter = { time: number; started?: number };
const initialTimer = { time: 60000 };
const pad = (value: number) => String(value).padStart(2, '0');
function format(ms: number, partial: boolean) {
  const seconds = partial ? Math.floor(ms / 1000) : Math.ceil(ms / 1000);
  const minutes = pad(Math.floor(seconds / 60) % 60);
  const hours = Math.floor(seconds / 3600);
  return `${hours ? `${pad(hours)}:` : ''}${minutes}:${pad(seconds % 60)}${partial ? `.${pad(Math.floor(ms % 1000 / 10))}` : ''}`;
}

function Clock() {
  const { t, language } = useShell();
  const [tab, setTab, restored] = useAppState<'clock' | 'watch' | 'timer'>('tab', 'clock');
  const [now, setNow] = useState(() => Date.now());
  const [stopwatch, setStopwatch] = useAppState<Counter>('stopwatch', { time: 0 });
  const [timer, setTimer] = useAppState<Counter>('timer', initialTimer);
  const [minutes, setMinutes] = useAppState('minutes', '1');
  const [seconds, setSeconds] = useAppState('seconds', '0');
  const [done, setDone] = useAppState('done', false);
  const duration = (Number(minutes) * 60 + Number(seconds)) * 1000;
  const remaining = Math.max(0, timer.time - (timer.started ? Math.max(0, now - timer.started) : 0));
  const elapsed = stopwatch.time + (stopwatch.started ? Math.max(0, now - stopwatch.started) : 0);

  useEffect(() => {
    const update = () => setNow(Date.now());
    const interval = setInterval(update, stopwatch.started || timer.started ? 40 : 250);
    document.addEventListener('visibilitychange', update);
    return () => { clearInterval(interval); document.removeEventListener('visibilitychange', update); };
  }, [stopwatch.started, timer.started]);
  useEffect(() => {
    if (timer.started && !remaining) { setTimer({ time: 0 }); setDone(true); }
  }, [remaining, timer.started]);

  const modes = [['clock', t('Часы', 'Clock')], ['watch', t('Секундомер', 'Stopwatch')], ['timer', t('Таймер', 'Timer')]] as const;
  function face(mode: typeof modes[number][0]) {
    return <Frame className="clock-content">
    <Frame className="clock-face">
      {mode === 'clock' && <>
        <output>{new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(now)}</output>
        <span>{new Intl.DateTimeFormat(language, { dateStyle: 'full' }).format(now)}</span>
      </>}
      {mode === 'watch' && <output>{format(elapsed, true)}</output>}
      {mode === 'timer' && <output>{format(remaining, false)}</output>}
    </Frame>
    {mode === 'watch' && <Frame className="app-toolbar clock-actions">
      <Button onClick={() => {
        const start = Date.now();
        setNow(start);
        setStopwatch(current => current.started ? { time: current.time + start - current.started } : { ...current, started: start });
      }}>{stopwatch.started ? t('Стоп', 'Stop') : t('Старт', 'Start')}</Button>
      <Button onClick={() => setStopwatch({ time: 0 })}>{t('Сброс', 'Reset')}</Button>
    </Frame>}
    {mode === 'timer' && <>
      <Frame className="app-toolbar clock-actions">
        <label>{t('Минуты', 'Minutes')} <Input type="number" min={0} max={599} value={minutes} disabled={!!timer.started} onChange={event => {
          const value = event.currentTarget.value;
          if (!/^\d{0,3}$/.test(value) || Number(value) > 599) return;
          setMinutes(value); setTimer({ time: (Number(value) * 60 + Number(seconds)) * 1000 }); setDone(false);
        }}/></label>
        <label>{t('Секунды', 'Seconds')} <Input type="number" min={0} max={59} value={seconds} disabled={!!timer.started} onChange={event => {
          const value = event.currentTarget.value;
          if (!/^\d{0,2}$/.test(value) || Number(value) > 59) return;
          setSeconds(value); setTimer({ time: (Number(minutes) * 60 + Number(value)) * 1000 }); setDone(false);
        }}/></label>
      </Frame>
      <Frame className="app-toolbar clock-actions">
        <Button disabled={!duration} onClick={() => {
          const start = Date.now();
          setNow(start); setDone(false);
          setTimer(current => current.started ? { time: Math.max(0, current.time - (start - current.started)) }
            : { time: current.time || duration, started: start });
        }}>{timer.started ? t('Пауза', 'Pause') : t('Старт', 'Start')}</Button>
        <Button onClick={() => { setTimer({ time: duration }); setDone(false); }}>{t('Сброс', 'Reset')}</Button>
      </Frame>
    </>}
    {done && <Frame className="app-status clock-done" role="status">{t('Время вышло', 'Time is up')}</Frame>}
    </Frame>;
  }
  return <Frame className="standard-app clock-app">
    {restored && <Tabs key={language} className="clock-tabs" aria-label={t('Режим', 'Mode')}
      defaultActiveTab={modes.find(([mode]) => mode === tab)?.[1]} onChange={title => {
        const match = modes.find(([, label]) => label === title);
        if (match) setTab(match[0]);
      }}>
      {modes.map(([mode, title]) => <Tab key={mode} title={title}>{face(mode)}</Tab>)}
    </Tabs>}
  </Frame>;
}

createRoot(document.getElementById('root')!).render(<Clock/>);
