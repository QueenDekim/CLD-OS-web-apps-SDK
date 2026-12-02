import {
  type ClientMessage,
  type LobbyListing,
  type LobbyState,
  type NewLobby,
  type NewRecord,
  type RecordPlaces,
  PING,
  PONG,
  PROTOCOL,
  type RefusedReason,
  type ResultEntry,
  type ServerMessage,
  type TrackBoards,
} from "./protocol";

/**
 * The race server's address (e.g. https://three-four-go.you.workers.dev),
 * from VITE_THREE_FOUR_GO_SERVER. An empty address enables solo races only.
 */
export const SERVER = (import.meta.env.VITE_THREE_FOUR_GO_SERVER ?? "https://cld-store.dekimdev.ru/v1/three-four-go").replace(/\/+$/, "");
export const onlineAvailable = SERVER !== "";

/** Keep-alive ping interval (answered by the server for free). */
const PING_EVERY = 30_000;
/** Clock sync: this many round trips right after joining (and fewer at each start), this far apart. */
const SYNC_SAMPLES = 5;
const START_SYNC_SAMPLES = 3;
const SYNC_SPACING = 200;

/**
 * Why talking to the server failed: it's over its free daily limit (or
 * down), we can't reach it, it doesn't allow this site (ALLOWED_ORIGINS), or
 * it answered nonsense.
 */
export type ServerProblem = "busy" | "unreachable" | "not-allowed" | "outdated" | "bad-reply";

export class ServerError extends Error {
  constructor(readonly problem: ServerProblem) {
    super(`3-4-Go! server: ${problem}`);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  if (!onlineAvailable) throw new ServerError("unreachable");
  let response: Response;
  try {
    response = await fetch(`${SERVER}${path}`, { ...init, headers: { "Content-Type": "application/json" } });
  } catch {
    throw new ServerError("unreachable");
  }
  if (response.status === 429 || response.status >= 500) throw new ServerError("busy");
  if (response.status === 403) throw new ServerError("not-allowed");
  // Asking for something it doesn't have: a server older than this game.
  if (response.status === 404) throw new ServerError("outdated");
  if (!response.ok) throw new ServerError("bad-reply");
  try {
    return (await response.json()) as T;
  } catch {
    throw new ServerError("bad-reply");
  }
}

/** The open lobbies, newest first. */
export const listLobbies = () => call<LobbyListing[]>("/lobbies");

/** Makes a lobby; returns its code. Join it with `joinLobby` to become its host. */
export async function createLobby(lobby: NewLobby) {
  const { code } = await call<{ code: string }>("/lobbies", { method: "POST", body: JSON.stringify(lobby) });
  return code;
}

/** A track's global records boards. */
export const getBoards = (track: string) => call<TrackBoards>(`/records/${encodeURIComponent(track)}`);

/** Sends a finished race to the global records; returns where it got on the boards. */
export const submitRecord = (record: NewRecord) =>
  call<RecordPlaces>("/records", { method: "POST", body: JSON.stringify(record) });

export type LobbyEvents = {
  /** You're in. `you` is your player id. Called again after a reconnect (with a new id). */
  welcome(you: string, lobby: LobbyState): void;
  /** The lobby changed (players, cars, names, settings, host). */
  lobby(lobby: LobbyState): void;
  /** The host started a race. */
  start(start: Extract<ServerMessage, { type: "start" }>): void;
  /** Other cars' states during a race. */
  state(state: Extract<ServerMessage, { type: "state" }>): void;
  /** The race is over; everyone's back in the lobby. */
  results(rows: ResultEntry[]): void;
  /** Not let in (or the lobby is gone). The connection is closed. */
  refused(reason: RefusedReason): void;
  /** Connection lost for good (after one try at reconnecting), or never made. */
  closed(problem: ServerProblem): void;
};

export type LobbyConnection = {
  send(message: Exclude<ClientMessage, { type: "hello" | "time" }>): void;
  /** Leave the lobby. No more events after this. */
  close(): void;
  /** Server clock minus ours, in ms (0 until measured). */
  clockOffset(): number;
};

/** Joins the lobby with this code. Wrong password, full lobby etc. come back as `refused`. */
export function joinLobby(
  code: string,
  hello: { name: string; car: string; password: string },
  events: LobbyEvents,
): LobbyConnection {
  const url = `${SERVER.replace(/^http/, "ws")}/lobbies/${encodeURIComponent(code)}/socket`;
  let socket: WebSocket | null = null;
  let closedByUs = false;
  let reconnected = false;
  let pinger: ReturnType<typeof setInterval> | undefined;
  const syncTimers: ReturnType<typeof setTimeout>[] = [];
  /** Best clock sample so far: the one with the shortest round trip. */
  let sync = { offset: 0, roundTrip: Infinity };

  const raw = (message: ClientMessage) => {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  };

  /** A few clock samples; the one with the shortest round trip wins. */
  const syncClock = (samples: number) => {
    sync = { offset: sync.offset, roundTrip: Infinity };
    for (let i = 0; i < samples; i++) {
      syncTimers.push(setTimeout(() => raw({ type: "time", sent: Date.now() }), i * SYNC_SPACING));
    }
  };

  const stopTimers = () => {
    clearInterval(pinger);
    syncTimers.splice(0).forEach(clearTimeout);
  };

  const connect = () => {
    let welcomed = false;
    let refused = false;
    const ws = new WebSocket(url);
    socket = ws;

    ws.addEventListener("open", () => {
      raw({ type: "hello", protocol: PROTOCOL, ...hello });
      pinger = setInterval(() => ws.readyState === WebSocket.OPEN && ws.send(PING), PING_EVERY);
    });

    ws.addEventListener("message", (event) => {
      if (closedByUs || typeof event.data !== "string" || event.data === PONG) return;
      let message: ServerMessage;
      try {
        message = JSON.parse(event.data) as ServerMessage;
      } catch {
        return;
      }
      switch (message.type) {
        case "welcome":
          welcomed = true;
          events.welcome(message.you, message.lobby);
          syncClock(SYNC_SAMPLES);
          break;
        case "lobby":
          events.lobby(message.lobby);
          break;
        case "start":
          // Clocks drift: check again before GO.
          syncClock(START_SYNC_SAMPLES);
          events.start(message);
          break;
        case "state":
          events.state(message);
          break;
        case "results":
          events.results(message.rows);
          break;
        case "refused":
          refused = true;
          events.refused(message.reason);
          break;
        case "time": {
          const now = Date.now();
          const roundTrip = now - message.sent;
          if (roundTrip >= 0 && roundTrip < sync.roundTrip) {
            sync = { offset: message.server - (message.sent + now) / 2, roundTrip };
          }
          break;
        }
      }
    });

    ws.addEventListener("close", () => {
      stopTimers();
      if (closedByUs || refused || socket !== ws) return;
      // Dropped after we were in: try once more (as a new player).
      if (welcomed && !reconnected) {
        reconnected = true;
        connect();
        return;
      }
      // A failed upgrade (server down, or over its free daily limit) looks
      // the same as no network from here.
      events.closed("unreachable");
    });
  };

  connect();

  return {
    send: raw,
    close() {
      closedByUs = true;
      stopTimers();
      socket?.close(1000, "left");
    },
    clockOffset: () => sync.offset,
  };
}
