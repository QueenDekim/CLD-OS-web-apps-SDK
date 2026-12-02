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
import Hls from 'hls.js';
import { useAppState, useShell } from '@cld-os/web-apps-sdk';
import './style.css';

type Region = 'all' | 'europe' | 'us' | 'cis' | 'personal';
type Station = { name: string; url: string; region?: Region; country?: string; code?: string; format?: string; hls?: boolean };
const europe = new Set('AD AL AT AX BA BE BG CH CY CZ DE DK EE ES FI FO FR GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS SE SI SK SM TR UA VA XK'.split(' '));
const cis = new Set('AM AZ BY KZ KG RU TJ TM UZ'.split(' '));
const size = 80;
function stationRegion(code?: string): Region {
  return code === 'US' ? 'us' : code && cis.has(code) ? 'cis' : code && europe.has(code) ? 'europe' : 'all';
}
const presets: Station[] = [
  { name: 'NTS Radio 1', url: 'https://stream-relay-geo.ntslive.net/stream', region: 'europe', country: 'UK', format: 'MP3' },
  { name: 'France Inter', url: 'https://icecast.radiofrance.fr/franceinter-midfi.mp3', region: 'europe', country: 'France', format: 'MP3' },
  { name: 'Deutschlandfunk Nova', url: 'https://st03.sslstream.dlf.de/dlf/03/128/mp3/stream.mp3?aggregator=web', region: 'europe', country: 'Germany', format: 'MP3' },
  { name: 'Radio Paradise', url: 'https://stream.radioparadise.com/mp3-128', region: 'us', country: 'USA', format: 'MP3' },
  { name: 'WFMU', url: 'https://stream0.wfmu.org/freeform-128k', region: 'us', country: 'USA', format: 'MP3' },
  { name: 'KEXP', url: 'https://kexp.streamguys1.com/kexp160.aac', region: 'us', country: 'USA', format: 'AAC' },
  { name: 'Радио Рекорд', url: 'https://radiorecord.hostingradio.ru/rr_main96.aacp', region: 'cis', country: 'Russia', format: 'AAC' },
  { name: 'Европа Плюс', url: 'https://ep128.hostingradio.ru:8030/ep128', region: 'cis', country: 'Russia', format: 'MP3' },
  { name: 'Наше Радио', url: 'https://nashe1.hostingradio.ru/nashe20-128.mp3', region: 'cis', country: 'Russia', format: 'MP3' },
];

