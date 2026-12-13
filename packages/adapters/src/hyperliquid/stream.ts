import type { Candle, Interval } from '@sentinel/core';
import { toCandle, HL_WS_URL } from './rest.ts';
import { hlWsMessageSchema, type HlAssetCtx } from './schemas.ts';

export type StreamState = 'connecting' | 'live' | 'reconnecting' | 'closed';

export interface HlStreamHandlers {
  onCandle?: (candle: Candle) => void;
  onContext?: (ctx: HlAssetCtx) => void;
  onState?: (state: StreamState, detail?: string) => void;
  /** Appelé après chaque reconnexion : l'appelant comble les trous par REST. */
  onReconnected?: () => void;
}

export interface HlStreamOptions {
  coin: string;
  interval: Interval;
  url?: string;
  /** Fabrique de WebSocket (injectée dans les tests). */
  createSocket?: (url: string) => WebSocket;
  /** Délais de reconnexion progressive (ms), plafonnés au dernier. */
  backoffMs?: readonly number[];
  /** Ping applicatif pour garder la connexion ouverte. */
  pingMs?: number;
}

const DEFAULT_BACKOFF = [1_000, 2_000, 5_000, 10_000, 30_000];

/**
 * Flux temps réel Hyperliquid pour un instrument et un intervalle.
 * - reconnexion progressive ;
 * - un seul abonnement actif : `close()` désabonne et ignore tout message tardif ;
 * - les messages d'un autre actif ou intervalle sont rejetés.
 */
export class HyperliquidStream {
  private socket: WebSocket | null = null;
  private attempt = 0;
  private closed = false;
  private hadConnection = false;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private pingTimer: ReturnType<typeof setInterval> | undefined;

  constructor(
    private readonly opts: HlStreamOptions,
    private readonly handlers: HlStreamHandlers,
  ) {}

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
      if (s.readyState === s.OPEN) {
        for (const sub of this.subscriptions()) {
          s.send(JSON.stringify({ method: 'unsubscribe', subscription: sub }));
        }
      }
      s.close();
    }
    this.handlers.onState?.('closed');
  }

  private subscriptions() {
    const { coin, interval } = this.opts;
    return [
      { type: 'candle', coin, interval },
      { type: 'activeAssetCtx', coin },
    ];
  }

  private connect(): void {
    if (this.closed) return;
    this.handlers.onState?.(this.hadConnection ? 'reconnecting' : 'connecting');
    const url = this.opts.url ?? HL_WS_URL;
    const socket = this.opts.createSocket ? this.opts.createSocket(url) : new WebSocket(url);
    this.socket = socket;

    socket.onopen = () => {
      if (socket !== this.socket) return;
      for (const sub of this.subscriptions()) {
        socket.send(JSON.stringify({ method: 'subscribe', subscription: sub }));
      }
      const wasReconnect = this.hadConnection;
      this.hadConnection = true;
      this.attempt = 0;
      this.handlers.onState?.('live');
      if (wasReconnect) this.handlers.onReconnected?.();
      clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => {
        if (socket.readyState === socket.OPEN) socket.send(JSON.stringify({ method: 'ping' }));
      }, this.opts.pingMs ?? 30_000);
    };

    socket.onmessage = (event: MessageEvent) => {
      if (socket !== this.socket || this.closed) return;
      this.handleMessage(event.data);
    };

    socket.onclose = () => {
      if (socket !== this.socket || this.closed) return;
      clearInterval(this.pingTimer);
      this.scheduleReconnect('connexion fermée');
    };

    socket.onerror = () => {
      // onclose suit toujours onerror : la reconnexion y est gérée.
    };
  }

  private scheduleReconnect(detail: string): void {
    const backoff = this.opts.backoffMs ?? DEFAULT_BACKOFF;
    const delay = backoff[Math.min(this.attempt, backoff.length - 1)] ?? 30_000;
    this.attempt++;
    this.handlers.onState?.('reconnecting', detail);
    this.retryTimer = setTimeout(() => this.connect(), delay);
  }

  /** Public pour les tests : traite un message brut. */
  handleMessage(data: unknown): void {
    let json: unknown;
    try {
      json = typeof data === 'string' ? JSON.parse(data) : data;
    } catch {
      return;
    }
    const parsed = hlWsMessageSchema.safeParse(json);
    if (!parsed.success) return;
    const msg = parsed.data;
    if (msg.channel === 'candle') {
      if (msg.data.s !== this.opts.coin || msg.data.i !== this.opts.interval) return;
      this.handlers.onCandle?.(toCandle(msg.data));
    } else if (msg.channel === 'activeAssetCtx') {
      if (msg.data.coin !== this.opts.coin) return;
      this.handlers.onContext?.(msg.data.ctx);
    }
  }
}
