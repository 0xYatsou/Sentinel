/** Formats français, chiffres tabulaires. */

export function formatPrice(value: number): string {
  const digits = value >= 1000 ? 1 : value >= 1 ? 3 : 5;
  return new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

export function formatCompact(value: number): string {
  return new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 2 }).format(
    value,
  );
}

export function formatAmount(value: number, maxDigits = 2): string {
  return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: maxDigits }).format(value);
}

/** Taux exprimé en pourcentage signé (ex. 0.0000125 → +0,0013 %). */
export function formatRate(rate: number, digits = 4): string {
  const pct = rate * 100;
  // Petits taux : précision accrue pour ne jamais afficher « 0,0000 % » pour une valeur non nulle.
  if (pct !== 0 && Math.abs(pct) < 10 ** -digits * 5) digits += 2;
  const s = new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    signDisplay: 'exceptZero',
  }).format(pct);
  return `${s} %`;
}

export function formatPct(ratio: number): string {
  return formatRate(ratio, 2);
}

/** Durée « 1 j 02:03:04 » ou « 02:03:04 ». */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const hms = [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
  return d > 0 ? `${d} j ${hms}` : hms;
}

const timeFmt = new Intl.DateTimeFormat('fr-FR', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});
const dateTimeFmt = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'short',
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

export const formatTime = (t: number) => timeFmt.format(t);
export const formatDateTime = (t: number) => dateTimeFmt.format(t);
