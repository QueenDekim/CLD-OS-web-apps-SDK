import { useEffect, useRef, useState } from 'react';
import type { FormEvent, MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '@react95/core/Button';
import { Frame } from '@react95/core/Frame';
import { Input } from '@react95/core/Input';
import { useAppState, useShell } from '@cld-os/web-apps-sdk';
import { useFollowTail } from '@cld-os/web-apps-sdk';
import './style.css';

const namePattern = /^[a-zA-Z_][a-zA-Z0-9_\-[\]{}]{0,29}$/;
const targetPattern = /^[#&]?[a-zA-Z0-9_\-[\]{}]{1,60}$/;

function Chat() {
  const { t } = useShell();
  const [address, setAddress] = useAppState('address', '');
  const [nick, setNick] = useAppState('nickname', '');
  const [target, setTarget] = useAppState('target', '#lobby');
  const [message, setMessage] = useState('');
  const [lines, setLines] = useState<string[]>([]);
  const [status, setStatus] = useState<'idle' | 'connecting' | 'connected'>('idle');
  const socket = useRef<WebSocket>();
  const tail = useFollowTail<HTMLDivElement>(lines);
  const append = (line: string) => setLines(values => [...values.slice(-299), line.slice(0, 600)]);
  useEffect(() => () => socket.current?.close(), []);
  function disconnect() {
    const connection = socket.current;
    if (connection?.readyState === WebSocket.OPEN) connection.send('QUIT :CLD/OS');
    connection?.close();
  }
  function connect(event: FormEvent) {
    event.preventDefault();
    if (socket.current) { disconnect(); return; }
    try {
      const url = new URL(address);
      if (url.protocol !== 'wss:' || url.username || url.password || !namePattern.test(nick)) throw new Error();
      const connection = new WebSocket(url, 'text.ircv3.net');
      socket.current = connection;
      setStatus('connecting'); setLines([]);
      connection.onopen = () => {
        connection.send(`NICK ${nick}`);
        connection.send(`USER ${nick} 0 * :CLD/OS IRC Client`);
      };
      connection.onmessage = event => {
        if (typeof event.data !== 'string') return;
        for (const original of event.data.split(/\r?\n/).slice(0, 64)) {
          if (!original) continue;
          const line = original.replace(/^@[^ ]+ +/, '');
          if (line.startsWith('PING ')) { connection.send(`PONG ${line.slice(5, 500)}`); continue; }
          const match = line.match(/^(?::([^ ]+) )?(\S+)(?: (.*))?$/);
          if (!match) continue;
          const [, prefix, command, args = ''] = match;
          if (command === '001') {
            setStatus('connected');
            if (/^[#&]/.test(target) && targetPattern.test(target)) connection.send(`JOIN ${target}`);
          }
          if (command === 'PRIVMSG' || command === 'NOTICE') {
            const separator = args.indexOf(' :');
            if (separator > 0) append(`[${args.slice(0, separator)}] ${prefix?.split('!')[0] ?? ''}: ${args.slice(separator + 2)}`);
          } else if (!['372', '375', '376'].includes(command)) append(line);
        }
      };
      connection.onerror = () => append(t('Ошибка соединения IRC', 'IRC connection failed'));
      connection.onclose = () => { socket.current = undefined; setStatus('idle'); };
    } catch { append(t('Укажите адрес wss:// и ник из латинских букв', 'Enter a wss:// URL and a valid IRC nickname')); }
  }
  function send(event: FormEvent) {
    event.preventDefault();
    const text = message.trim().replace(/[\r\n\0]/g, '');
    if (!text || status !== 'connected' || !targetPattern.test(target)) return;
    if (new TextEncoder().encode(text).length > 400) {
      append(t('Сообщение слишком длинное', 'Message is too long'));
      return;
    }
    socket.current?.send(`PRIVMSG ${target} :${text}`);
    append(`[${target}] ${nick}: ${text}`); setMessage('');
  }
  return <Frame className="irc-app" onContextMenu={(event: MouseEvent) => event.preventDefault()}>
    <form className="irc-controls" onSubmit={connect}>
      <Input aria-label="IRC WebSocket" placeholder="wss://" value={address} disabled={status !== 'idle'}
        onChange={event => setAddress(event.currentTarget.value)} maxLength={400}/>
      <Input aria-label={t('Ник', 'Nickname')} placeholder={t('Ник', 'Nickname')} value={nick} disabled={status !== 'idle'}
        onChange={event => setNick(event.currentTarget.value)} maxLength={30}/>
      <Button type="submit">{status === 'idle' ? t('Подключиться', 'Connect') : t('Отключиться', 'Disconnect')}</Button>
    </form>
    <div className="irc-history" ref={tail.ref} onScroll={tail.scroll} role="log" aria-label="IRC" tabIndex={0}>
      {lines.map((line, index) => <div key={index}>{line}</div>)}
    </div>
    {!tail.following && <Button onClick={tail.jump}>{t('В конец', 'Jump to end')}</Button>}
    <form className="irc-controls" onSubmit={send}>
      <Input aria-label={t('Канал или ник', 'Channel or nickname')} value={target} onChange={event => setTarget(event.currentTarget.value)}/>
      <Button type="button" disabled={status !== 'connected' || !targetPattern.test(target) || !/^[#&]/.test(target)}
        onClick={() => socket.current?.send(`JOIN ${target}`)}>Join</Button>
      <Input className="irc-message" aria-label={t('Сообщение', 'Message')} value={message} maxLength={400}
        onChange={event => setMessage(event.currentTarget.value)}/>
      <Button type="submit" disabled={status !== 'connected'}>{t('Отправить', 'Send')}</Button>
    </form>
  </Frame>;
}

createRoot(document.getElementById('root')!).render(<Chat/>);
