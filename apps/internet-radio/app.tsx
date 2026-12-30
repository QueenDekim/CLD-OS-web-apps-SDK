import { useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '@react95/core/Button';
import { Frame } from '@react95/core/Frame';
import { Input } from '@react95/core/Input';
import { Range } from '@react95/core/Range';
import { Modal } from '@react95/core/Modal';
import { Tab } from '@react95/core/Tab';
import { Tabs } from '@react95/core/Tabs';
import { Dropdown } from '@react95/core/Dropdown';
import { TitleBar } from '@react95/core/TitleBar';
import { Sndrec3210 } from '@react95/icons/Sndrec3210';
import { Star } from '@react95/icons/Star';
import { List } from '@react95/core/List';
import Hls from 'hls.js';
import { useAppState, useHostRequest, useShell } from '@cld-os/web-apps-sdk';
import './style.css';

type Region = 'all' | 'europe' | 'us' | 'cis' | 'personal' | 'favourites';
type Station = { name: string; url: string; region?: Region; country?: string; code?: string; format?: string; hls?: boolean };
const europe = new Set('AD AL AT AX BA BE BG CH CY CZ DE DK EE ES FI FO FR GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS SE SI SK SM TR UA VA XK'.split(' '));
const cis = new Set('AM AZ BY KZ KG RU TJ TM UZ'.split(' '));
const size = 80;
function stationRegion(code?: string): Region {
  return code === 'US' ? 'us' : code && cis.has(code) ? 'cis' : code && europe.has(code) ? 'europe' : 'all';
}
const dekimFM = 'https://fm.dekimdev.ru/live.ogg';
const presets: Station[] = [
  { name: 'DekimFM', url: dekimFM, country: 'International', format: 'OGG' },
  { name: 'NTS Radio 1', url: 'https://stream-relay-geo.ntslive.net/stream', code: 'GB', country: 'UK', format: 'MP3' },
  { name: 'France Inter', url: 'https://icecast.radiofrance.fr/franceinter-midfi.mp3', code: 'FR', country: 'France', format: 'MP3' },
  { name: 'Deutschlandfunk Nova', url: 'https://st03.sslstream.dlf.de/dlf/03/128/mp3/stream.mp3?aggregator=web', code: 'DE', country: 'Germany', format: 'MP3' },
  { name: 'Radio Paradise', url: 'https://stream.radioparadise.com/mp3-128', code: 'US', country: 'USA', format: 'MP3' },
  { name: 'WFMU', url: 'https://stream0.wfmu.org/freeform-128k', code: 'US', country: 'USA', format: 'MP3' },
  { name: 'KEXP', url: 'https://kexp.streamguys1.com/kexp160.aac', code: 'US', country: 'USA', format: 'AAC' },
  { name: 'Радио Рекорд', url: 'https://radiorecord.hostingradio.ru/rr_main96.aacp', code: 'RU', country: 'Russia', format: 'AAC' },
  { name: 'Европа Плюс', url: 'https://ep128.hostingradio.ru:8030/ep128', code: 'RU', country: 'Russia', format: 'MP3' },
  { name: 'Наше Радио', url: 'https://nashe1.hostingradio.ru/nashe20-128.mp3', code: 'RU', country: 'Russia', format: 'MP3' },
];

type Track = { title: string; artist: string; album: string; duration: number; position: number };

function clock(seconds: number) {
  const whole = Math.max(0, Math.floor(seconds));
  return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
}

function NowPlaying() {
  const [track, setTrack] = useState<Track | null>(null);
  const [motd, setMotd] = useState('');
  useEffect(() => {
    let timer: number;
    let active = true;
    let nextMessage = performance.now();
    const controller = new AbortController();
    async function refresh() {
      const start = performance.now();
      let delay = 5000;
      try {
        const response = await fetch('https://fm.dekimdev.ru/api/now-playing', {
          signal: controller.signal, credentials: 'omit', cache: 'no-store',
        });
        const data = response.ok ? await response.json() : null;
        if (!active) return;
        if (response.ok && start >= nextMessage) {
          setMotd(typeof data?.MOTD === 'string' ? data.MOTD.trim() : '');
          nextMessage = start + 15000;
        }
        const valid = typeof data?.title === 'string' && Number.isFinite(data.duration) && Number.isFinite(data.position);
        setTrack(valid ? data : null);
        if (valid) delay = Math.min(delay, Math.max(1000, (data.duration - data.position) * 1000));
      } catch {
        if (active) setTrack(null);
      }
      if (active) {
        const due = nextMessage > start ? Math.min(start + delay, nextMessage) : start + delay;
        timer = window.setTimeout(refresh, Math.max(100, Math.ceil(due - performance.now())));
      }
    }
    void refresh();
    const tick = window.setInterval(() => setTrack(old => old && old.position < old.duration
      ? { ...old, position: Math.min(old.duration, old.position + 1) } : old), 1000);
    return () => { active = false; controller.abort(); clearTimeout(timer); clearInterval(tick); };
  }, []);
  const title = [track?.artist, track?.title].filter(value => typeof value === 'string' && value).join(' — ');
  const album = typeof track?.album === 'string' ? track.album : '';
  return <Frame className="radio-track">
    {track && <>
      <strong title={title}>{title}</strong>
      <span title={album}>{album}</span>
      <time>{clock(track.position)} / {clock(track.duration)}</time>
    </>}
    {motd && <div className="radio-motd" title={motd}>
      <span>motd: [</span>
      <div className="radio-message"><bdi key={motd}>{motd}</bdi></div>
      <span>]</span>
    </div>}
  </Frame>;
}

function Radio() {
  const { t, audio: master } = useShell();
  const host = useHostRequest();
  const playback = useRef(0);
  const [legacy, , restored] = useAppState<Station[]>('stations', []);
  const [custom, setCustom] = useState<Station[]>([]);
  const [favourites, setFavourites] = useState<Set<string>>();
  const [menu, setMenu] = useState<{ x: number; y: number; station: Station }>();
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(undefined);
    const dismiss = (event: PointerEvent) => {
      if (!(event.target as Element).closest('.radio-menu')) close();
    };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    window.addEventListener('blur', close);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('blur', close);
    };
  }, [menu]);
  const [library, setLibrary] = useState<'loading' | 'ready' | 'saving' | 'error'>('loading');
  useEffect(() => {
    if (!restored || library !== 'loading') return;
    let active = true;
    void host<Station[]>('radio-list', { legacy }).then(async stations => {
      const { urls } = await host<{ urls?: string[] }>('radio-list', { collection: 'favourites' });
      if (active) { setCustom(stations); setFavourites(urls ? new Set(urls) : undefined); setLibrary('ready'); }
    }).catch(() => { if (active) setLibrary('error'); });
    return () => { active = false; };
  }, [restored, library, legacy, host]);
  const [volume, setVolume] = useAppState('volume', 70);
  const [selection, select] = useAppState('selected', presets[0].url);
  const [region, setRegion] = useState<Region>('all');
  const [tabsVersion, setTabsVersion] = useState(0);
  const [catalog, setCatalog] = useState<Station[]>([]);
  const [catalogStatus, setCatalogStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [country, setCountry] = useState('');
  const [page, setPage] = useState(0);
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [state, setState] = useState<'idle' | 'connecting' | 'playing' | 'error'>('idle');
  const [broadcast, setBroadcast] = useState('');
  const audio = useRef<HTMLAudioElement>(null);
  const playlist = useRef<Hls>();
  const entries = useMemo(() => {
    const indexed = new Map<string, Station>();
    const labels = new Map<string, string>();
    // Prefer short preset names when Radio Browser uses a formal name for the same country.
    for (const station of [...presets, ...catalog]) {
      if (indexed.has(station.url)) continue;
      const code = station.code?.trim().toUpperCase();
      const country = (code && labels.get(code)) || station.country?.trim();
      if (code && country) labels.set(code, country);
      indexed.set(station.url, { ...station, code, country, region: stationRegion(code) });
    }
    return [...indexed.values(), ...custom.filter(station => station.url !== dekimFM)
      .map(station => ({ ...station, region: 'personal' as const }))];
  }, [catalog, custom]);
  const tuned = entries.find(station => station.url === broadcast);
  const selected = entries.find(station => station.url === selection) ?? presets[0];
  const regional = useMemo(() => entries.filter(station => region === 'favourites'
    ? favourites?.has(station.url) : region === 'all' ? station.region !== 'personal' : station.region === region),
    [entries, region, favourites]);
  const countries = useMemo(() => [...new Set(regional.map(station => station.country).filter((value): value is string => !!value))]
    .sort((first, second) => first.localeCompare(second)), [regional]);
  const normalizedQuery = query.trim().toLowerCase();
  const shown = useMemo(() => regional.filter(station => (!country || station.country === country)
    && (station.name.toLowerCase().includes(normalizedQuery) || station.country?.toLowerCase().includes(normalizedQuery))), [regional, country, normalizedQuery]);
  const regions: [Region, string][] = [['all', t('Все', 'All')], ['europe', t('Европа', 'Europe')], ['us', t('США', 'USA')],
    ['cis', t('СНГ', 'CIS')], ['personal', t('Мои станции', 'My stations')], ['favourites', t('Избранное', 'Favourites')]];
  const favouriteLabel = (station: Station) => favourites?.has(station.url)
    ? t('Убрать из избранного', 'Remove from favourites') : t('В избранное', 'Add to favourites');
  async function toggleFavourite(station: Station) {
    setMenu(undefined);
    if (!favourites || library !== 'ready') return;
    const removing = favourites.has(station.url);
    setLibrary('saving');
    try {
      const { urls } = await host<{ urls: string[] }>(removing ? 'radio-remove' : 'radio-add',
        { collection: 'favourites', url: station.url });
      setFavourites(new Set(urls));
      if (region === 'favourites' && removing && page > 0 && shown.length === page * size + 1) setPage(page - 1);
      setLibrary('ready');
    } catch { setLibrary('error'); }
  }
  const countryPlaceholder = t('Все страны', 'All countries');
  useEffect(() => {
    const controller = new AbortController();
    void fetch(new URL('./stations.json', location.href), { signal: controller.signal }).then(response => {
      if (!response.ok) throw new Error('Catalog unavailable');
      return response.json() as Promise<Station[]>;
    }).then(stations => { setCatalog(stations); setCatalogStatus('ready'); },
      () => { if (!controller.signal.aborted) setCatalogStatus('error'); });
    return () => { controller.abort(); playback.current++; playlist.current?.destroy(); };
  }, []);
  useEffect(() => {
    if (audio.current) audio.current.volume = volume * master.volume / 10000;
  }, [volume, master.volume]);
  function stop() {
    playback.current++;
    const element = audio.current!;
    playlist.current?.destroy(); playlist.current = undefined;
    element.pause();
    element.removeAttribute('src');
    element.load();
    setState('idle'); setBroadcast('');
  }
  async function play(station: Station) {
    const element = audio.current!;
    const attempt = ++playback.current;
    playlist.current?.destroy(); playlist.current = undefined;
    select(station.url); setBroadcast(station.url); setState('connecting');
    let source = station.url;
    if (source.startsWith('http:')) {
      element.pause();
      element.removeAttribute('src');
      element.load();
      try {
        const { path } = await host<{ path: string }>('radio-stream', { url: source });
        if (attempt !== playback.current) return;
        source = new URL(path, location.href).href;
      } catch {
        if (attempt === playback.current) setState('error');
        return;
      }
    }
    const start = () => void element.play().catch(error => {
      if (attempt === playback.current && error.name !== 'AbortError') setState('error');
    });
    if ((station.hls || /\.m3u8(?:$|[?#])/i.test(station.url)) && !element.canPlayType('application/vnd.apple.mpegurl') && Hls.isSupported()) {
      const stream = new Hls();
      playlist.current = stream;
      stream.on(Hls.Events.MANIFEST_PARSED, start);
      stream.on(Hls.Events.ERROR, (_, data) => { if (data.fatal) { stream.destroy(); setState('error'); } });
      stream.loadSource(source); stream.attachMedia(element);
    } else {
      element.src = source;
      start();
    }
  }
  async function add() {
    if (library !== 'ready') return;
    let address: URL;
    try {
      address = new URL(url.trim());
      if (!['http:', 'https:'].includes(address.protocol) || address.username || address.password || entries.some(station => station.url === address.href)) throw new Error();
    } catch {
      setError(t('Введите новый HTTP- или HTTPS-адрес станции', 'Enter a new HTTP or HTTPS station URL'));
      return;
    }
    setLibrary('saving');
    try {
      setCustom(await host<Station[]>('radio-add', { name: name.trim() || address.hostname, url: address.href }));
      select(address.href); setRegion('personal'); setTabsVersion(value => value + 1);
      setQuery(''); setCountry(''); setPage(0); setAdding(false);
    } catch {
      setError(t('Не удалось сохранить станцию', 'Could not save station'));
    } finally { setLibrary('ready'); }
  }
  async function remove() {
    setLibrary('saving');
    try {
      const next = await host<Station[]>('radio-remove', { url: selected.url });
      setFavourites(old => { const updated = new Set(old); updated.delete(selected.url); return old && updated; });
      if (broadcast === selected.url) stop();
      setCustom(next); select(presets[0].url); setPage(0); setLibrary('ready');
    } catch { setLibrary('error'); }
  }

  return <Frame className="radio-app" onContextMenu={(event: MouseEvent) => event.preventDefault()}>
    <Frame className="radio-receiver" boxShadow="$in">
      <Sndrec3210 variant="32x32_4" className="radio-tuner-icon"/>
      <Frame className="radio-tuning">
        <output>{tuned?.name ?? selected.name}</output>
        {broadcast === dekimFM && state === 'playing' && <NowPlaying/>}
        <span className="radio-status" role="status">{state === 'playing' ? t('В эфире', 'On air') : state === 'connecting' ? t('Подключение…', 'Connecting…')
          : state === 'error' ? t('Поток недоступен', 'Stream unavailable') : t('Готово к воспроизведению', 'Ready to play')}</span>
      </Frame>
      <Frame className="radio-transport">
        <Button className="radio-square" title={t('Включить', 'Play')} aria-label={t('Включить', 'Play')} onClick={() => play(selected)}>▶</Button>
        <Button className="radio-square" title={t('Остановить', 'Stop')} aria-label={t('Остановить', 'Stop')} disabled={state === 'idle'} onClick={stop}>■</Button>
      </Frame>
    </Frame>
    <Frame className="radio-details">
      <label>{t('Громкость', 'Volume')}<Range aria-label={t('Громкость', 'Volume')} min={0} max={100} value={volume}
        disabled={master.muted} onChange={event => setVolume(Number(event.currentTarget.value))}/></label>
      <Frame className="radio-edit">
        <Button disabled={!favourites || library !== 'ready'} onClick={() => toggleFavourite(selected)}>
          {favouriteLabel(selected)}</Button>
        {library === 'error' ? <Button onClick={() => setLibrary('loading')}>{t('Повторить загрузку станций', 'Retry loading stations')}</Button>
          : <Button disabled={library !== 'ready'} onClick={() => { setName(''); setUrl(''); setError(''); setAdding(true); }}>{t('Добавить станцию…', 'Add station…')}</Button>}
        {region === 'personal' && <Button disabled={selected.region !== 'personal' || library !== 'ready'} onClick={remove}>
          {t('Удалить', 'Remove')}</Button>}
      </Frame>
    </Frame>
    <Frame className="radio-directory">
      <Tabs key={countryPlaceholder + tabsVersion} className="radio-tabs" aria-label={t('Регион', 'Region')}
        defaultActiveTab={regions.find(([id]) => id === region)?.[1]}
        onChange={label => {
          const id = regions.find(([, title]) => title === label)?.[0];
          if (id) { setRegion(id); setCountry(''); setQuery(''); setPage(0); }
        }}>
        {regions.map(([id, label]) => <Tab key={id} title={label}>{id === region && <Frame className="radio-region">
          <Frame className="radio-search">
            <Input className="radio-filter" value={query} onChange={event => { setQuery(event.currentTarget.value); setPage(0); }}
              aria-label={t('Найти станцию', 'Search stations')} placeholder={t('Найти станцию', 'Search stations')}/>
            {id !== 'personal' && <Dropdown className="radio-countries" options={[countryPlaceholder, ...countries]} value={country || countryPlaceholder}
              aria-label={t('Страна', 'Country')} onChange={event => {
                setCountry(event.currentTarget.value === countryPlaceholder ? '' : event.currentTarget.value); setPage(0);
              }}/>}
          </Frame>
          <Frame className="radio-stations" boxShadow="$in" key={page + ':' + country + ':' + query}>
            {shown.slice(page * size, (page + 1) * size).map(station => <Frame as="button" type="button" key={station.url}
              className="radio-station" aria-pressed={selected.url === station.url}
              onContextMenu={(event: MouseEvent) => {
                event.preventDefault();
                select(station.url);
                setMenu({ station, x: Math.max(0, Math.min(event.clientX, innerWidth - 210)),
                  y: Math.max(0, Math.min(event.clientY, innerHeight - 38)) });
              }}
              onClick={() => select(station.url)} onDoubleClick={() => play(station)}>
              <span>{station.name}</span><small>{(station.url === dekimFM || favourites?.has(station.url)) && <Star variant="16x16_4"/>}
                {[station.country, station.format].filter(Boolean).join(' · ')}</small>
            </Frame>)}
            {!shown.length && <p>{region === 'favourites' && !favourites?.size
              ? t('В избранном пока нет станций', 'No favourite stations yet') : t('Станций нет', 'No stations')}</p>}
          </Frame>
          <Frame className="radio-pages">
            <Button disabled={!page} onClick={() => setPage(page - 1)}>{t('Назад', 'Previous')}</Button>
            <span role="status">{id !== 'personal' && catalogStatus !== 'ready' ? catalogStatus === 'loading'
              ? t('Загрузка каталога…', 'Loading directory…') : t('Каталог недоступен', 'Directory unavailable')
              : `${shown.length ? page * size + 1 : 0}–${Math.min(shown.length, (page + 1) * size)} / ${shown.length.toLocaleString()}`}</span>
            <Button disabled={(page + 1) * size >= shown.length} onClick={() => setPage(page + 1)}>{t('Дальше', 'Next')}</Button>
          </Frame>
        </Frame>}</Tab>)}
      </Tabs>
    </Frame>
    {menu && <Frame className="radio-menu" bgColor="$material" boxShadow="$out" style={{ left: menu.x, top: menu.y }}>
      <List><List.Item disabled={!favourites || library !== 'ready'} onClick={() => toggleFavourite(menu.station)}>
        <Star variant="16x16_4"/>{favouriteLabel(menu.station)}
      </List.Item></List>
    </Frame>}
    {adding && <Frame className="app-modal-backdrop"><Modal hasWindowButton={false} title={t('Добавить станцию', 'Add station')}
      dragOptions={{ disabled: true }} titleBarOptions={<TitleBar.Close aria-label={t('Закрыть', 'Close')} onClick={() => setAdding(false)}/>}>
      <Modal.Content><form className="radio-form" onSubmit={event => { event.preventDefault(); add(); }}>
        <label>{t('Название', 'Name')}<Input value={name} maxLength={80} onChange={event => setName(event.currentTarget.value)}/></label>
        <label>{t('Адрес станции (HTTP или HTTPS)', 'Stream URL (HTTP or HTTPS)')}<Input value={url} maxLength={1024} onChange={event => setUrl(event.currentTarget.value)}/></label>
        {error && <div role="alert">{error}</div>}
        <Button type="submit" disabled={library !== 'ready'}>{t('Добавить', 'Add')}</Button>
      </form></Modal.Content>
    </Modal></Frame>}
    <audio ref={audio} muted={master.muted} preload="none"
      onPlaying={() => setState('playing')} onWaiting={() => { if (broadcast) setState('connecting'); }}
      onPause={() => { if (audio.current?.paused) setState(previous => previous === 'playing' ? 'idle' : previous); }}
      onEnded={stop}
      onError={() => { if (broadcast) setState('error'); }}/>
  </Frame>;
}

createRoot(document.getElementById('root')!).render(<Radio/>);
