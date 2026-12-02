import { createRoot } from 'react-dom/client';
import type { KeyboardEvent, MouseEvent } from 'react';
import { Button } from '@react95/core/Button';
import { Frame } from '@react95/core/Frame';
import { useAppState, useShell } from '@cld-os/web-apps-sdk';
import './style.css';

const width = 9;
const mineCount = 10;
const cells = Array.from({ length: width * width }, (_, index) => index);
const neighbours = cells.map(index => cells.filter(other => index !== other
  && Math.abs(index % width - other % width) <= 1 && Math.abs(Math.floor(index / width) - Math.floor(other / width)) <= 1));
type Board = { mines: number[]; open: number[]; flags: number[]; hit?: number };
const empty: Board = { mines: [], open: [], flags: [] };

function Game() {
  const { t } = useShell();
  const [board, setBoard] = useAppState('board', empty);
  const won = board.open.length === cells.length - mineCount;
  const finished = won || board.hit !== undefined;
  function reveal(index: number) {
    if (finished || board.flags.includes(index)) return;
    const mines = [...board.mines];
    if (!mines.length) {
      const eligible = cells.filter(other => index !== other && !neighbours[index].includes(other));
      for (let i = 0; i < mineCount; i++) mines.push(eligible.splice(Math.floor(Math.random() * eligible.length), 1)[0]);
    }
    if (mines.includes(index)) { setBoard({ ...board, mines, hit: index }); return; }
    const open = new Set(board.open);
    const queued = [index];
    for (const next of queued) {
      if (open.has(next) || board.flags.includes(next) || mines.includes(next)) continue;
      open.add(next);
      if (!neighbours[next].some(other => mines.includes(other))) queued.push(...neighbours[next]);
    }
    setBoard({ ...board, mines, open: [...open] });
  }
  function flag(index: number) {
    if (finished || board.open.includes(index)) return;
    const exists = board.flags.includes(index);
    setBoard({ ...board, flags: exists ? board.flags.filter(other => other !== index) : [...board.flags, index] });
  }
  return <Frame className="mine-window" onContextMenu={(event: MouseEvent) => event.preventDefault()}>
    <Frame className="mine-toolbar">
      <Button onClick={() => setBoard(empty)}>{t('Новая игра', 'New Game')}</Button>
      <span role="status">{won ? t('Победа', 'You won') : finished ? t('Мина!', 'Mine!')
        : `${t('Мин осталось', 'Mines left')} ${mineCount - board.flags.length}`}</span>
    </Frame>
    <Frame className="mine-board" role="group" aria-label={t('Игровое поле', 'Minefield')}>
      {cells.map(index => {
        const open = board.open.includes(index);
        const marked = board.flags.includes(index);
        const count = neighbours[index].filter(other => board.mines.includes(other)).length;
        const value = finished && board.mines.includes(index) ? '✹' : marked ? '⚑' : open && count ? String(count) : '';
        return <Button key={index} className={open ? 'mine-open' : ''} aria-label={`${Math.floor(index / width) + 1}, ${index % width + 1} ${value}`}
          onClick={() => reveal(index)} onContextMenu={(event: MouseEvent) => { event.preventDefault(); flag(index); }}
          onKeyDown={(event: KeyboardEvent) => { if (event.code === 'KeyF') { event.preventDefault(); flag(index); } }}>{value}</Button>;
      })}
    </Frame>
  </Frame>;
}

createRoot(document.getElementById('root')!).render(<Game/>);
