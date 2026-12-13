import type { IChartApi, Logical } from 'lightweight-charts';

/**
 * Abscisse de la bougie 0 et largeur d'une bougie. `logicalToCoordinate` n'accepte que des
 * entiers : les positions fractionnaires (ancre 5 min vue en 1 h) se calculent à partir d'ici.
 */
export function barGeometry(chart: IChartApi): { origin: number; spacing: number } | null {
  const scale = chart.timeScale();
  const origin = scale.logicalToCoordinate(0 as Logical);
  const next = scale.logicalToCoordinate(1 as Logical);
  if (origin == null || next == null || next <= origin) return null;
  return { origin, spacing: next - origin };
}
