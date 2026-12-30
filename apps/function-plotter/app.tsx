import { useEffect, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '@react95/core/Button';
import { Frame } from '@react95/core/Frame';
import { Input } from '@react95/core/Input';
import jsep from 'jsep';
import type { Expression } from 'jsep';
import { useAppState, useShell } from '@cld-os/web-apps-sdk';
import './style.css';

const functions: Record<string, (x: number) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, sqrt: Math.sqrt, abs: Math.abs, log: Math.log,
  exp: Math.exp, floor: Math.floor, ceil: Math.ceil, asin: Math.asin, acos: Math.acos, atan: Math.atan,
};
const operators: Record<string, (a: number, b: number) => number> =
  { '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => a / b, '**': (a, b) => a ** b };
jsep.addBinaryOp('**', 11, true);
const defaultFormula = 'sqrt(1 - (abs(x) - 1)^2); -2.5 * sqrt(1 - sqrt(abs(x) / 2))';
const defaultBounds = ['-3', '3', '-3', '2'];
function compile(node: Expression): (x: number) => number {
  if (node.type === 'Literal' && typeof node.value === 'number') return () => node.value as number;
  if (node.type === 'Identifier') {
    if (node.name === 'x') return x => x;
    if (node.name === 'pi') return () => Math.PI;
    if (node.name === 'e') return () => Math.E;
  }
  if (node.type === 'UnaryExpression' && (node.operator === '-' || node.operator === '+')) {
    const argument = compile(node.argument as Expression);
    return x => node.operator === '-' ? -argument(x) : argument(x);
  }
  if (node.type === 'BinaryExpression' && typeof node.operator === 'string' && Object.hasOwn(operators, node.operator)) {
    const operation = operators[node.operator];
    const left = compile(node.left as Expression), right = compile(node.right as Expression);
    return x => operation(left(x), right(x));
  }
  if (node.type === 'CallExpression') {
    const callee = node.callee as Expression;
    const args = node.arguments as Expression[];
    if (callee.type === 'Identifier' && typeof callee.name === 'string' && Object.hasOwn(functions, callee.name) && args.length === 1) {
      const fn = functions[callee.name], arg = compile(args[0]);
      return x => fn(arg(x));
    }
  }
  throw new Error('Unsupported expression');
}

function Plotter() {
  const { t, theme } = useShell();
  const [formula, setFormula] = useAppState('formula', defaultFormula);
  const [bounds, setBounds] = useAppState('bounds', defaultBounds);
  const [notice, setNotice] = useState('');
  const surface = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = surface.current!;
    function draw() {
      const ctx = element.getContext('2d')!;
      const width = element.clientWidth, height = element.clientHeight;
      if (!width || !height) return;
      element.width = width; element.height = height;
      const dark = theme === 'dark';
      ctx.fillStyle = getComputedStyle(element).getPropertyValue('--r95-color-inputBackground').trim() || '#fff'; ctx.fillRect(0, 0, width, height);
      try {
        const [xmin, xmax, ymin, ymax] = bounds.map(Number);
        if (![xmin, xmax, ymin, ymax].every(Number.isFinite) || xmin >= xmax || ymin >= ymax) throw new Error();
        const X = (x: number) => (x - xmin) * width / (xmax - xmin);
        const Y = (y: number) => height - (y - ymin) * height / (ymax - ymin);
        ctx.strokeStyle = dark ? '#818b8c' : '#a9a9a9'; ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, Y(0)); ctx.lineTo(width, Y(0)); ctx.moveTo(X(0), 0); ctx.lineTo(X(0), height); ctx.stroke();
        formula.split(';').map(value => value.trim()).filter(Boolean).slice(0, 6).forEach((value, index) => {
          const fn = compile(jsep(value.replaceAll('^', '**')));
          ctx.strokeStyle = (dark
            ? ['#80bfff', '#ff938b', '#83d7a2', '#d7aff8', '#81ded1', '#edcf87']
            : ['#000080', '#a02020', '#037050', '#5d236c', '#005973', '#a84b08'])[index];
          ctx.lineWidth = 2; ctx.beginPath();
          let last: number | undefined;
          for (let px = 0; px <= width; px++) {
            const y = Y(fn(xmin + px * (xmax - xmin) / width));
            if (!Number.isFinite(y) || Math.abs(y) > height * 8) { last = undefined; continue; }
            if (last === undefined || Math.abs(y - last) > height * .6) ctx.moveTo(px, y);
            else ctx.lineTo(px, y);
            last = y;
          }
          ctx.stroke();
        });
        setNotice('');
      } catch { setNotice(t('Проверьте формулы и диапазоны', 'Check the expressions and axis ranges')); }
    }
    const resize = new ResizeObserver(draw);
    resize.observe(element);
    draw();
    return () => resize.disconnect();
  }, [formula, bounds, t, theme]);
  return <Frame className="plot-app" onContextMenu={(event: MouseEvent) => event.preventDefault()}>
    <Frame className="plot-input"><label>f(x)</label><Input aria-label={t('Формулы через точку с запятой', 'Expressions separated by semicolons')}
      value={formula} maxLength={512} onChange={event => setFormula(event.currentTarget.value)}/>
      <Button onClick={() => { setFormula(defaultFormula); setBounds(defaultBounds); }}>
        {t('Сбросить', 'Reset')}
      </Button></Frame>
    <Frame className="plot-input">{[t('X мин.', 'X min'), t('X макс.', 'X max'), t('Y мин.', 'Y min'), t('Y макс.', 'Y max')].map((label, i) =>
      <label key={label}>{label}<Input type="number" aria-label={label} value={bounds[i]}
        onChange={event => setBounds(bounds.map((value, index) => index === i ? event.currentTarget.value : value))}/></label>)}</Frame>
    <canvas ref={surface} aria-label={t('График функций', 'Function plot')}/>
    <Frame role="status">{notice}</Frame>
  </Frame>;
}

createRoot(document.getElementById('root')!).render(<Plotter/>);
