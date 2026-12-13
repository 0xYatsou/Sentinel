import type { KillzoneId, VenueId } from '@sentinel/core';

/** Couleur « r, g, b » d'une place, la même sur le cadran, les Killzones et les hauts et bas. */
export const CITY_RGB: Record<KillzoneId | VenueId, string> = {
  sydney: '192, 132, 252',
  tokyo: '244, 114, 182',
  asia: '244, 114, 182',
  london: '96, 165, 250',
  newYork: '80, 210, 193',
  londonClose: '245, 165, 36',
};

export const cityColor = (id: KillzoneId | VenueId) => `rgb(${CITY_RGB[id]})`;
