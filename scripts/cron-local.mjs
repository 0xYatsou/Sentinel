// En ligne, Cloudflare déclenche la surveillance chaque minute. `wrangler dev` ne le fait pas :
// ce script prend sa place tant que `npm run dev` tourne.
const URL_LOCAL = 'http://127.0.0.1:8787/cdn-cgi/local/scheduled';
const MINUTE = 60_000;
let working = null;

async function tick() {
  let ok = false;
  try {
    const res = await fetch(URL_LOCAL, { signal: AbortSignal.timeout(50_000) });
    ok = res.ok;
    await res.body?.cancel();
  } catch {
    // Service pas encore prêt ou arrêté : nouvel essai à la prochaine minute.
  }
  if (ok !== working)
    console.log(ok ? 'Surveillance locale active, une fois par minute.' : 'Service injoignable.');
  working = ok;
  // Quelques secondes après la minute, le temps que les bougies soient publiées.
  const wait = ok ? MINUTE - (Date.now() % MINUTE) + 5_000 : 5_000;
  setTimeout(tick, wait);
}
setTimeout(tick, 4_000);
