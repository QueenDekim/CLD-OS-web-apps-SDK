import { listenToShell } from '@cld-os/web-apps-sdk';
import { postToShell } from '@cld-os/web-apps-sdk';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '@react95/core/Button';
import { Dropdown } from '@react95/core/Dropdown';
import { Fieldset } from '@react95/core/Fieldset';
import { Frame } from '@react95/core/Frame';
import { Input } from '@react95/core/Input';
import { shellOrigin, useAppState, useShell } from '@cld-os/web-apps-sdk';
import './style.css';

type FileType = { mime: string; description: string };
type Handler = { id: string; name: string };
type Details = { mime: string; current: Handler | null; apps: Handler[] };
type Request = { action: 'search'; query: string } | { action: 'get'; mime: string } |
  { action: 'set'; mime: string; desktopId: string };

function request<T>(data: Request, timeoutMessage: string): Promise<T> {
  const origin = shellOrigin;
  if (!origin) return Promise.reject(new Error(timeoutMessage));
  const id = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    function receive(event: MessageEvent) {
      if (event.origin !== origin || event.source !== window.parent ||
        event.data?.kind !== 'cld:associations-result' || event.data.id !== id) return;
      cleanup();
      if (event.data.error) reject(new Error(event.data.error));
      else resolve(event.data.value);
    }
    const timer = window.setTimeout(() => { cleanup(); reject(new Error(timeoutMessage)); }, 10000);
    function cleanup() { window.clearTimeout(timer); stopListening(); }
    const stopListening = listenToShell(receive);
    postToShell({ kind: 'cld:associations', id, ...data }, origin);
  });
}

function AssociationEditor() {
  const { t, connected } = useShell();
  const [query, setQuery, queryReady] = useAppState('query', '');
  const [mime, setMime, mimeReady] = useAppState('type', 'image/jpeg');
  const [types, setTypes] = useState<FileType[]>([]);
  const [details, setDetails] = useState<Details>();
  const [filter, setFilter] = useState('');
  const [revision, refresh] = useState(0);
  const [desktopId, setDesktopId] = useState('');
  const [searching, setSearching] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');
  const [problem, setProblem] = useState('');
  const timeout = t('Нет ответа от CLD/OS. Проверьте версию оболочки.', 'CLD/OS did not respond. Check the shell version.');

  useEffect(() => {
    if (!connected || !queryReady) return;
    let active = true;
    setSearching(true);
    const timer = window.setTimeout(() => {
      void request<FileType[]>({ action: 'search', query }, timeout).then(found => {
        if (active) { setTypes(found); setProblem(''); }
      }, error => { if (active) setProblem(error.message); }).finally(() => { if (active) setSearching(false); });
    }, 160);
    return () => { active = false; window.clearTimeout(timer); };
  }, [connected, query, queryReady, timeout]);

  useEffect(() => {
    if (!connected || !mimeReady || !mime) return;
    let active = true;
    setLoading(true);
    setStatus('');
    void request<Details>({ action: 'get', mime }, timeout).then(value => {
      if (active) { setDetails(value); setDesktopId(value.current?.id ?? ''); setProblem(''); }
    }, error => { if (active) { setProblem(error.message); setDetails(undefined); } }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [connected, mime, mimeReady, timeout, revision]);

  async function save() {
    setSaving(true);
    setProblem('');
    setStatus('');
    try {
      const value = await request<Details>({ action: 'set', mime, desktopId }, timeout);
      setDetails(value);
      setStatus(t('Ассоциация сохранена', 'Association saved'));
    } catch (error) { setProblem(error instanceof Error ? error.message : String(error)); }
    finally { setSaving(false); }
  }

  const options = new Map<string, string>();
  for (const app of details?.apps ?? []) {
    if (app.id !== desktopId && !(app.name + ' ' + app.id).toLowerCase().includes(filter.trim().toLowerCase())) continue;
    let label = app.name;
    while (options.has(label)) label += '\u200b';
    options.set(label, app.id);
  }
  const choose = t('Выберите приложение', 'Choose an application');
  const available = !loading && details?.mime === mime;
  const disabled = !available || saving;
  return <Frame className="standard-app association-editor">
    <Frame className="app-toolbar association-search">
      <label htmlFor="type-search">{t('Поиск типа файла', 'Find a file type')}</label>
      <Input id="type-search" value={query} maxLength={128} placeholder=".jpg, .pdf, image/jpeg"
        onChange={event => { setQuery(event.target.value); setStatus(''); }}/>
    </Frame>
    <Frame className="association-body">
      <Frame className="association-type-list" role="group" aria-label={t('Типы файлов', 'File types')}>
        {types.map(({ mime: type, description }) => <Button key={type} aria-pressed={type === mime} disabled={saving}
          onClick={() => setMime(type)}><strong>{type}</strong><span>{description}</span></Button>)}
      </Frame>
      <Fieldset className="association-details" legend={t('Приложение по умолчанию', 'Default application')}>
        {available && <Frame className="association-fields">
          <strong>{mime}</strong>
          <span>{t('Текущее приложение', 'Current application')} · {details.current?.name || t('Не назначено', 'Unassigned')}</span>
          <label htmlFor="association-handler">{t('Открывать с помощью', 'Open with')}</label>
          <Input value={filter} placeholder={t('Поиск программ', 'Find apps')} onChange={event => setFilter(event.target.value)}/>
          <Dropdown id="association-handler" options={[choose, ...options.keys()]} disabled={disabled || !options.size}
            value={[...options].find(([, id]) => id === desktopId)?.[0] ?? choose}
            onChange={event => setDesktopId(options.get(event.currentTarget.value) ?? '')}/>
          <Button disabled={disabled} onClick={() => refresh(value => value + 1)}>{t('Обновить', 'Refresh')}</Button>
          <Button disabled={disabled || !desktopId || details.current?.id === desktopId}
            onClick={() => void save()}>{t('Применить', 'Apply')}</Button>
        </Frame>}
      </Fieldset>
    </Frame>
    <Frame className="app-status" role="status">{problem || status ||
      (searching || loading || saving ? t('Загрузка…', 'Loading…') : !connected ? t('Откройте приложение в CLD/OS', 'Open the app in CLD/OS') :
        !types.length ? t('Типы файлов не найдены', 'No file types found') : t('Готово', 'Ready'))}</Frame>
  </Frame>;
}

document.addEventListener('contextmenu', event => event.preventDefault());
createRoot(document.getElementById('root')!).render(<AssociationEditor/>);
