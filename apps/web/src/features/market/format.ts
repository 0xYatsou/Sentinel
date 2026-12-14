/** Formats français, chiffres tabulaires. */

/** Au moins quatre chiffres significatifs, même pour un jeton à 0,0001. */
const priceDigits = (price: number) => {
  if (price >= 1000) return 1;
  if (price >= 1) return 3;
  if (price >= 0.01 || price <= 0) return 5;
  return Math.min(12, 3 - Math.floor(Math.log10(price)));
};

export function formatPrice(value: number): string {
  const digits = priceDigits(value);
  return new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

/** Écart de prix signé, avec la précision du prix de référence. */
export function formatPriceDelta(delta: number, reference: number): string {
  const digits = priceDigits(reference);
  return new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    signDisplay: 'exceptZero',
  }).format(delta);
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

/** Nombre signé, à décimales fixes. */
export function formatSigned(value: number, digits: number): string {
  return new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    signDisplay: 'exceptZero',
  }).format(value);
}

const dayFmt = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'UTC',
  weekday: 'short',
  day: '2-digit',
  month: 'short',
});
const monthFmt = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'UTC',
  month: 'long',
  year: 'numeric',
});
/** Date « AAAA-MM-JJ » d'une série : jour calendaire, sans conversion de fuseau. */
export const formatDay = (date: string) => dayFmt.format(Date.parse(date));
export const formatMonth = (date: string) => monthFmt.format(Date.parse(date));

export function formatPct(ratio: number): string {
  return formatRate(ratio, 2);
}

/** Durée arrondie à la minute, deux unités au plus : « 45 min », « 3 h 15 min », « 2 j 4 h ». */
export function formatDuration(ms: number): string {
  const total = Math.round(Math.max(0, ms) / 60_000);
  const d = Math.floor(total / 1440);
  const h = Math.floor((total % 1440) / 60);
  const m = total % 60;
  const parts =
    d > 0
      ? [
          [d, 'j'],
          [h, 'h'],
        ]
      : [
          [h, 'h'],
          [m, 'min'],
        ];
  return (
    parts
      .filter(([n]) => n !== 0)
      .map(([n, unit]) => `${n} ${unit}`)
      .join(' ') || '0 min'
  );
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

const hourFmt = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
const shortDayFmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });

export const formatHour = (t: number) => hourFmt.format(t);
export const formatShortDay = (t: number) => shortDayFmt.format(t);
export const formatTime = (t: number) => timeFmt.format(t);
export const formatDateTime = (t: number) => dateTimeFmt.format(t);
