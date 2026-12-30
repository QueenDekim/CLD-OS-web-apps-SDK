import { useLayoutEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { watchKeyboardLayout } from './keyboard-layout.js';

export const shellOrigin = (() => {
  if (typeof window === 'undefined') return undefined;
  if (window.parent === window) return undefined;
  const value = new URLSearchParams(location.search).get('shell');
  try { return value && new URL(value).origin === value ? value : undefined; }
  catch { return undefined; }
})();

const listeners = new Set<(event: MessageEvent) => void>();
const hostPort = (() => {
  if (!shellOrigin) return;
  const key = location.hash.slice(1);
  if (!location.pathname.startsWith('/store-apps/') || !/^[a-f0-9-]{36}$/.test(key)) return;
  const { port1, port2 } = new MessageChannel();
  let objectUrl: string | undefined;
  let generation = 0;
  function dispatch(data: unknown) {
    const event = new MessageEvent('message', { data, origin: shellOrigin, source: window.parent });
    for (const listener of listeners) listener(event);
  }
  function release() {
    generation++;
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = undefined;
  }
  window.addEventListener('pagehide', release);
  port1.onmessage = async ({ data }) => {
    if (data?.kind !== 'cld:media-stream' && data?.kind !== 'cld:media-error') {
      dispatch(data);
      return;
    }
    const { requestId: id, handle, type, name, stream } = data;
    const current = ++generation;
    try {
      if (data.error) throw new Error(data.error);
      if (id && data.direct) {
        release();
        dispatch({ kind: 'cld:document-result', id, name, type, stream: stream ?? data.blob.stream() });
        return;
      }
      // The URL must be created in this opaque origin. No server address is passed to the app.
      const blob = data.blob ?? await new Response(stream, { headers: { 'Content-Type': type } }).blob();
      if (generation !== current) throw new Error('Superseded');
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      objectUrl = URL.createObjectURL(blob);
      const media = { kind: 'cld:file', handle, name, url: objectUrl, autoplay: true };
      dispatch(media);
      if (id) dispatch({ kind: 'cld:document-result', id, name, media });
    } catch {
      if (id) dispatch({ kind: 'cld:document-result', id, error: 'Media unavailable' });
      else if (current === generation) port1.postMessage({ kind: 'cld:media-unsupported', handle });
    }
  };
  window.parent.postMessage({ kind: 'cld:connect', key }, shellOrigin, [port2]);
  return port1;
})();

export function postToShell(message: object, origin: string, transfer: Transferable[] = []) {
  if (origin === shellOrigin) hostPort?.postMessage(message, transfer);
}

export function listenToShell(listener: (event: MessageEvent) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function relayKeyboardLayout() {
  const origin = shellOrigin;
  if (!origin) return;
  const stop = watchKeyboardLayout(layout => postToShell({ kind: 'cld:keyboard-layout', layout }, origin));
  const unsubscribe = listenToShell(({ data }) => {
    if (data?.kind !== 'cld:settings') return;
    const detail = data.keyboardLayout === 'RU' || data.keyboardLayout === 'EN' ? data.keyboardLayout : null;
    window.dispatchEvent(new CustomEvent('cld:layout-override', { detail }));
  });
  return () => { unsubscribe(); stop(); };
}

export function useAppState<T>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>, boolean] {
  const [value, setValue] = useState(initial);
  const [ready, setReady] = useState(!shellOrigin);
  const changed = useRef(false);
  const previous = useRef(initial);
  useLayoutEffect(() => {
    if (!shellOrigin) return;
    const origin = shellOrigin;
    const timeout = setTimeout(() => setReady(true), 2000);
    const restore = (event: MessageEvent) => {
      if (event.origin !== origin || event.source !== window.parent || event.data?.key !== key) return;
      if (event.data.kind === 'cld:state-loading') { clearTimeout(timeout); return; }
      if (event.data.kind !== 'cld:load-state') return;
      clearTimeout(timeout);
      if (!changed.current && 'value' in event.data && event.data.value !== undefined) {
        previous.current = event.data.value;
        setValue(event.data.value);
      }
      setReady(true);
    };
    const stop = listenToShell(restore);
    postToShell({ kind: 'cld:load-state', key }, origin);
    return () => { clearTimeout(timeout); stop(); };
  }, [key]);

  useLayoutEffect(() => {
    if (!ready || !changed.current || !shellOrigin || Object.is(previous.current, value)) return;
    postToShell({ kind: 'cld:save-state', key, value }, shellOrigin);
    previous.current = value;
  }, [ready, key, value]);

  return [value, next => { changed.current = true; setValue(next); }, ready];
}
