import { dateKey, zonedToInstant } from './tz.ts';

/** Calendrier macroéconomique américain : publications officielles, aucune prévision. */
export const MACRO_KINDS = [
  'cpi',
  'ppi',
  'jobs',
  'pce',
  'gdp',
  'fomc',
  'pressConference',
  'minutes',
  'speech',
  'testimony',
] as const;
export type MacroKind = (typeof MACRO_KINDS)[number];

export const MACRO_SOURCES = ['BLS', 'BEA', 'Fed'] as const;
export type MacroSource = (typeof MACRO_SOURCES)[number];

export interface MacroEvent {
  id: string;
  kind: MacroKind;
  /** ms UTC. */
  time: number;
  /** Précision de la source : période de référence, orateur, intitulé original. */
  detail: string | null;
  /** Classement propre à SENTINEL, et non une donnée de la source. */
  impact: 'high' | 'medium';
  source: MacroSource;
  url: string;
  /** Date annoncée comme provisoire par la source. */
  tentative: boolean;
}

export const MACRO_LABEL: Record<MacroKind, string> = {
  cpi: 'Inflation CPI',
  ppi: 'Prix à la production PPI',
  jobs: 'Emploi américain : NFP et chômage',
  pce: 'Revenus, dépenses et inflation PCE',
  gdp: 'PIB américain',
  fomc: 'Décision du FOMC',
  pressConference: 'Conférence de presse du FOMC',
  minutes: 'Minutes du FOMC',
  speech: 'Discours de la Fed',
  testimony: 'Audition de la Fed au Congrès',
};

const ZONE = 'America/New_York';

/** Instant d'une heure murale de New York, le jour « AAAA-MM-JJ ». */
function at(key: string, hour: number, minute: number): number {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return zonedToInstant(y, m, d, hour, minute, ZONE);
}

/**
 * Calendrier annuel du BLS, à 8 h 30 (New York). Le site du BLS refuse l'accès automatisé :
 * dates relevées sur la page officielle et intégrées, à mettre à jour chaque année.
 */
export const BLS_SCHEDULE = {
  source: 'https://www.bls.gov/schedule/2027/home.htm',
  checkedOn: '2026-12-13',
  validUntil: '2027-12-31',
  /** Jour de publication, de la période de novembre 2026 à celle de novembre 2027. */
  cpi: [
    '2026-12-10',
    '2027-01-13',
    '2027-02-11',
    '2027-03-10',
    '2027-04-13',
    '2027-05-12',
    '2027-06-10',
    '2027-07-14',
    '2027-08-11',
    '2027-09-14',
    '2027-10-14',
    '2027-11-10',
    '2027-12-10',
  ],
  ppi: [
    '2026-12-15',
    '2027-01-14',
    '2027-02-12',
    '2027-03-12',
    '2027-04-14',
    '2027-05-13',
    '2027-06-11',
    '2027-07-15',
    '2027-08-10',
    '2027-09-10',
    '2027-10-15',
    '2027-11-12',
    '2027-12-15',
  ],
  jobs: [
    '2026-12-04',
    '2027-01-08',
    '2027-02-05',
    '2027-03-05',
    '2027-04-02',
    '2027-05-07',
    '2027-06-04',
    '2027-07-02',
    '2027-08-06',
    '2027-09-03',
    '2027-10-08',
    '2027-11-05',
    '2027-12-03',
  ],
} as const;

const BLS_URL = {
  cpi: 'https://www.bls.gov/cpi/',
  ppi: 'https://www.bls.gov/ppi/',
  jobs: 'https://www.bls.gov/ces/',
} as const;

/**
 * Jours de décision du FOMC en 2027 (second jour de réunion), provisoires selon la Fed.
 * Heure habituelle de 14 h. Le calendrier en direct de la Fed, qui ne couvre que les
 * prochaines semaines, remplace ces dates dès qu'il les publie.
 */
export const FOMC_SCHEDULE = {
  source: 'https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm',
  checkedOn: '2026-12-13',
  decisions: [
    '2027-01-27',
    '2027-03-17',
    '2027-04-28',
    '2027-06-09',
    '2027-07-28',
    '2027-09-15',
    '2027-10-27',
    '2027-11-17',
  ],
} as const;

const monthFormat = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'UTC',
  month: 'long',
  year: 'numeric',
});

/** Publications intégrées à l'application, disponibles même sans service local. */
export function scheduledMacroEvents(): MacroEvent[] {
  const bls = (['cpi', 'ppi', 'jobs'] as const).flatMap((kind) =>
    BLS_SCHEDULE[kind].map((key, i): MacroEvent => {
      const time = at(key, 8, 30);
      return {
        id: `BLS:${kind}:${time}`,
        kind,
        time,
        detail: `Données de ${monthFormat.format(Date.UTC(2026, 10 + i, 1))}`,
        impact: kind === 'ppi' ? 'medium' : 'high',
        source: 'BLS',
        url: BLS_URL[kind],
        tentative: false,
      };
    }),
  );
  const fomc = FOMC_SCHEDULE.decisions.map((key): MacroEvent => {
    const time = at(key, 14, 0);
    return {
      id: `Fed:fomc:${time}`,
      kind: 'fomc',
      time,
      detail: null,
      impact: 'high',
      source: 'Fed',
      url: FOMC_SCHEDULE.source,
      tentative: true,
    };
  });
  return [...bls, ...fomc];
}

/** Discours et auditions : plusieurs par jour possibles, jamais fusionnés entre eux. */
const isTalk = (e: MacroEvent) => e.kind === 'speech' || e.kind === 'testimony';

/**
 * Réunit les événements en direct et ceux intégrés, triés par heure. Pour une même
 * publication le même jour (New York), la version en direct l'emporte.
 */
export function mergeMacroEvents(
  live: readonly MacroEvent[],
  scheduled: readonly MacroEvent[],
): MacroEvent[] {
  const key = (e: MacroEvent) => (isTalk(e) ? e.id : `${e.kind}:${dateKey(e.time, ZONE)}`);
  const byKey = new Map<string, MacroEvent>();
  for (const e of [...live, ...scheduled]) if (!byKey.has(key(e))) byKey.set(key(e), e);
  const rank = (e: MacroEvent) => (e.impact === 'high' ? 0 : 1);
  return [...byKey.values()].sort((a, b) => a.time - b.time || rank(a) - rank(b));
}
