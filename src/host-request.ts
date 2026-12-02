import { listenToShell, postToShell, shellOrigin } from './session-state.js';
import { useCallback, useEffect, useRef } from 'react';

type Pending = { resolve: (result: unknown) => void; reject: (error: Error) => void; timer: number };

export function useHostRequest() {
  const requests = useRef(new Map<string, Pending>());
  useEffect(() => {
    function receive(event: MessageEvent) {
      if (event.origin !== shellOrigin || event.source !== window.parent || event.data?.kind !== 'cld:host-admin-result') return;
      const pending = requests.current.get(event.data.id);
      if (!pending) return;
      requests.current.delete(event.data.id);
      clearTimeout(pending.timer);
      if (event.data.error) pending.reject(new Error(event.data.error));
      else if (event.data.value?.missing) pending.reject(new Error('Required package: ' + event.data.value.missing));
      else pending.resolve(event.data.value);
    }
    const stop = listenToShell(receive);
    return () => {
      stop();
      for (const pending of requests.current.values()) {
        clearTimeout(pending.timer);
        pending.reject(new Error('Window closed'));
      }
      requests.current.clear();
    };
  }, []);
  return useCallback(<T,>(action: string, values: object = {}): Promise<T> => {
    if (!shellOrigin) return Promise.reject(new Error('Open this app in CLD/OS'));
    const origin = shellOrigin;
    const id = crypto.randomUUID();
    return new Promise<T>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        requests.current.delete(id);
        reject(new Error('The host did not answer in time.'));
      }, 14_000);
      requests.current.set(id, { resolve: result => resolve(result as T), reject, timer });
      postToShell({ kind: 'cld:host-admin', id, payload: { ...values, action } }, origin);
    });
  }, []);
}
