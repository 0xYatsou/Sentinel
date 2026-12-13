// Vérifie la version de Node.js avant de démarrer : Wrangler exige Node 22.19+ (ou 24+).
const [major, minor] = process.versions.node.split('.').map(Number);
const ok = (major === 22 && minor >= 19) || major >= 24;
if (!ok) {
  console.error(
    `\nSENTINEL : Node.js ${process.versions.node} n'est pas compatible.\n` +
      'Installez Node.js 24 LTS (recommandé) depuis https://nodejs.org/ ou avec :\n' +
      '  winget install OpenJS.NodeJS.LTS\n' +
      'puis rouvrez PowerShell et relancez : npm install ; npm run dev\n',
  );
  process.exit(1);
}
