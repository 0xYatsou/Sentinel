/** Identité fixée par le cahier des charges. Ne pas traduire la signature. */
export const APP_NAME = 'SENTINEL';
export const APP_TAGLINE = 'Market Intelligence Terminal';
export const APP_FULL_NAME = `${APP_NAME} | ${APP_TAGLINE}`;
export const BRIEFING_TITLE = `${APP_NAME} — Ouverture de New York`;

/** Préfixe obligatoire des notifications système et Telegram. */
export function notificationTitle(asset: string, event: string): string {
  return `${APP_NAME} · ${asset} · ${event}`;
}
