import type { KeyboardEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '@react95/core/Button';
import { Frame } from '@react95/core/Frame';
import { useAppState, useShell } from '@cld-os/web-apps-sdk';
import './style.css';

type Operator = '+' | '−' | '×' | '÷';
type State = { input: string; left?: number; operator?: Operator; repeat?: [Operator, number]; fresh: boolean; memory: number };
const initial: State = { input: '0', fresh: true, memory: 0 };
const operations: Operator[] = ['+', '−', '×', '÷'];
const format = (number: number) => Number.isFinite(number) ? String(Number(number.toPrecision(13))) : 'error';

function calculate(left: number, operator: Operator, right: number) {
  switch (operator) {
    case '+': return left + right;
    case '−': return left - right;
    case '×': return left * right;
    case '÷': return left / right;
  }
}

function update(state: State, key: string): State {
  const value = Number(state.input);
  if (key === 'C') return { ...initial, memory: state.memory };
  if (key === 'CE') return { ...state, input: '0', fresh: true };
  if (key === 'MC') return { ...state, memory: 0 };
  if (key === 'MR') return { ...state, input: format(state.memory), fresh: false };
  if (key === 'M+' || key === 'M−') {
    const memory = state.memory + (key === 'M+' ? value : -value);
    return Number.isFinite(memory) ? { ...state, memory: Number(format(memory)) } : state;
  }
  if (/^[0-9.]$/.test(key)) {
    const start = state.fresh || state.input === 'error';
    const text = start ? '0' : state.input;
    if (text.length >= 16 || (key === '.' && text.includes('.'))) return state;
    return { ...(state.input === 'error' ? { ...initial, memory: state.memory } : state), repeat: undefined,
      input: text === '0' && key !== '.' ? key : text + key, fresh: false };
  }
  if (state.input === 'error') return state;
  if (key === '⌫') {
    if (state.fresh) return state;
    const text = state.input.slice(0, -1);
    return { ...state, input: text && text !== '-' ? text : '0' };
  }
  if (key === '±') return { ...state, input: value === 0 ? '0' : state.input.startsWith('-') ? state.input.slice(1) : `-${state.input}`, fresh: false };
  if (key === '√') return { ...state, input: format(Math.sqrt(value)), fresh: false };
  if (key === '%') {
    const base = state.operator === '+' || state.operator === '−' ? state.left ?? 1 : 1;
    return { ...state, input: format(base * (value / 100)), fresh: false };
  }
  if (key === '=') {
    const next: [Operator, number] | undefined = state.operator ? [state.operator, value] : state.repeat;
    if (!next) return state;
    return { ...state, input: format(calculate(state.left ?? value, ...next)), left: undefined, operator: undefined, repeat: next, fresh: true };
  }
  if (operations.includes(key as Operator)) {
    const left = state.operator && state.left !== undefined && !state.fresh ? calculate(state.left, state.operator, value) : value;
    return { ...state, input: format(left), left, operator: key as Operator, repeat: undefined, fresh: true };
  }
  return state;
}

const keys = ['MC', 'MR', 'M+', 'M−', '⌫', 'CE', 'C', '÷', '7', '8', '9', '×', '4', '5', '6', '−',
  '1', '2', '3', '+', '0', '.', '±', '=', '%', '√'];
const keyboard: Record<string, string> = { '/': '÷', '*': '×', '-': '−', ',': '.', Enter: '=', Backspace: '⌫', Escape: 'C', Delete: 'CE' };

function Calculator() {
  const { t, language } = useShell();
  const [state, setState] = useAppState('calculator', initial);
  const press = (key: string) => setState(current => update(current, key));
  return <Frame className="standard-app calculator-app" tabIndex={0} aria-label={t('Калькулятор', 'Calculator')} onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey || (event.key === 'Enter' && event.target instanceof HTMLButtonElement)) return;
    const key = keyboard[event.key] ?? event.key;
    if (keys.includes(key)) { event.preventDefault(); press(key); }
  }}>
    <Frame className="calculator-body">
      <Frame className="calculator-display" aria-live="polite" aria-label={t('Результат', 'Result')}>
        <span aria-label={t('Память', 'Memory')}>{state.memory !== 0 ? 'M' : ''}</span>
        <output>{state.input === 'error' ? t('Ошибка', 'Error') : language === 'ru' ? state.input.replace('.', ',') : state.input}</output>
      </Frame>
      <Frame className="calculator-keys">
        {keys.map(key => <Button key={key} className={key === '=' ? 'calculator-equals' : undefined} onClick={() => press(key)}
          title={key === '⌫' ? t('Удалить цифру', 'Backspace') : undefined}>{key === '.' && language === 'ru' ? ',' : key}</Button>)}
      </Frame>
    </Frame>
  </Frame>;
}

createRoot(document.getElementById('root')!).render(<Calculator/>);
