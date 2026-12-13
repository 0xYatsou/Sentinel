import type { Candle, Interval } from '@sentinel/core';
import { ReconnectingSocket, parseJson, type StreamState } from '../ws.ts';
import { toCandle, HL_WS_URL } from './rest.ts';
import { hlWsMessageSchema, type HlAssetCtx } from './schemas.ts';

export type { StreamState };

export interface HlStreamHandlers {
  onCandle?: ((candle: Candle) => void) | undefined;
  onContext?: ((ctx: HlAssetCtx) => void) | undefined;
  onState?: ((state: StreamState, detail?: string) => void) | undefined;
  /** Appelé après chaque reconnexion : l'appelant comble les trous par REST. */
  onReconnected?: (() => void) | undefined;
}

export interface HlStreamOptions {
  coin: string;
  interval: Interval;
  url?: string;
  createSocket?: (url: string) => WebSocket;
  backoffMs?: readonly number[];
  pingMs?: number;
  /** Contexte d'actif (mark, funding) : perpétuels uniquement. */
  context?: boolean;
}

/**
 * Flux temps réel Hyperliquid pour un instrument et un intervalle.
 * Les messages d'un autre actif ou intervalle sont rejetés ; `close()` désabonne.
 */
export class HyperliquidStream {
  private readonly socket: ReconnectingSocket;

  constructor(
    private readonly opts: HlStreamOptions,
    private readonly handlers: HlStreamHandlers,
  ) {
    const subs: Record<string, string>[] = [
      { type: 'candle', coin: opts.coin, interval: opts.interval },
    ];
    if (opts.context !== false) subs.push({ type: 'activeAssetCtx', coin: opts.coin });
    this.socket = new ReconnectingSocket({
      url: opts.url ?? HL_WS_URL,
      createSocket: opts.createSocket,
      backoffMs: opts.backoffMs,
      ping: { payload: JSON.stringify({ method: 'ping' }), everyMs: opts.pingMs ?? 30_000 },
      onOpen: (s) =>
        subs.forEach((sub) => s.send(JSON.stringify({ method: 'subscribe', subscription: sub }))),
      onClosing: (s) =>
        subs.forEach((sub) => s.send(JSON.stringify({ method: 'unsubscribe', subscription: sub }))),
      onMessage: (d) => this.handleMessage(d),
      onState: (st, detail) => handlers.onState?.(st, detail),
      onReconnected: () => handlers.onReconnected?.(),
    });
  }

  start(): void {
    this.socket.start();
  }

  close(): void {
    this.socket.close();
  }

  /** Public pour les tests : traite un message brut. */
  handleMessage(data: unknown): void {
    const parsed = hlWsMessageSchema.safeParse(parseJson(data));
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
