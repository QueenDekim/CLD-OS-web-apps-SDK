import { useState } from 'react';
import type { MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { Frame } from '@react95/core/Frame';
import { TextArea } from '@react95/core/TextArea';
import Markdown from 'react-markdown';
import gfm from 'remark-gfm';
import highlight from 'rehype-highlight';
import { DiscardDialog, documentLimit, FileBar, useAppState, useShell } from '@cld-os/web-apps-sdk';
import './style.css';

function Editor() {
  const { t, connected, busy, documentRequest } = useShell();
  const [source, setSource] = useAppState('source', '');
  const [filename, setFilename] = useAppState('filename', '');
  const [saved, setSaved] = useAppState('saved', '');
  const [status, setStatus] = useState('');
  const [discard, setDiscard] = useState<() => void>();
  function replace(text: string, name = '') {
    setSource(text); setFilename(name); setSaved(text); setStatus('');
  }
  function change(work: () => void) {
    if (source === saved) work();
    else setDiscard(() => work);
  }
  async function load() {
    const file = await documentRequest({ action: 'open' });
    if (file?.error) setStatus(file.error);
    else if (file?.contents) {
      try { replace(new TextDecoder('utf-8', { fatal: true }).decode(file.contents), file.name); }
      catch { setStatus(t('Файл не является текстом UTF-8', 'The file is not UTF-8 text')); }
    }
  }
  async function save() {
    const { buffer } = new TextEncoder().encode(source);
    if (buffer.byteLength > documentLimit) { setStatus(t('Максимальный размер — 4 МиБ', 'Maximum file size is 4 MiB')); return; }
    const reply = await documentRequest({ action: 'save', name: filename || 'untitled.md', contents: buffer }, [buffer]);
    if (reply?.error) setStatus(reply.error);
    else if (reply?.name) { setFilename(reply.name); setSaved(source); setStatus(''); }
  }
  return <Frame className="markdown-app" onContextMenu={(event: MouseEvent) => event.preventDefault()}>
    <FileBar t={t} enabled={connected} busy={busy} onNew={() => change(() => replace(''))}
      onOpen={() => change(() => void load())} onSave={() => void save()}/>
    <Frame className="markdown-columns">
      <Frame className="markdown-pane"><header>{t('Исходный текст', 'Source')}</header>
        <TextArea spellCheck={false} aria-label={t('Исходный текст', 'Markdown source')} value={source} onChange={event => setSource(event.currentTarget.value)}/>
      </Frame>
      <Frame className="markdown-pane">
        <header>{t('Предпросмотр', 'Preview')}</header>
      <Frame className="markdown-preview" aria-label={t('Предпросмотр', 'Preview')} boxShadow="$in">
        <Markdown skipHtml remarkPlugins={[gfm]} rehypePlugins={[highlight]} components={{ a: ({ children, href }) => <a href={href}
          target="_blank" rel="noopener noreferrer">{children}</a> }}>{source}</Markdown>
      </Frame>
      </Frame>
    </Frame>
    <Frame className="app-status" aria-live="polite">{status || filename || t('Новый документ', 'Untitled document')}</Frame>
    {discard && <DiscardDialog t={t} cancel={() => setDiscard(undefined)} accept={() => { setDiscard(undefined); discard(); }}/>}
  </Frame>;
}

createRoot(document.getElementById('root')!).render(<Editor/>);
