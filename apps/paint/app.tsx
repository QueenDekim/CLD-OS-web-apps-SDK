import { useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '@react95/core/Button';
import { Frame } from '@react95/core/Frame';
import { Range } from '@react95/core/Range';
import { Brush } from '@react95/icons/Brush';
import { Undo } from '@react95/icons/Undo';
import { DiscardDialog, documentLimit, FileBar, useAppState, useShell } from '@cld-os/web-apps-sdk';
import './style.css';

const palette = ['#000000', '#555555', '#a0a0a0', '#ffffff', '#800000', '#ff0000', '#ff8700', '#ffff00', '#008000',
  '#00bb4a', '#00b5bd', '#000080', '#2677ff', '#800080', '#db3eba', '#8b512b'];
const tools = [
  { id: 'brush', ru: 'Кисть', en: 'Brush', glyph: <Brush aria-hidden="true" className="tool-icon"/> },
  { id: 'eraser', ru: 'Ластик', en: 'Eraser', glyph: '▱' },
  { id: 'line', ru: 'Линия', en: 'Line', glyph: '╱' },
  { id: 'rectangle', ru: 'Прямоугольник', en: 'Rectangle', glyph: '□' },
  { id: 'ellipse', ru: 'Эллипс', en: 'Ellipse', glyph: '○' },
] as const;
type Tool = typeof tools[number]['id'];
type Point = { x: number; y: number };
type Snapshot = { pixels: ImageData; revision: number };
type Drawing = { current: Snapshot; saved: number; name: string; counter: number; undo: Snapshot[]; redo: Snapshot[] };
type Stroke = { pointer: number; start: Point; end: Point; before: Snapshot; tool: Tool; color: string; width: number };
const blank = { width: 900, height: 560 };

function paint(context: CanvasRenderingContext2D, stroke: Stroke, end: Point) {
  const { start, tool, width, color } = stroke;
  context.lineWidth = width;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.strokeStyle = context.fillStyle = color;
  context.beginPath();
  if (tool === 'brush' || tool === 'eraser' || tool === 'line') {
    const from = tool === 'line' ? start : stroke.end;
    if (from.x === end.x && from.y === end.y) {
      context.arc(end.x, end.y, width / 2, 0, Math.PI * 2); context.fill();
    } else {
      context.moveTo(from.x, from.y); context.lineTo(end.x, end.y); context.stroke();
    }
  } else if (tool === 'rectangle') {
    context.strokeRect(start.x, start.y, end.x - start.x, end.y - start.y);
  } else {
    context.ellipse((start.x + end.x) / 2, (start.y + end.y) / 2, Math.abs(start.x - end.x) / 2,
      Math.abs(start.y - end.y) / 2, 0, 0, Math.PI * 2);
    context.stroke();
  }
  stroke.end = end;
}

function Paint() {
  const { t, connected, busy, documentRequest } = useShell();
  const canvas = useRef<HTMLCanvasElement>(null);
  const stroke = useRef<Stroke>();
  const past = useRef<Snapshot[]>([]);
  const future = useRef<Snapshot[]>([]);
  const counter = useRef(0);
  const [revision, setRevision] = useState(0);
  const [saved, setSaved] = useState(0);
  const [name, setName] = useState('');
  const [size, setSize] = useState(blank);
  const [tool, setTool] = useAppState<Tool>('tool', 'brush');
  const [color, setColor] = useAppState('color', palette[0]);
  const [width, setWidth] = useAppState('width', 5);
  const [drawing, setDrawing, drawingReady] = useAppState<Drawing | null>('drawing', null);
  const [initialized, setInitialized] = useState(false);
  const [notice, setNotice] = useState('');
  const [discard, setDiscard] = useState<() => void>();
  const [decoding, setDecoding] = useState(false);

  function reset(bitmap?: ImageBitmap, fileName = '') {
    const surface = canvas.current!;
    const ratio = bitmap ? Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height)) : 1;
    surface.width = bitmap ? Math.max(1, Math.round(bitmap.width * ratio)) : blank.width;
    surface.height = bitmap ? Math.max(1, Math.round(bitmap.height * ratio)) : blank.height;
    const context = surface.getContext('2d', { willReadFrequently: true })!;
    context.fillStyle = '#ffffff'; context.fillRect(0, 0, surface.width, surface.height);
    if (bitmap) context.drawImage(bitmap, 0, 0, surface.width, surface.height);
    setSize({ width: surface.width, height: surface.height });
    past.current = []; future.current = [];
    const next = ++counter.current;
    setRevision(next); setSaved(next); setName(fileName); setNotice('');
  }
  useLayoutEffect(() => {
    if (!drawingReady || initialized) return;
    if (!drawing) reset();
    else {
      const { current, undo, redo } = drawing;
      const surface = canvas.current!;
      surface.width = current.pixels.width;
      surface.height = current.pixels.height;
      surface.getContext('2d', { willReadFrequently: true })?.putImageData(current.pixels, 0, 0);
      setSize({ width: surface.width, height: surface.height });
      past.current = undo;
      future.current = redo;
      counter.current = drawing.counter;
      setRevision(current.revision);
      setSaved(drawing.saved);
      setName(drawing.name);
    }
    setInitialized(true);
  }, [drawingReady, initialized, drawing]);
  useLayoutEffect(() => {
    if (!initialized) return;
    const context = canvas.current!.getContext('2d')!;
    setDrawing({ current: snapshot(context), name, saved, counter: counter.current, undo: past.current, redo: future.current });
  }, [initialized, revision, saved, name]);

  function snapshot(context: CanvasRenderingContext2D): Snapshot {
    return { pixels: context.getImageData(0, 0, context.canvas.width, context.canvas.height), revision };
  }
  function travel(redo = false) {
    if (stroke.current || busy || decoding) return;
    const previous = redo ? future.current : past.current;
    const next = previous.pop();
    if (!next) return;
    const context = canvas.current!.getContext('2d')!;
    (redo ? past.current : future.current).push(snapshot(context));
    context.putImageData(next.pixels, 0, 0); setRevision(next.revision); setNotice('');
  }
  function point(event: PointerEvent<HTMLCanvasElement>): Point {
    const surface = event.currentTarget;
    const bounds = surface.getBoundingClientRect();
    return { x: (event.clientX - bounds.left) * surface.width / bounds.width,
      y: (event.clientY - bounds.top) * surface.height / bounds.height };
  }
  function draw(event: PointerEvent<HTMLCanvasElement>, current: Stroke) {
    const context = event.currentTarget.getContext('2d')!;
    if (current.tool !== 'brush' && current.tool !== 'eraser') context.putImageData(current.before.pixels, 0, 0);
    paint(context, current, point(event));
  }
  function cancelStroke() {
    if (!stroke.current) return;
    canvas.current?.getContext('2d')?.putImageData(stroke.current.before.pixels, 0, 0);
    stroke.current = undefined;
  }
  function changeDocument(action: () => void) {
    if (stroke.current || busy || decoding) return;
    if (revision !== saved) setDiscard(() => action);
    else action();
  }
  async function open() {
    const file = await documentRequest({ action: 'open' });
    if (file?.error) { setNotice(file.error); return; }
    if (!file?.name || !file.contents) return;
    setDecoding(true);
    try {
      const bitmap = await createImageBitmap(new Blob([file.contents]));
      try { reset(bitmap, file.name); } finally { bitmap.close(); }
    } catch { setNotice(t('Не удалось открыть изображение', 'Could not open the image')); }
    finally { setDecoding(false); }
  }
  async function save() {
    const surface = canvas.current;
    if (!surface || stroke.current || decoding || busy) return;
    const blob = await new Promise<Blob | null>(resolve => surface.toBlob(resolve, 'image/png'));
    if (!blob) { setNotice(t('Не удалось сформировать PNG', 'Could not encode the PNG')); return; }
    if (blob.size > documentLimit) { setNotice(t('Максимальный размер файла — 4 МиБ', 'Maximum file size is 4 MiB')); return; }
    const contents = await blob.arrayBuffer();
    const result = await documentRequest({ action: 'save', name: name ? `${name.replace(/\.[^.]+$/, '')}.png` : t('Рисунок.png', 'Drawing.png'), contents }, [contents]);
    if (result?.error) setNotice(result.error);
    if (result?.name) { setSaved(revision); setName(result.name); setNotice(t('Файл сохранён', 'File saved')); }
  }

  return <Frame className="standard-app paint-app" onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || discard) return;
    const key = event.key.toLowerCase();
    if (key === 'z' || key === 'y') { event.preventDefault(); travel(key === 'y' || event.shiftKey); }
    if (key === 's') { event.preventDefault(); if (connected) void save(); }
  }}>
    <FileBar t={t} enabled={connected} busy={busy || decoding || !initialized} onNew={() => changeDocument(() => reset())}
      onOpen={() => changeDocument(() => void open())} onSave={() => void save()}>
      {[false, true].map(redo => {
        const label = redo ? t('Повторить', 'Redo') : t('Отменить', 'Undo');
        return <Button key={label} className="tool-button" aria-label={label} title={label} onClick={() => travel(redo)}
          disabled={busy || decoding || !(redo ? future : past).current.length}>
          <Undo className={`tool-icon ${redo ? 'paint-redo' : ''}`} aria-hidden="true"/>
        </Button>;
      })}
    </FileBar>
    <Frame className="app-toolbar" role="toolbar" aria-label={t('Инструменты рисования', 'Drawing tools')}>
      {tools.map(({ id, ru, en, glyph }) => <Button key={id} aria-pressed={tool === id} className="tool-button paint-tool"
        aria-label={t(ru, en)} title={t(ru, en)} onClick={() => setTool(id)}>{glyph}</Button>)}
      <label>{t('Толщина', 'Size')}<Range value={width} min={1} max={40} onChange={event => setWidth(Number(event.target.value))}/></label>
    </Frame>
    <Frame className="paint-surface"><canvas ref={canvas} tabIndex={0} aria-label={t('Холст', 'Canvas')}
      onPointerDown={event => {
        if (event.button !== 0 || stroke.current || busy || decoding || discard || !initialized) return;
        const from = point(event);
        event.currentTarget.focus({ preventScroll: true }); event.currentTarget.setPointerCapture(event.pointerId);
        stroke.current = { start: from, end: from, pointer: event.pointerId, tool, width,
          color: tool === 'eraser' ? '#ffffff' : color, before: snapshot(event.currentTarget.getContext('2d')!) };
        draw(event, stroke.current);
      }} onPointerMove={event => {
        if (stroke.current?.pointer === event.pointerId) draw(event, stroke.current);
      }} onPointerUp={event => {
        const current = stroke.current;
        if (!current || current.pointer !== event.pointerId) return;
        if (current.end.x !== point(event).x || current.end.y !== point(event).y) draw(event, current);
        const limit = Math.min(16, Math.max(2, Math.floor((24 * 1024 * 1024) / current.before.pixels.data.byteLength)));
        past.current.push(current.before);
        if (past.current.length > limit) past.current.shift();
        future.current = []; stroke.current = undefined;
        setRevision(++counter.current); setNotice('');
      }} onPointerCancel={cancelStroke} onLostPointerCapture={cancelStroke}/></Frame>
    <Frame className="app-toolbar paint-palette" role="group" aria-label={t('Палитра', 'Palette')}>
      {palette.map(value => <Button key={value} className="paint-color" aria-label={`${t('Цвет', 'Color')} ${value}`} title={value}
        aria-pressed={color === value} onClick={() => setColor(value)}><span style={{ backgroundColor: value }}/></Button>)}
    </Frame>
    <Frame className="app-status" role="status">{notice || `${name || t('Без имени', 'Untitled')}${revision !== saved ? ' *' : ''} · ${size.width} × ${size.height}`}</Frame>
    {discard && <DiscardDialog t={t} cancel={() => setDiscard(undefined)} accept={() => { setDiscard(undefined); discard(); }}/>}
  </Frame>;
}

createRoot(document.getElementById('root')!).render(<Paint/>);
