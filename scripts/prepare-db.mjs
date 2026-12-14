// Crée ou met à jour la base D1 locale avant le lancement. Aucun compte, aucune donnée en ligne.
import { spawnSync } from 'node:child_process';

const r = spawnSync('npm run migrate --silent -w @sentinel/worker', {
  env: { ...process.env, CI: 'true' },
  encoding: 'utf8',
  shell: true,
});
if (r.status === 0) console.log('Base locale prête.');
else {
  console.error(r.stdout, r.stderr);
  console.error('Base locale indisponible : les alertes resteront contrôlées par le navigateur.');
}
