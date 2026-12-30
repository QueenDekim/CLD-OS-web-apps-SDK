import { listenToShell, postToShell } from './session-state.js';
import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { Button } from '@react95/core/Button';
import { Frame } from '@react95/core/Frame';
import { Modal } from '@react95/core/Modal';
import { TitleBar } from '@react95/core/TitleBar';
import { New } from '@react95/icons/New';
import { FolderOpen } from '@react95/icons/FolderOpen';
import { Save } from '@react95/icons/Save';
import { darkTokens as dark } from './theme.js';
import { relayKeyboardLayout, shellOrigin } from './session-state.js';
import type { MediaFile } from './protocol.js';
import '@react95/core/GlobalStyle';
import '@react95/core/themes/win95.css';
import './style.css';

export type DocumentResult = { id: string; name?: string; path?: string; contents?: ArrayBuffer; media?: MediaFile; stream?: ReadableStream<Uint8Array>; type?: string; error?: string };
export type DocumentRequest = { action: 'open'; format?: 'media'; stream?: boolean } | { action: 'save'; name: string; contents: ArrayBuffer };
type Language = 'ru' | 'en';
export type Translation = (ru: string, en: string) => string;
export { shellOrigin, useAppState } from './session-state.js';

export const documentLimit = 4 * 1024 * 1024;

export function useShell() {
  const [language, setLanguage] = useState<Language>('ru');
  const [mode, setMode] = useState<'light' | 'dark'>('light');
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [audio, setAudio] = useState({ volume: 100, muted: false });
  const [canOpenMedia, setCanOpenMedia] = useState(false);
  const [mediaFile, setMediaFile] = useState<MediaFile>();
  const [player, setPlayer] = useState<{ id: string; name: string } | null | undefined>(shellOrigin ? undefined : null);
  const pending = useRef<{ id: string; resolve: (value: DocumentResult) => void }>();
  useEffect(() => {
    if (!shellOrigin) return;
    function receive(event: MessageEvent) {
      if (event.origin !== shellOrigin || event.source !== window.parent) return;
      const { kind, language, theme, text, icons, audio, id, player } = event.data ?? {};
      if (kind === 'cld:settings') {
        const locale = language === 'en' ? 'en' : 'ru';
        setLanguage(locale);
        setConnected(true);
        const formats = event.data.documentFormats;
        setCanOpenMedia(Array.isArray(formats) && formats.includes('media'));
        if (!Object.hasOwn(event.data, 'player')) setPlayer(null);
        else if (player === null || (typeof player?.id === 'string' && /^[a-f0-9]{64}$/.test(player.id) && typeof player.name === 'string'))
          setPlayer(player);
        if (typeof audio?.volume === 'number' && audio.volume >= 0 && audio.volume <= 100)
          setAudio({ volume: audio.volume, muted: audio.muted === true });
        const root = document.documentElement;
        root.lang = locale;
        const mode = theme === 'dark' ? 'dark' : 'light';
        root.dataset.theme = mode;
        setMode(mode);
        root.style.setProperty('--app-font-size', `${(Number(text) || 100) * .13}px`);
        root.style.setProperty('--app-icon-size', `${(Number(icons) || 100) * .18}px`);
        for (const [group, values] of [['color', dark.colors], ['shadow', dark.shadows]] as const) {
          for (const [name, value] of Object.entries(values)) {
            const variable = `--r95-${group}-${name}`;
            if (theme === 'dark') root.style.setProperty(variable, String(value));
            else root.style.removeProperty(variable);
          }
        }
      }
      if (kind === 'cld:file') {
        const { name, url, autoplay, handle } = event.data;
        if (typeof name === 'string' && typeof url === 'string' && url.startsWith('blob:'))
          setMediaFile({ kind, name, url, handle, autoplay: autoplay === true });
      }
      if (kind === 'cld:document-result' && pending.current && pending.current.id === id) {
        pending.current.resolve(event.data);
        pending.current = undefined;
        setBusy(false);
      }
    }
    const stop = listenToShell(receive);
    const stopKeyboard = relayKeyboardLayout();
    postToShell({ kind: 'cld:ready', mediaStream: 1 }, shellOrigin);
    return () => {
      stop();
      stopKeyboard?.();
      if (pending.current) {
        pending.current.resolve({ id: pending.current.id, error: 'Window closed' });
        pending.current = undefined;
      }
    };
  }, []);

  function documentRequest(request: DocumentRequest, transfers: Transferable[] = []) {
    const origin = shellOrigin;
    if (!connected || !origin || pending.current || (request.action === 'open' && request.format === 'media' && !canOpenMedia))
      return Promise.resolve(undefined);
    const id = crypto.randomUUID();
    return new Promise<DocumentResult>(resolve => {
      pending.current = { id, resolve };
      setBusy(true);
      postToShell({ kind: 'cld:document', id, ...request }, origin, transfers);
    });
  }
  const t: Translation = (ru, en) => language === 'en' ? en : ru;
  return { t, language, theme: mode, busy, connected, audio, player, canOpenMedia, mediaFile, documentRequest };
}

export function useLaunchDocument(available: boolean, open: () => void) {
  const [requested, setRequested] = useState(false);
  const consumed = useRef(false);
  useEffect(() => listenToShell(event => {
    if (event.origin === shellOrigin && event.source === window.parent &&
        event.data?.kind === 'cld:settings' && event.data.launchDocument) setRequested(true);
  }), []);
  useEffect(() => {
    if (requested && available && !consumed.current) {
      consumed.current = true;
      open();
    }
  }, [requested, available, open]);
}

export function FileBar({ t, enabled, busy, onNew, onOpen, onSave, children }: {
  t: Translation; enabled: boolean; busy: boolean; onNew: () => void; onOpen: () => void; onSave: () => void; children?: ReactNode;
}) {
  useLaunchDocument(enabled && !busy, onOpen);
  const commands = [
    { icon: New, label: t('Новый', 'New'), action: onNew, disabled: busy },
    { icon: FolderOpen, label: t('Открыть…', 'Open…'), action: onOpen, disabled: busy || !enabled },
    { icon: Save, label: t('Сохранить как…', 'Save As…'), action: onSave, disabled: busy || !enabled },
  ];
  return <Frame className="app-toolbar" role="toolbar" aria-label={t('Файл', 'File')}>
    {commands.map(({ icon: Icon, label, action, disabled }) => <Button key={label} className="tool-button" title={label} aria-label={label}
      onClick={action} disabled={disabled}><Icon aria-hidden="true" className="tool-icon"/></Button>)}
    {children}
  </Frame>;
}

export function DiscardDialog({ t, accept, cancel }: { t: Translation; accept: () => void; cancel: () => void }) {
  return <Frame className="app-modal-backdrop" onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => { if (event.key === 'Escape') cancel(); }}>
    <Modal role="alertdialog" aria-modal="true" aria-label={t('Несохранённые изменения', 'Unsaved changes')} hasWindowButton={false}
      title={t('Несохранённые изменения', 'Unsaved changes')} dragOptions={{ disabled: true }}
      titleBarOptions={<TitleBar.Close aria-label={t('Закрыть', 'Close')} onClick={cancel}/>}>
      <Modal.Content>
        <p>{t('Отбросить несохранённые изменения?', 'Discard unsaved changes?')}</p>
        <Frame className="app-toolbar">
          <Button onClick={accept}>{t('Отбросить', 'Discard')}</Button>
          <Button autoFocus onClick={cancel}>{t('Отмена', 'Cancel')}</Button>
        </Frame>
      </Modal.Content>
    </Modal>
  </Frame>;
}
