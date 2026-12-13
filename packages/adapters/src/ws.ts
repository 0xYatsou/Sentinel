export type StreamState = 'connecting' | 'live' | 'reconnecting' | 'closed';

export interface ReconnectingSocketOptions {
  url: string;
  /** Fabrique de WebSocket (injectée dans les tests). */
  createSocket?: ((url: string) => WebSocket) | undefined;
  /** Délais de reconnexion progressive (ms), plafonnés au dernier. */
  backoffMs?: readonly number[] | undefined;
  /** Ping applicatif : charge utile et période (ms). Aucun ping si absent. */
  ping?: { payload: string; everyMs: number } | undefined;
  onOpen: (socket: WebSocket) => void;
  onMessage: (data: unknown) => void;
  /** Appelé avant fermeture volontaire, socket encore ouvert (désabonnements). */
  onClosing?: ((socket: WebSocket) => void) | undefined;
  onState?: ((state: StreamState, detail?: string) => void) | undefined;
  /** Après chaque reconnexion : l'appelant comble les trous par REST. */
  onReconnected?: (() => void) | undefined;
}

const DEFAULT_BACKOFF = [1_000, 2_000, 5_000, 10_000, 30_000];

/**
 * WebSocket avec reconnexion progressive. Après `close()`, plus aucun message
 * de l'ancienne connexion n'est transmis (réponses tardives refusées).
 */
export class ReconnectingSocket {
  private socket: WebSocket | null = null;
  private attempt = 0;
  private closed = false;
  private hadConnection = false;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private pingTimer: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly opts: ReconnectingSocketOptions) {}

  start(): void {
    this.closed = false;
    this.connect();
  }

  close(): void {
    this.closed = true;
    clearTimeout(this.retryTimer);
    clearInterval(this.pingTimer);
    const s = this.socket;
    this.socket = null;
    if (s) {
      s.onopen = s.onmessage = s.onclose = s.onerror = null;
      if (s.readyState === s.OPEN) this.opts.onClosing?.(s);
      s.close();
    }
    this.opts.onState?.('closed');
  }

  private connect(): void {
    if (this.closed) return;
    this.opts.onState?.(this.hadConnection ? 'reconnecting' : 'connecting');
    const socket = this.opts.createSocket
      ? this.opts.createSocket(this.opts.url)
      : new WebSocket(this.opts.url);
    this.socket = socket;

    socket.onopen = () => {
      if (socket !== this.socket) return;
      this.opts.onOpen(socket);
      const wasReconnect = this.hadConnection;
      this.hadConnection = true;
      this.attempt = 0;
      this.opts.onState?.('live');
      if (wasReconnect) this.opts.onReconnected?.();
      clearInterval(this.pingTimer);
      const ping = this.opts.ping;
      if (ping) {
        this.pingTimer = setInterval(() => {
          if (socket.readyState === socket.OPEN) socket.send(ping.payload);
        }, ping.everyMs);
      }
    };

    socket.onmessage = (event: MessageEvent) => {
      if (socket !== this.socket || this.closed) return;
      this.opts.onMessage(event.data);
    };

    socket.onclose = () => {
      if (socket !== this.socket || this.closed) return;
      clearInterval(this.pingTimer);
      this.scheduleReconnect('connexion fermée');
    };

    // onclose suit toujours onerror : la reconnexion y est gérée.
    socket.onerror = () => undefined;
  }

  private scheduleReconnect(detail: string): void {
    const backoff = this.opts.backoffMs ?? DEFAULT_BACKOFF;
    const delay = backoff[Math.min(this.attempt, backoff.length - 1)] ?? 30_000;
    this.attempt++;
    this.opts.onState?.('reconnecting', detail);
    this.retryTimer = setTimeout(() => this.connect(), delay);
  }
}

export function parseJson(data: unknown): unknown {
  if (typeof data !== 'string') return data;
  try {
    return JSON.parse(data);
  } catch {
    return undefined;
  }
}
