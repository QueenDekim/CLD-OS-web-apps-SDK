import { useEffect, useState, useRef } from 'react';
import type { CSSProperties, DragEvent, MouseEvent } from 'react';
import { Button } from '@react95/core/Button';
import { Frame } from '@react95/core/Frame';
import { Modal } from '@react95/core/Modal';
import { New } from '@react95/icons/New';
import { useAppState, useShell } from '@cld-os/web-apps-sdk';
import { aceToKing, draw, move, newDeal, red, stack, suit, suits } from './solitaire-rules';
import type { Deal, Game, Place } from './solitaire-rules';
import './solitaire.css';

type Location = [Place['area'], number, number | null];
type Play = ['draw', number] | ['move', number, Location, Location];
type Result = { score: number | null; moves: number; seconds: number };
type Score = Result & { name: string };
type RatedDeal = { id: string; signature: string; started: number; player?: string };
type Round = { board: Deal; events: Play[]; points: number; since?: number; complete?: number;
  online?: RatedDeal; offline?: boolean; posted?: boolean; result?: Result };
const position = (place: Place): Location => [place.area, place.index, place.start ?? null];
const foundationSize = (deal: Deal) => deal.foundations.reduce((count, pile) => count + pile.length, 0);
const timedPenalty = (from: number, to: number) => Math.max(0, 2 * (Math.floor(to / 10) - Math.floor(from / 10)));
const newRound = (board: Deal): Round => ({ board, events: [], points: 0 });

