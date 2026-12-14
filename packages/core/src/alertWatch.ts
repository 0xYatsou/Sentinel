import {
  alertMarketLabel,
  mutedBy,
  type AlertConditionType,
  type AlertDraft,
  type AlertInterval,
  type AlertRecord,
  type AlertRule,
  type AlertSettings,
  type Feed,
} from './alerts.ts';
import { formatPrice } from './format.ts';
import { EXCHANGE_NAMES, INTERVAL_MS, type Candle, type ExchangeId } from './market.ts';

/** Partage de la surveillance entre le navigateur et le serveur. */

/**
 * Plateformes relevées par le serveur. Les autres refusent certaines adresses : elles ne seront
 * ajoutées qu'après un essai réussi depuis l'hébergement, jamais par contournement.
 */
const SERVER_EXCHANGES: readonly ExchangeId[] = ['hyperliquid'];
const BROWSER_ONLY: Partial<Record<AlertConditionType, string>> = {
  ratio: 'ratio long/short',
  news: 'actualités',
  briefing: 'briefing',
};

/** Pourquoi le serveur ne peut pas surveiller cette règle, ou `null` s'il le peut. */
export function serverWatchProblem(rule: AlertRule): string | null {
  for (const c of rule.conditions) {
    const what = BROWSER_ONLY[c.type];
    if (what) return what;
  }
  const { market } = rule;
  return market && !SERVER_EXCHANGES.includes(market.exchange)
    ? EXCHANGE_NAMES[market.exchange]
    : null;
}

/** Le temps que la plateforme publie la bougie qui vient de se clôturer. */
const CLOSE_DELAY_MS = 3_000;
const RETRY_MS = 45_000;

/** Prochain relevé utile : après la prochaine clôture, ou bientôt si la dernière manque encore. */
export function nextCandleLoad(
  bars: readonly Candle[],
  interval: AlertInterval,
  at: number,
): number {
  const ms = INTERVAL_MS[interval];
  const opened = Math.floor(at / ms) * ms;
  return bars.some((c) => c.openTime === opened - ms)
    ? opened + ms + CLOSE_DELAY_MS
    : at + RETRY_MS;
}

/** Réglages communs à tous les appareils ; le son et l'autorisation de notifier restent propres à chacun. */
export type SharedAlertSettings = Pick<AlertSettings, 'channels' | 'pausedUntil' | 'quiet'> & {
  /** Fuseau des heures affichées et de la plage silencieuse. */
  timeZone: string;
};

/** Alerte complète : marché, dernier échange à cet instant et silence éventuel. */
export function completeAlert(
  rule: AlertRule,
  draft: AlertDraft,
  price: Feed<number> | null,
  settings: Pick<SharedAlertSettings, 'pausedUntil' | 'quiet' | 'timeZone'>,
  at: number,
): AlertRecord {
  const { market } = rule;
  const time = (t: number) =>
    new Intl.DateTimeFormat('fr-FR', { timeZone: settings.timeZone, timeStyle: 'medium' }).format(
      t,
    );
  const last =
    market && price
      ? [
          {
            text:
              'missing' in price
                ? 'Dernier échange : indisponible'
                : `Dernier échange : ${formatPrice(price.value)} ${market.quote} à ${time(price.at)}`,
          },
        ]
      : [];
  return {
    ...draft,
    lines: [...draft.lines, ...last],
    ruleId: rule.id,
    rule: rule.name,
    priority: rule.priority,
    at,
    market: market ? alertMarketLabel(market) : null,
    muted: mutedBy(settings, rule.priority, at, settings.timeZone),
    read: false,
    sound: null,
    system: null,
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Règles modifiées ici et sur un autre appareil depuis `base`, dernière version commune. Ce qui a
 * changé ici est gardé, suppression comprise ; le reste vient du serveur.
 */
export function mergeRules(
  base: readonly AlertRule[],
  local: readonly AlertRule[],
  remote: readonly AlertRule[],
): AlertRule[] {
  const before = new Map(base.map((r) => [r.id, r]));
  const here = new Map(local.map((r) => [r.id, r]));
  const there = new Map(remote.map((r) => [r.id, r]));
  const touched = (id: string) => !same(before.get(id), here.get(id));
  const added = local.filter((r) => !there.has(r.id) && touched(r.id));
  const kept = remote.flatMap((r) => (touched(r.id) ? (here.get(r.id) ?? []) : r));
  return [...added, ...kept];
}
