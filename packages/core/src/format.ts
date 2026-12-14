/** Au moins quatre chiffres significatifs, même pour un jeton à 0,0001. */
export const priceDigits = (price: number) => {
  if (price >= 1000) return 1;
  if (price >= 1) return 3;
  if (price >= 0.01 || price <= 0) return 5;
  return Math.min(12, 3 - Math.floor(Math.log10(price)));
};

/** Prix au format français, identique dans le graphique et les alertes. */
export function formatPrice(value: number): string {
  const digits = priceDigits(value);
  return new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}
