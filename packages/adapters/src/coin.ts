const PLAIN = /^[A-Z0-9]{1,20}$/;

/**
 * Actif coté contre USDT, lisible dans une URL. Les rares symboles en caractères chinois sont
 * écartés. L'existence de l'actif est vérifiée dans la liste de la plateforme.
 */
export const isPlainCoin = (coin: string): boolean => PLAIN.test(coin);
