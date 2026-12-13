/** Police des tracés sur canvas (graphiques), la même que l'interface. */
export const CANVAS_FONT = "'Archivo Variable', ui-sans-serif, system-ui, sans-serif";

/** Attend la police avant le premier tracé : un canvas ne se redessine pas à son arrivée. */
export const fontReady = () =>
  Promise.race([
    document.fonts.load("12px 'Archivo Variable'").catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, 1000)),
  ]);
