import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '@react95/core/Button';
import { Frame } from '@react95/core/Frame';
import { Fieldset } from '@react95/core/Fieldset';
import { MsDos } from '@react95/icons/MsDos';
import { useShell } from '@cld-os/web-apps-sdk';
import './style.css';

function Game() {
  const { t } = useShell();
  const frame = useRef<HTMLIFrameElement>(null);
  const [running, setRunning] = useState(false);
  const [state, setState] = useState<'idle' | 'loading' | 'playing' | 'error'>('idle');
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      if (event.data?.kind === 'doom:ready') setState('playing');
      if (event.data?.kind === 'doom:error') setState('error');
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, []);
  function start() { setState('loading'); setRunning(true); }
  function stop() { setRunning(false); setState('idle'); }
  return <Frame className="doom-app" onContextMenu={(event: React.MouseEvent) => event.preventDefault()}>
    <Frame className="doom-toolbar">
      <Button disabled={running} onClick={start}>{t('Запустить DOOM', 'Play DOOM')}</Button>
      <Button disabled={!running} onClick={stop}>{t('Остановить', 'Stop')}</Button>
    </Frame>
    <Frame className="doom-screen" boxShadow="$in">
      {running ? <iframe ref={frame} title="DOOM" src="./game.html" onLoad={() => frame.current?.focus()}/> : <Frame className="doom-intro">
        <Frame className="doom-title"><MsDos variant="32x32_32"/><strong>DOOM</strong></Frame>
        <div>Knee-Deep in the Dead</div>
        <Fieldset legend={t('Управление', 'Controls')}>
          <dl>
            <div><dt><kbd>↑ ↓ ← →</kbd></dt><dd>{t('Движение', 'Move')}</dd></div>
            <div><dt><kbd>Ctrl</kbd></dt><dd>{t('Огонь', 'Fire')}</dd></div>
            <div><dt><kbd>Space</kbd></dt><dd>{t('Действие', 'Use')}</dd></div>
            <div><dt><kbd>Esc</kbd></dt><dd>{t('Меню', 'Menu')}</dd></div>
          </dl>
        </Fieldset>
      </Frame>}
    </Frame>
    <Frame className="app-status" role="status">{state === 'loading' ? t('Загрузка wasm-doom…', 'Loading wasm-doom…')
      : state === 'error' ? t('Не удалось загрузить wasm-doom', 'Could not load wasm-doom')
      : state === 'playing' ? 'Knee-Deep in the Dead' : t('Shareware-эпизод', 'Shareware episode')}</Frame>
  </Frame>;
}

createRoot(document.getElementById('root')!).render(<Game/>);
