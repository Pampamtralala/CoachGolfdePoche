/* Génération locale des PNG à partir de la même icône SVG que l'en-tête.
   Nécessite sharp uniquement pour renouveler les icônes. */
const sharp = require('sharp');
const fs = require('node:fs');
const svg = fs.readFileSync(__dirname + '/icone.svg', 'utf8');
const arrondi = svg.replace('id="fond"', 'id="fond" rx="112"');
const formats = [
  ['icon-192.png', 192, arrondi],
  ['icon-512.png', 512, arrondi],
  ['icon-maskable-512.png', 512, svg],
  ['apple-touch-icon.png', 180, svg]
];
Promise.all(formats.map(([nom, taille, source]) =>
  sharp(Buffer.from(source), { density: 288 }).resize(taille, taille).png().toFile(__dirname + '/' + nom)
)).catch(err => { console.error(err); process.exitCode = 1; });
