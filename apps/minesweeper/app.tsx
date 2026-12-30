import { useState, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '@react95/core/Button';
import { Frame } from '@react95/core/Frame';
import { useShell } from '@cld-os/web-apps-sdk';
import './style.css';

const SIZE = 9;
const MINES = 10;
const TOTAL = SIZE * SIZE;

type Cell = { mine: boolean; open: boolean; flag: boolean; count: number };
type Status = 'ready' | 'playing' | 'won' | 'lost';

const colors = [
  'transparent', '#0000ff', '#008000', '#ff0000', '#000080',
  '#800000', '#008080', '#000000', '#808080',
];

function emptyBoard(): Cell[] {
  return Array.from({ length: TOTAL }, () => ({
    mine: false, open: false, flag: false, count: 0,
  }));
}

function neighbors(index: number) {
  const x = index % SIZE;
  const y = Math.floor(index / SIZE);
  const result: number[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && nx < SIZE && ny >= 0 && ny < SIZE) {
        result.push(ny * SIZE + nx);
      }
    }
  }
  return result;
}

function generate(board: Cell[], first: number) {
  const safe = new Set([first, ...neighbors(first)]);
  let placed = 0;
  while (placed < MINES) {
    const index = Math.floor(Math.random() * TOTAL);
    if (safe.has(index) || board[index].mine) continue;
    board[index].mine = true;
    placed++;
  }
  board.forEach((cell, index) => {
    cell.count = neighbors(index).filter(i => board[i].mine).length;
  });
}

function Counter({ value }: { value: number }) {
  return <Frame className="counter">{String(value).padStart(3, '0')}</Frame>;
}

function App() {
  const { t } = useShell();
  const [board, setBoard] = useState(emptyBoard);
  const [status, setStatus] = useState<Status>('ready');
  const [time, setTime] = useState(0);
  const [exploded, setExploded] = useState(-1);
  const flags = board.filter(cell => cell.flag).length;
  const finished = status === 'won' || status === 'lost';

  useEffect(() => {
    if (status !== 'playing') return;
    const timer = setInterval(() => setTime(value => Math.min(999, value + 1)), 1000);
    return () => clearInterval(timer);
  }, [status]);

  function reset() {
    setBoard(emptyBoard());
    setTime(0);
    setExploded(-1);
    setStatus('ready');
  }

  function toggleFlag(index: number) {
    if (finished || board[index].open) return;
    if (!board[index].flag && flags >= MINES) return;
    const next = board.map(cell => ({ ...cell }));
    next[index].flag = !next[index].flag;
    setBoard(next);
  }

  function reveal(index: number) {
    if (finished || board[index].flag || board[index].open) return;
    const next = board.map(cell => ({ ...cell }));
    if (status === 'ready') {
      generate(next, index);
      setStatus('playing');
    }
    if (next[index].mine) {
      next.forEach(cell => { if (cell.mine) cell.open = true; });
      setExploded(index);
      setStatus('lost');
      setBoard(next);
      return;
    }
    const queue = [index];
    while (queue.length) {
      const current = queue.pop()!;
      const cell = next[current];
      if (cell.open || cell.flag || cell.mine) continue;
      cell.open = true;
      if (cell.count === 0) queue.push(...neighbors(current));
    }
    if (next.every(cell => cell.mine || cell.open)) {
      next.forEach(cell => { if (cell.mine) cell.flag = true; });
      setStatus('won');
    }
    setBoard(next);
  }

  function content(cell: Cell) {
    if (status === 'lost' && cell.flag && !cell.mine) return '❌';
    if (cell.flag) return '🚩';
    if (!cell.open) return '';
    return cell.mine ? '💣' : cell.count || '';
  }

  return (
    <Frame className="game" onContextMenu={(event: React.MouseEvent) => event.preventDefault()}>
      <Frame className="score">
        <Counter value={MINES - flags}/>
        <Button className="reset" onClick={reset} title={t('Новая игра', 'New game')}>
          {status === 'lost' ? '😵' : status === 'won' ? '😎' : '🙂'}
        </Button>
        <Counter value={time}/>
      </Frame>
      <Frame className="board" style={{ gridTemplateColumns: 'repeat(' + SIZE + ', 1fr)' }}>
        {board.map((cell, index) => (
          <Button key={index} className={cell.open ? 'cell open' : 'cell'}
            onClick={() => reveal(index)}
            onContextMenu={(event: React.MouseEvent<HTMLButtonElement>) => { event.preventDefault(); toggleFlag(index); }}
            style={{
              color: cell.flag || (cell.open && cell.mine) ? '#000' : colors[cell.open ? cell.count : 0],
              background: index === exploded ? '#ff0000' : '#c0c0c0',
            }}>
            <span className={cell.flag || (cell.open && cell.mine) ? 'symbol' : undefined}>{content(cell)}</span>
          </Button>
        ))}
      </Frame>
      <Frame className="hint">
        {status === 'won' ? t('Победа!', 'You win!')
          : status === 'lost' ? t('Игра окончена', 'Game over')
          : t('ЛКМ — открыть, ПКМ — флаг', 'Left click — open, right click — flag')}
      </Frame>
    </Frame>
  );
}

createRoot(document.getElementById('root')!).render(<App/>);
