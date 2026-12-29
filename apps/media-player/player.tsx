import { postToShell, shellOrigin as shell, useAppState, useShell } from '@cld-os/web-apps-sdk';
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { Frame } from '@react95/core/Frame';
import { Button } from '@react95/core/Button';
import { Range } from '@react95/core/Range';
import { List } from '@react95/core/List';
import { FolderOpen } from '@react95/icons/FolderOpen';
import { Sndvol32300 } from '@react95/icons/Sndvol32300';
import './style.css';

const labels = {
  ru: ['Открыть файл…', 'Воспроизвести', 'Пауза', 'Перемотка', 'Громкость', 'Формат файла не поддерживается браузером',
    'Остановить', 'Назад на 10 секунд', 'Вперёд на 10 секунд', 'Выключить звук', 'Включить звук'],
  en: ['Open File…', 'Play', 'Pause', 'Seek', 'Volume', 'This media format is unsupported by the browser',
    'Stop', 'Back 10 seconds', 'Forward 10 seconds', 'Mute', 'Unmute'],
};
const format = (value: number) => `${Math.floor(value / 60)}:${String(Math.floor(value % 60)).padStart(2, '0')}`;

function Player() {
  const media = useRef<HTMLVideoElement>(null);
  const { language, audio: master, mediaFile: file, canOpenMedia, busy, documentRequest } = useShell();
  const [menu, setMenu] = useState<{ x: number; y: number }>();
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useAppState('volume', 80);
  const [muted, setMuted] = useAppState('muted', false);
  const [saved, setSaved, stateReady] = useAppState('playback', { handle: '', position: 0, playing: false });
  const initialized = useRef<string>();
  const [failed, setFailed] = useState(false);
  const [openError, setOpenError] = useState('');
  useLayoutEffect(() => {
    initialized.current = undefined;
    setPlaying(false);
    setPosition(0);
    setDuration(0);
    setFailed(false);
    setOpenError('');
  }, [file]);
  useEffect(() => {
    if (media.current) media.current.volume = volume * master.volume / 10000;
  }, [volume, master.volume, file]);
  useEffect(() => {
    const element = media.current;
    if (!file || !element || !stateReady || !duration || initialized.current === file.url) return;
    initialized.current = file.url;
    if (saved.handle === file.handle) element.currentTime = Math.min(duration, saved.position);
    if (saved.handle === file.handle ? saved.playing : file.autoplay) void element.play().catch(() => {});
    else setSaved({ handle: file.handle ?? '', position: element.currentTime, playing: false });
  }, [duration, file, saved, stateReady]);
  const [open, play, pause, seek, loudness, unsupported, stop, rewind, forward, mute, unmute] = labels[language];
  const ready = !!file && !failed;
  useEffect(() => {
    if (!menu) return;
    const dismiss = (event: Event) => {
      if (event.type !== 'pointerdown' || !(event.target as Element)?.closest('.player-menu')) setMenu(undefined);
    };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenu(undefined); };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    window.addEventListener('blur', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('blur', dismiss);
    };
  }, [menu]);
  function skip(seconds: number) {
    if (media.current) media.current.currentTime = Math.max(0, Math.min(duration, media.current.currentTime + seconds));
  }
  async function openFile() {
    setMenu(undefined);
    setOpenError('');
    const result = await documentRequest({ action: 'open', format: 'media' });
    if (result?.error) setOpenError(result.error);
  }
  function record(element: HTMLVideoElement) {
    setPosition(element.currentTime);
    if (file && initialized.current === file.url) {
      setSaved({ handle: file.handle ?? '', position: element.currentTime, playing: !element.paused && !element.ended });
    }
  }
  return <Frame className="player" onContextMenu={(event: MouseEvent) => event.preventDefault()}>
    <video key={file?.url} ref={media} src={file?.url} muted={muted || master.muted} playsInline preload="metadata"
      onContextMenu={event => {
        event.preventDefault();
        setMenu({ x: Math.max(0, Math.min(event.clientX, innerWidth - 185)), y: Math.max(0, Math.min(event.clientY, innerHeight - 88)) });
      }}
      onPlay={event => { setPlaying(true); record(event.currentTarget); }}
      onPause={event => { setPlaying(false); record(event.currentTarget); }}
      onTimeUpdate={event => record(event.currentTarget)} onSeeked={event => record(event.currentTarget)}
      onError={event => {
        setFailed(true);
        const code = event.currentTarget.error?.code;
        if (shell && file?.autoplay && (code === 3 || code === 4)) {
          postToShell({ kind: 'cld:media-unsupported', handle: file.handle }, shell);
        }
      }}
      onLoadedMetadata={event => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}/>
    {menu && <Frame className="player-menu" bgColor="$material" boxShadow="$out" style={{ left: menu.x, top: menu.y }}>
      <List aria-label={language === 'en' ? 'Media controls' : 'Управление воспроизведением'}>
        <List.Item disabled={!ready} onClick={() => {
          setMenu(undefined);
          if (playing) media.current?.pause();
          else void media.current?.play().catch(() => setFailed(true));
        }}>{playing ? pause : play}</List.Item>
        <List.Item onClick={() => { setMenu(undefined); setMuted(value => !value); }}>{muted ? unmute : mute}</List.Item>
        <List.Item disabled={!canOpenMedia || busy} onClick={() => void openFile()}>{open}</List.Item>
      </List>
    </Frame>}
    <Frame className="timeline">
      <Range aria-label={seek} disabled={!duration} min={0} max={duration || 1} step={.01} value={position} onChange={event => {
        if (media.current) media.current.currentTime = Number(event.target.value);
      }}/><span>{format(position)} / {format(duration)}</span>
    </Frame>
    <Frame className="controls">
      <Button aria-label={open} title={open} disabled={!canOpenMedia || busy} onClick={() => void openFile()}>
        <FolderOpen aria-hidden="true" width={21} height={21}/>
      </Button>
      <Button aria-label={rewind} title={rewind} disabled={!duration} onClick={() => skip(-10)}><span className="glyph rewind" aria-hidden="true"/></Button>
      <Button aria-label={playing ? pause : play} title={playing ? pause : play} disabled={!ready} onClick={() => {
        if (playing) media.current?.pause();
        else void media.current?.play().catch(() => setFailed(true));
      }}><span className={`glyph ${playing ? 'pause' : 'play'}`} aria-hidden="true"/></Button>
      <Button aria-label={stop} title={stop} disabled={!ready} onClick={() => {
        media.current?.pause(); if (media.current) media.current.currentTime = 0;
      }}><span className="glyph stop" aria-hidden="true"/></Button>
      <Button aria-label={forward} title={forward} disabled={!duration} onClick={() => skip(10)}><span className="glyph forward" aria-hidden="true"/></Button>
      <Frame className="sound"><Button aria-label={muted ? unmute : mute} aria-pressed={muted} title={muted ? unmute : mute}
        onClick={() => setMuted(value => !value)}><Sndvol32300 aria-hidden="true" width={19} height={19}/></Button>
        <Range aria-label={loudness} title={loudness} min={0} max={100} step={1} value={muted ? 0 : volume}
          onChange={event => { setMuted(false); setVolume(Number(event.target.value)); }}/></Frame>
    </Frame>
    <Frame className="status" role="status">{openError || (failed ? unsupported : file?.name ?? '')}</Frame>
  </Frame>;
}

createRoot(document.getElementById('root')!).render(<Player/>);
