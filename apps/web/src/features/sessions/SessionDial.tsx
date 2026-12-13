import { useMemo, type CSSProperties, type ReactNode } from 'react';
import { VENUES, venueTimeline, type Span, type VenueId } from '@sentinel/core';
import { cityColor } from '../../ui/cityColors.ts';

const DAY = 86_400_000;
const SIZE = 260;
const CENTER = SIZE / 2;
/** De l'extérieur vers l'intérieur, dans l'ordre de la liste sous le cadran. */
const RINGS: readonly { id: VenueId; radius: number }[] = [
  { id: 'newYork', radius: 103 },
  { id: 'london', radius: 90 },
  { id: 'tokyo', radius: 77 },
  { id: 'sydney', radius: 64 },
];
const clock = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });

const point = (radius: number, degrees: number) => {
  const a = ((degrees - 90) * Math.PI) / 180;
  return [CENTER + radius * Math.cos(a), CENTER + radius * Math.sin(a)] as const;
};

function arc(radius: number, from: number, to: number): string {
  const [x1, y1] = point(radius, from);
  const [x2, y2] = point(radius, to);
  return `M${x1} ${y1}A${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${x2} ${y2}`;
}

const describe = (spans: readonly Span[]) =>
  spans.map((s) => `${clock.format(s.start)} à ${clock.format(s.end)}`).join(', ') || 'aucune';

/**
 * Les prochaines 24 heures sur un cadran à l'heure locale, minuit en haut. L'aiguille marque
 * maintenant ; chaque anneau montre ce qui reste des séances d'une place. Trait plein : Bourse ;
 * trait pâle : plage conventionnelle.
 */
export function SessionDial({ now, children }: { now: number; children: ReactNode }) {
  // À la minute : inutile de refaire les conversions de fuseau chaque seconde.
  const minute = Math.floor(now / 60_000) * 60_000;
  const { hand, rings } = useMemo(() => {
    const local = new Date(minute);
    const hand = ((local.getHours() * 60 + local.getMinutes()) / 1440) * 360;
    const window: Span = { start: minute, end: minute + DAY };
    const angle = (t: number) => hand + ((t - minute) / DAY) * 360;
    const toArc = (radius: number) => (s: Span) => ({
      key: s.start,
      d: arc(radius, angle(s.start), Math.min(angle(s.end), hand + 359.9)),
    });
    const rings = RINGS.map(({ id, radius }) => {
      const { exchange, convention } = venueTimeline(VENUES[id], window);
      return {
        id,
        radius,
        label: `${VENUES[id].city}. Bourse : ${describe(exchange)}. Plage conventionnelle : ${describe(convention)}.`,
        exchange: exchange.map(toArc(radius)),
        convention: convention.map(toArc(radius)),
      };
    });
    return { hand, rings };
  }, [minute]);

  const [hx1, hy1] = point(55, hand);
  const [hx2, hy2] = point(112, hand);

  return (
    <div className="relative mx-auto aspect-square w-full max-w-[280px]">
      <div
        aria-hidden="true"
        className="dial-sweep absolute inset-[7%] rounded-full"
        style={{ '--hand': `${hand}deg` } as CSSProperties}
      />
      <svg
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        role="img"
        aria-label={`Séances des prochaines 24 heures, à votre heure. ${rings.map((r) => r.label).join(' ')} Crypto : marché continu.`}
        className="absolute inset-0 size-full"
      >
        {Array.from({ length: 24 }, (_, h) => {
          const major = h % 6 === 0;
          const [x1, y1] = point(112, h * 15);
          const [x2, y2] = point(major ? 117 : 115, h * 15);
          return (
            <line
              key={h}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              className={major ? 'stroke-muted' : 'stroke-line'}
              strokeWidth="1.25"
            />
          );
        })}
        {[0, 6, 12, 18].map((h) => {
          const [x, y] = point(h % 12 === 0 ? 124 : 125, h * 15);
          return (
            <text
              key={h}
              x={x}
              y={y}
              textAnchor="middle"
              dominantBaseline="central"
              className="tabular fill-muted text-[9px]"
            >
              {h}
            </text>
          );
        })}
        {rings.map((r) => (
          <g key={r.id} fill="none" style={{ stroke: cityColor(r.id) }}>
            <circle cx={CENTER} cy={CENTER} r={r.radius} className="stroke-line" strokeWidth="1" />
            {r.convention.map((a) => (
              <path key={a.key} d={a.d} strokeWidth="7" strokeOpacity="0.28" />
            ))}
            {r.exchange.map((a) => (
              <path key={a.key} d={a.d} strokeWidth="7" />
            ))}
          </g>
        ))}
        <line
          x1={hx1}
          y1={hy1}
          x2={hx2}
          y2={hy2}
          className="stroke-text"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <circle cx={hx2} cy={hy2} r="3" className="fill-text" />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}