function Radio() {
  const { t, audio: master } = useShell();
  const [custom, setCustom] = useAppState<Station[]>('stations', []);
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
    const indexed = new Map(presets.map(station => [station.url, station]));
    for (const station of catalog) if (!indexed.has(station.url)) indexed.set(station.url, { ...station, region: stationRegion(station.code) });
    return [...indexed.values(), ...custom.map(station => ({ ...station, region: 'personal' as const }))];
  }, [catalog, custom]);
  const tuned = entries.find(station => station.url === broadcast);
  const selected = entries.find(station => station.url === selection) ?? presets[0];
  const regional = useMemo(() => entries.filter(station => region === 'all' ? station.region !== 'personal' : station.region === region), [entries, region]);
  const countries = useMemo(() => [...new Set(regional.map(station => station.country).filter((value): value is string => !!value))]
    .sort((first, second) => first.localeCompare(second)), [regional]);
  const normalizedQuery = query.trim().toLowerCase();
  const shown = useMemo(() => regional.filter(station => (!country || station.country === country)
    && (station.name.toLowerCase().includes(normalizedQuery) || station.country?.toLowerCase().includes(normalizedQuery))), [regional, country, normalizedQuery]);
  const regions: [Region, string][] = [['all', t('Все', 'All')], ['europe', t('Европа', 'Europe')], ['us', t('США', 'USA')],
    ['cis', t('СНГ', 'CIS')], ['personal', t('Мои станции', 'My stations')]];
  const countryPlaceholder = t('Все страны', 'All countries');
  useEffect(() => {
    const controller = new AbortController();
    void fetch(new URL('./stations.json', location.href), { signal: controller.signal }).then(response => {
      if (!response.ok) throw new Error('Catalog unavailable');
      return response.json() as Promise<Station[]>;
    }).then(stations => { setCatalog(stations); setCatalogStatus('ready'); },
      () => { if (!controller.signal.aborted) setCatalogStatus('error'); });
    return () => { controller.abort(); playlist.current?.destroy(); };
  }, []);
  useEffect(() => {
    if (audio.current) audio.current.volume = volume * master.volume / 10000;
  }, [volume, master.volume]);
  function stop() {
    const element = audio.current!;
    playlist.current?.destroy(); playlist.current = undefined;
    element.pause();
    element.removeAttribute('src');
    element.load();
    setState('idle'); setBroadcast('');
  }
  function play(station: Station) {
    const element = audio.current!;
    playlist.current?.destroy(); playlist.current = undefined;
    select(station.url); setBroadcast(station.url); setState('connecting');
    const start = () => void element.play().catch(error => {
      if (error.name !== 'AbortError') setState('error');
    });
    if ((station.hls || /\.m3u8(?:$|[?#])/i.test(station.url)) && !element.canPlayType('application/vnd.apple.mpegurl') && Hls.isSupported()) {
      const stream = new Hls();
      playlist.current = stream;
      stream.on(Hls.Events.MANIFEST_PARSED, start);
      stream.on(Hls.Events.ERROR, (_, data) => { if (data.fatal) { stream.destroy(); setState('error'); } });
      stream.loadSource(station.url); stream.attachMedia(element);
    } else {
      element.src = station.url;
      start();
    }
  }
  function add() {
    try {
      const address = new URL(url.trim());
      if (address.protocol !== 'https:' || address.username || address.password || entries.some(station => station.url === address.href)) throw new Error();
      setCustom([...custom, { name: name.trim() || address.hostname, url: address.href }]);
      select(address.href); setRegion('personal'); setTabsVersion(value => value + 1);
      setQuery(''); setCountry(''); setPage(0); setAdding(false);
    } catch { setError(t('Введите новый HTTPS-адрес станции', 'Enter a new HTTPS station URL')); }
  }

  return <Frame className="radio-app" onContextMenu={(event: MouseEvent) => event.preventDefault()}>
    <Frame className="radio-receiver" boxShadow="$in">
      <Sndrec3210 variant="32x32_4" className="radio-tuner-icon"/>
      <Frame className="radio-tuning">
        <output>{tuned?.name ?? selected.name}</output>
        <span role="status">{state === 'playing' ? t('В эфире', 'On air') : state === 'connecting' ? t('Подключение…', 'Connecting…')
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
        <Button onClick={() => { setName(''); setUrl(''); setError(''); setAdding(true); }}>{t('Добавить станцию…', 'Add station…')}</Button>
        {region === 'personal' && <Button disabled={selected.region !== 'personal'} onClick={() => {
          if (broadcast === selected.url) stop();
          setCustom(custom.filter(station => station.url !== selected.url)); select(presets[0].url);
        }}>{t('Удалить', 'Remove')}</Button>}
      </Frame>
    </Frame>
    <Frame className="radio-directory">
      <Tabs key={countryPlaceholder + tabsVersion} className="radio-tabs" aria-label={t('Регион', 'Region')}
        defaultActiveTab={regions.find(([id]) => id === region)?.[1]}
        onChange={label => {
          const id = regions.find(([, title]) => title === label)?.[0];
          if (id) { setRegion(id); setCountry(''); setPage(0); }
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
              onClick={() => select(station.url)} onDoubleClick={() => play(station)}>
              <span>{station.name}</span><small>{[station.country, station.format].filter(Boolean).join(' · ')}</small>
            </Frame>)}
            {!shown.length && <p>{t('Станций нет', 'No stations')}</p>}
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
    {adding && <Frame className="app-modal-backdrop"><Modal hasWindowButton={false} title={t('Добавить станцию', 'Add station')}
      dragOptions={{ disabled: true }} titleBarOptions={<TitleBar.Close aria-label={t('Закрыть', 'Close')} onClick={() => setAdding(false)}/>}>
      <Modal.Content><form className="radio-form" onSubmit={event => { event.preventDefault(); add(); }}>
        <label>{t('Название', 'Name')}<Input value={name} maxLength={80} onChange={event => setName(event.currentTarget.value)}/></label>
        <label>{t('HTTPS-адрес станции', 'HTTPS stream URL')}<Input value={url} maxLength={1024} onChange={event => setUrl(event.currentTarget.value)}/></label>
        {error && <div role="alert">{error}</div>}
        <Button type="submit">{t('Добавить', 'Add')}</Button>
      </form></Modal.Content>
    </Modal></Frame>}
    <audio ref={audio} muted={master.muted} preload="none"
      onPlaying={() => setState('playing')} onWaiting={() => { if (broadcast) setState('connecting'); }}
      onError={() => { if (broadcast) setState('error'); }}/>
  </Frame>;
}

createRoot(document.getElementById('root')!).render(<Radio/>);