async function rating<T>(game: Game, endpoint = '', payload?: object): Promise<T> {
  const response = await fetch('https://cld-store.dekimdev.ru/v1/scores/' + game + endpoint, {
    signal: AbortSignal.timeout(8000),
    ...(payload && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Could not read the leaderboard');
  return data;
}

function CardFace({ value }: { value: number }) {
  const mark = suits[suit(value)];
  return <><span className="solitaire-index">{aceToKing(value)} <span>{mark}</span></span>
    <span className="solitaire-suit" aria-hidden="true">{mark}</span></>;
}

export function Solitaire({ game }: { game: Game }) {
  const { t, player } = useShell();
  const [initial] = useState(() => newRound(newDeal(game)));
  const [saved, setSaved, ready] = useAppState<Round | Deal | null>('deal', null);
  const round = !saved ? initial : 'board' in saved ? saved : newRound(saved);
  const deal = round.board;
  const [undo, setUndo] = useState<Round[]>([]);
  const [selected, select] = useState<Place>();
  const [notice, setNotice] = useState('');
  const [clock, setClock] = useState(Date.now);
  const [leaderboard, showLeaderboard] = useState(false);
  const [leaders, setLeaders] = useState<Score[]>([]);
  const [busy, setBusy] = useState<'deal' | 'submit'>();
  const [ratingError, setRatingError] = useState('');
  const [leaderError, setLeaderError] = useState('');
  const [dealError, setDealError] = useState(false);
  const dragging = useRef<Place>();
  const requestedDeal = useRef(false);
  const submittedDeal = useRef<string>();
  const operation = useRef(false);
  const needsDeal = !saved || ('board' in saved && !saved.online && !saved.offline && !saved.since && !saved.events.length);
  const playable = ready && !busy && !!saved && (!needsDeal || dealError || player === null);
  const finished = foundationSize(deal);
  const seconds = round.result?.seconds ?? round.complete ?? (round.since ? Math.max(0, Math.floor((clock - round.since) / 1000)) : 0);
  const lastPlay = round.events.at(-1)?.[1] ?? 0;
  const points = round.result?.score ?? (Math.max(0, round.points - timedPenalty(lastPlay, seconds)) +
    (round.complete != null && round.complete >= 30 ? Math.floor(700000 / round.complete) : 0));
  const name = game === 'klondike' ? t('Косынка', 'Klondike') : t('Свободная ячейка', 'FreeCell');
  useEffect(() => {
    if (ready && player && needsDeal && !requestedDeal.current) {
      requestedDeal.current = true;
      void ranked();
    }
  }, [ready, player, needsDeal]);
  useEffect(() => {
    if (ready && player && !busy && finished === 52 && round.online && !round.posted
        && submittedDeal.current !== round.online.id) {
      submittedDeal.current = round.online.id;
      void submit();
    }
  }, [ready, player, busy, finished, round]);
  useEffect(() => {
    if (!round.since || round.complete != null) return;
    const timer = window.setInterval(() => setClock(Date.now()), 400);
    return () => clearInterval(timer);
  }, [round.since, round.complete]);
  function setRound(next: Round) {
    setSaved(next); setClock(Date.now()); select(undefined); setNotice('');
  }
  function commit(next: Deal, from?: Place, to?: Place) {
    if (!playable || finished === 52) return;
    const since = round.since ?? Date.now();
    const now = Math.max(lastPlay, Math.floor((Date.now() - since) / 1000));
    const event: Play = from && to ? ['move', now, position(from), [to.area, to.index, null]] : ['draw', now];
    let score = Math.max(0, round.points - timedPenalty(lastPlay, now));
    if (game === 'klondike') {
      if (to?.area === 'foundation') score += 10;
      if (to?.area === 'column') score += from?.area === 'waste' ? 5 : from?.area === 'foundation' ? -15 : 0;
      if (!from && !deal.stock.length) score -= 100;
      if (from?.area === 'column') score += 5 * (deal.covered[from.index] - next.covered[from.index]);
    }
    const over = foundationSize(next) === 52;
    setUndo(history => [...history.slice(-31), round]);
    setRound({ ...round, board: next, since, points: Math.max(0, score),
      events: [...round.events, event], complete: over ? now : undefined });
  }
  function transfer(from: Place, to: Place) {
    const next = move(game, deal, from, to);
    if (!next) { setNotice(t('Сюда нельзя перенести этот ряд', 'That sequence cannot move here')); return false; }
    commit(next, from, to);
    return true;
  }
  function click(place: Place) {
    if (!playable) return;
    if (selected && transfer(selected, place)) return;
    if (stack(deal, place).length && (game !== 'freecell' || place.area !== 'foundation')) {
      select(place);
      setNotice('');
    }
  }
  function auto(place: Place) {
    if (!playable) return;
    const cards = stack(deal, place);
    if (cards.length === 1) transfer(place, { area: 'foundation', index: suit(cards[0]) });
  }
  function same(place: Place) {
    return selected?.area === place.area && selected.index === place.index
      && (selected.start === place.start || (selected.start != null && place.start != null && place.start >= selected.start));
  }
  async function viewRating() {
    showLeaderboard(true);
    setLeaderError('');
    try { setLeaders((await rating<{ scores: Score[] }>(game)).scores); }
    catch (failure) { setLeaderError((failure as Error).message); }
  }
  async function ranked() {
    if (!player || operation.current) return;
    operation.current = true;
    setBusy('deal'); setDealError(false); setRatingError('');
    try {
      const { deck, ...online } = await rating<RatedDeal & { deck: number[] }>(game, '/deals', { player: player.id });
      setRound({ ...newRound(newDeal(game, deck)), since: Date.now(), online });
      setUndo([]);
    } catch { setDealError(true); }
    finally { operation.current = false; setBusy(undefined); }
  }
  async function submit() {
    if (!player || !round.online || round.posted || operation.current) return;
    const { id, signature, started, player: owner } = round.online;
    if (owner && owner !== player.id) return;
    operation.current = true;
    setBusy('submit'); setRatingError('');
    try {
      const result = await rating<Result>(game, '/submit', {
        deal: { id, signature, started, player: owner }, name: player.name, events: round.events,
      });
      setSaved({ ...round, posted: true, result });
      setNotice(result.score == null ? t('Результат опубликован', 'Result published')
        : t('Опубликовано очков:', 'Published score:') + ' ' + result.score);
    } catch (failure) { setRatingError((failure as Error).message); }
    finally { operation.current = false; setBusy(undefined); }
  }
  function card(place: Place, value?: number, concealed = false, hint?: string) {
    const label = concealed ? t('Закрытая карта', 'Face-down card') : value === undefined ? hint ?? t('Пустая колонка', 'Empty column')
      : aceToKing(value) + ' ' + suits[suit(value)];
    const draggable = playable && !concealed && value !== undefined && (game !== 'freecell' || place.area !== 'foundation');
    function drop(event: DragEvent) {
      event.preventDefault();
      if (dragging.current) transfer(dragging.current, place);
      dragging.current = undefined;
    }
    return <Button key={place.start ?? place.index} type="button" className={['solitaire-card', value === undefined ? 'slot' : '',
      concealed ? 'back' : value !== undefined && red(value) ? 'red' : '', same(place) ? 'chosen' : ''].join(' ')}
      aria-label={label} aria-pressed={same(place)} disabled={concealed || !playable}
      draggable={draggable} onClick={() => click(place)} onDoubleClick={() => auto(place)}
      onDragStart={(event: DragEvent<HTMLButtonElement>) => {
        if (!stack(deal, place).length) { event.preventDefault(); return; }
        dragging.current = place; select(place);
        event.dataTransfer.setData('text/plain', label);
        event.dataTransfer.effectAllowed = 'move';
      }}
      onDragEnd={() => { dragging.current = undefined; }}
      onDragOver={(event: DragEvent<HTMLButtonElement>) => { if (dragging.current) event.preventDefault(); }} onDrop={drop}>
      {concealed ? null : value === undefined ? <span aria-hidden="true">{place.area === 'foundation' ? suits[place.index] : ''}</span>
        : <CardFace value={value}/>}
    </Button>;
  }
  return <Frame className="solitaire-app" onContextMenu={(event: MouseEvent) => event.preventDefault()}>
    <Frame className="solitaire-toolbar" bgColor="$material">
      <Button type="button" disabled={!ready || !!busy || !player} onClick={() => void ranked()}>
        <New variant="16x16_4"/>{t('Новая сдача', 'New deal')}</Button>
      {(dealError || player === null) && <Button type="button" disabled={!ready || !!busy} onClick={() => {
        setRound({ ...newRound(newDeal(game)), offline: true }); setUndo([]); setDealError(false); setRatingError('');
      }}>{t('Играть офлайн', 'Play offline')}</Button>}
      <Button type="button" disabled={!playable || !undo.length || round.posted} onClick={() => {
        setRound({ ...undo.at(-1)!, since: round.since }); setUndo(undo.slice(0, -1));
      }}>{t('Отменить ход', 'Undo move')}</Button>
      <Button type="button" disabled={!ready} onClick={() => void viewRating()}>{t('Рейтинг', 'Leaderboard')}</Button>
      {finished === 52 && round.online && !round.posted && ratingError && <Button disabled={!!busy} onClick={() => void submit()}>
        {t('Повторить отправку', 'Retry submission')}</Button>}
    </Frame>
    <Frame className={'solitaire-table ' + game} role="group" aria-label={name} boxShadow="$in">
      <Frame className="solitaire-rack">
        <Frame className="solitaire-reserve" role="group" aria-label={game === 'klondike' ? t('Колода', 'Stock') : t('Свободные ячейки', 'Free cells')}>
          {game === 'klondike' ? <>
            <Button type="button" className={'solitaire-card ' + (deal.stock.length ? 'back' : 'slot')} disabled={!playable}
              aria-label={deal.stock.length ? t('Взять карту', 'Draw card') : t('Вернуть карты в колоду', 'Recycle stock')}
              onClick={() => { const next = draw(deal); if (next) commit(next); }}>
              {deal.stock.length ? <span className="solitaire-stock-count">{deal.stock.length}</span> : <span aria-hidden="true">↻</span>}
            </Button>
            {card({ area: 'waste', index: 0 }, deal.waste.at(-1), false, t('Сброс', 'Waste'))}
          </> : deal.cells.map((value, index) => card({ area: 'cell', index }, value ?? undefined, false, t('Свободная ячейка', 'Free cell') + ' ' + (index + 1)))}
        </Frame>
        <Frame className="solitaire-foundations" role="group" aria-label={t('Стопки мастей', 'Foundations')}>
          {deal.foundations.map((pile, index) => card({ area: 'foundation', index }, pile.at(-1), false, t('Стопка масти', 'Foundation') + ' ' + suits[index]))}
        </Frame>
      </Frame>
      <Frame className="solitaire-columns">
        {deal.columns.map((column, index) => <Frame key={index} className="solitaire-column" role="group"
          style={{ '--stack-slots': Math.max(1, column.length - 1 - deal.covered[index] / 2) } as CSSProperties}
          aria-label={t('Колонка', 'Column') + ' ' + (index + 1)}>
          {column.length ? column.map((value, start) => card({ area: 'column', index, start }, value, start < deal.covered[index]))
            : card({ area: 'column', index })}
        </Frame>)}
      </Frame>
    </Frame>
    <Frame className="solitaire-status" bgColor="$material" role="status">
      <Frame boxShadow="$in">{busy === 'deal' || (!saved && player !== null && !dealError) ? t('Получаем онлайн-сдачу…', 'Getting an online deal…')
        : dealError ? t('Онлайн-сдача недоступна', 'Online deal unavailable')
        : busy === 'submit' ? t('Отправляем результат…', 'Publishing result…')
        : (!leaderboard && ratingError) || notice || (finished === 52 ? t('Пасьянс сошёлся', 'Solitaire completed')
        : selected ? t('Выберите место для карты', 'Select a destination')
        : round.online ? t('Онлайн · ', 'Online · ') + name : player === null && !saved
          ? t('Профиль CLD/OS недоступен', 'CLD/OS profile unavailable') : t('Офлайн · ', 'Offline · ') + name)}</Frame>
      <Frame boxShadow="$in">{game === 'klondike' ? t('Очки', 'Score') + ' ' + points
        : t('Ходы', 'Moves') + ' ' + (round.result?.moves ?? round.events.length)} · {finished}/52 · {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</Frame>
    </Frame>
    {leaderboard && <Frame className="app-modal-backdrop">
      <Modal title={t('Онлайн-рейтинг', 'Online leaderboard')} role="dialog" aria-modal="true" hasWindowButton={false}
        dragOptions={{ disabled: true }}>
        <Modal.Content>
          <Frame className="solitaire-ranking" boxShadow="$in">
            <table><thead><tr><th>#</th><th>{t('Игрок', 'Player')}</th>
              <th>{game === 'klondike' ? t('Очки', 'Score') : t('Ходы', 'Moves')}</th><th>{t('Сек.', 'Sec.')}</th></tr></thead>
              <tbody>{leaders.map((leader, index) => <tr key={index}><td>{index + 1}</td><td>{leader.name}</td>
                <td>{leader.score ?? leader.moves}</td><td>{leader.seconds}</td></tr>)}</tbody>
            </table>
          </Frame>
          {player && <p>{t('Результат публикуется под именем', 'Results are published as')} <strong>{player.name}</strong></p>}
          {leaderError && <p role="alert">{leaderError}</p>}
          <Frame className="app-toolbar">
            <Button onClick={() => showLeaderboard(false)}>{t('Закрыть', 'Close')}</Button>
          </Frame>
        </Modal.Content>
      </Modal>
    </Frame>}
  </Frame>;
}
