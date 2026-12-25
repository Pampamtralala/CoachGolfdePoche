/* Tests des calculs de la carte GPS. */
const C = require('./src/engine-carte.js');
const D = require('./carte-essai.js');
let ko = 0, n = 0;
function ok(c, m) { n++; if (!c) { ko++; console.log('ÉCHEC :', m); } }
function proche(a, b, tol, m) { ok(Math.abs(a - b) <= tol, m + ' (obtenu ' + a + ', attendu ' + b + ')'); }

/* --- Projection et géométrie --- */
{
  const p = C.projeter(D.O, D.O[0] + 150 / 111195, D.O[1]);
  proche(p[1], 150, 0.2, '150 m vers le nord'); proche(p[0], 0, 0.01, 'pas de décalage est-ouest');
  const ll = C.deprojeter(D.O, 120, -340), q = C.projeter(D.O, ll[0], ll[1]);
  proche(q[0], 120, 0.001, 'aller-retour x'); proche(q[1], -340, 0.001, 'aller-retour y');
  const carre = [[0, 0], [10, 0], [10, 10], [0, 10]];
  ok(C.centrePoly(carre).join() === '5,5' && C.airePoly(carre) === 100, 'centre et aire d\'un carré');
  ok(C.pointDansPoly([5, 5], carre) && !C.pointDansPoly([15, 5], carre), 'point dans un polygone');
  proche(C.distLigne([5, -3], carre, true), 3, 1e-9, 'distance au bord');
  proche(C.distSegment([5, 5], [0, 0], [10, 0]), 5, 1e-9, 'distance à un segment');
  ok(C.simplifier([[0, 0], [5, 0.1], [10, 0], [10, 10]], 0.4).length === 3, 'simplification : point presque aligné retiré');
  ok(JSON.stringify(C.dePlat(C.aPlat([[1.23, -4.56], [7, 8]]))) === '[[1.2,-4.6],[7,8]]', 'stockage au décimètre');
  ok(C.anneaux([[[0, 0], [1, 0], [1, 1]], [[0, 0], [0, 1], [1, 1]]]).length === 1, 'deux tronçons assemblés en un anneau');
}

/* --- Lecture OpenStreetMap et construction de la carte --- */
const brut = D.golfTest(), r = C.construireCarte(brut, 'osm', '2026-11-16T08:00:00.000Z'), carte = r.carte;
/* Les points du golf d'essai, ramenés dans le repère de la carte (son origine est le milieu des greens). */
const P = q => { const ll = C.deprojeter(D.O, q[0], q[1]); return C.projeter(carte.o, ll[0], ll[1]); };
const T = D.trous().map(t => Object.assign({}, t, { dep: P(t.dep), green: P(t.green) }));
{
  ok(r.bilan.greens === 19 && r.bilan.numerotes === 18 && r.bilan.libres === 1, 'greens : ' + JSON.stringify(r.bilan));
  ok(r.bilan.nom === 'Golf de la Jonchère' && r.bilan.pars.join('') === D.PARS.join(''), 'nom et pars lus sur les tracés');
  ok(carte.trous.length === 18 && carte.trous.every(t => t && t.g.length >= 12), 'dix-huit trous avec leur green');
  ok(carte.trous[11].g.length >= 12, 'green en multipolygone assemblé (trou 12)');
  const l7 = C.dePlat(carte.trous[6].l);
  proche(C.dist2(l7[0], T[6].dep), 0, 0.2, 'tracé à l\'envers remis du départ vers le green (trou 7)');
  ok(carte.trous[0].b.length === 1 && carte.trous[0].d.length === 1 && carte.trous[0].f.length === 0, 'par 3 : son bunker et son départ, pas de fairway');
  ok(carte.trous[1].f.length >= 1, 'par 4 : son fairway');
  ok(carte.trous[4].e.length === 1 && carte.trous[0].e.length === 0, 'l\'eau du trou 5 n\'apparaît que près de lui');
  proche(C.longueurTrouCarte(carte, 0), 150, 1, 'longueur du trou 1');
  ok(C.longueurTrouCarte(carte, 1) > 330 && C.longueurTrouCarte(carte, 1) < 345, 'longueur d\'un par 4 en léger coude : ' + C.longueurTrouCarte(carte, 1));
  ok(JSON.stringify(carte).length < 60000, 'carte compacte : ' + JSON.stringify(carte).length + ' caractères');
  ok(C.construireCarte({ elements: [] }) === null && C.construireCarte(null) === null, 'sans green : pas de carte');
  /* Le même golf en GeoJSON */
  const gj = { type: 'FeatureCollection', features: brut.elements.filter(e => e.type === 'way').map(e => ({ type: 'Feature', properties: e.tags,
    geometry: e.tags.golf === 'hole' ? { type: 'LineString', coordinates: e.geometry.map(g => [g.lon, g.lat]) } : { type: 'Polygon', coordinates: [e.geometry.map(g => [g.lon, g.lat])] } })) };
  const r2 = C.construireCarte(gj, 'fichier');
  ok(r2 && r2.bilan.numerotes === 18 && r2.bilan.estimes === 1 && r2.carte.trous[11].est === 1 && r2.carte.src === 'fichier', 'lecture d\'un GeoJSON : ' + (r2 && r2.bilan.numerotes) + ' greens, dont ' + (r2 && r2.bilan.estimes) + ' estimé (le 12 était une relation)');
  /* Ancien format : nœuds séparés */
  const noeuds = { elements: [{ type: 'node', id: 1, lat: 46.19, lon: 2.24 }, { type: 'node', id: 2, lat: 46.1902, lon: 2.24 }, { type: 'node', id: 3, lat: 46.1902, lon: 2.2403 }, { type: 'node', id: 4, lat: 46.19, lon: 2.2403 },
    { type: 'way', id: 9, nodes: [1, 2, 3, 4, 1], tags: { golf: 'green' } }] };
  ok(C.construireCarte(noeuds).bilan.greens === 1, 'voies décrites par leurs nœuds');
  /* Sans tracés : tous les greens sont à numéroter */
  const s = C.construireCarte(D.golfTest({ sansTraces: true }));
  ok(s.bilan.numerotes === 0 && s.bilan.libres === 19, 'sans tracé de trou, les greens restent à numéroter');
  ok(s.carte.libres[0].b.length === 1 && s.carte.libres[0].d.length === 0, 'un green sans numéro garde son bunker');
  ok(C.numeroterGreen(s.carte, 0, 3) && s.carte.trous[2] && s.carte.trous[2].b.length === 1 && s.carte.libres.length === 18 && !C.numeroterGreen(s.carte, 99, 1), 'numéroter un green à la main');
  const g3 = JSON.stringify(s.carte.trous[2].g);
  ok(C.numeroterGreen(s.carte, 0, 3) && JSON.stringify(s.carte.trous[2].g) !== g3 && s.carte.libres.length === 18, 'renuméroter : l\'ancien green redevient libre');
}

/* --- Distances entrée, milieu, fond --- */
{
  const t1 = T[0], pos = t1.dep;
  const d = C.distancesTrou(carte, 0, pos);
  proche(d.milieu, 150, 1, 'milieu depuis le départ du 1'); proche(d.entree, 136, 1, 'entrée'); proche(d.fond, 164, 1, 'fond');
  ok(d.entree < d.milieu && d.milieu < d.fond && !d.sur, 'entrée < milieu < fond');
  const cote = C.distancesTrou(carte, 0, [t1.green[0] - 80, t1.green[1]]);
  proche(cote.milieu, 80, 1, 'depuis le côté : milieu'); proche(cote.entree, 69, 1, 'depuis le côté : le green est moins profond'); proche(cote.fond, 91, 1, 'depuis le côté : fond');
  const sur = C.distancesTrou(carte, 0, [t1.green[0], t1.green[1] - 6]);
  ok(sur.sur && sur.entree === 0 && sur.milieu === 6 && sur.fond === 20, 'sur le green : ' + JSON.stringify(sur));
  ok(C.distancesTrou(carte, 0, t1.green).sur, 'au milieu du green');
  ok(C.distancesTrou(carte, 25, pos) === null && C.distancesTrou(null, 0, pos) === null && C.distancesTrou(carte, 0, null) === null, 'sans green ou sans position');
  /* Trou qui descend (sens −1) */
  const d2 = C.distancesTrou(carte, 1, T[1].dep);
  ok(d2.milieu > 325 && d2.milieu < 335 && d2.fond - d2.entree >= 24 && d2.fond - d2.entree <= 29, 'par 4 joué vers le sud : ' + JSON.stringify(d2));
}

/* --- Relevé à la main --- */
{
  const c = C.carteVide(46.19, 2.24, 'x');
  ok(C.poserReleve(c, 4, [0, 100], [0, 130]) && c.trous.length === 4 && c.trous[3].rel.length === 4 && c.trous[0] === null, 'relevé du green du trou 4');
  const d = C.distancesTrou(c, 3, [0, 0]);
  proche(d.entree, 100, 1, 'relevé : entrée'); proche(d.milieu, 115, 1, 'relevé : milieu'); proche(d.fond, 130, 1, 'relevé : fond');
  ok(C.greenReleve([0, 0], [0, 1]).length === 20 && C.airePoly(C.greenReleve([0, 0], [0, 1])) > 30, 'relevé trop serré : green minimal');
  ok(!C.poserReleve(c, 0, [0, 0], [1, 1]) && !C.poserReleve(c, 40, [0, 0], [1, 1]), 'numéro de trou invalide');
}

/* --- Vue tournée : le jeu vers le haut --- */
{
  const t = carte.trous[1], rep = C.repereTrou(t, null);
  const dep = C.versVue(rep, T[1].dep), g = C.versVue(rep, C.centrePoly(C.dePlat(t.g)));
  ok(Math.abs(g[0]) < 0.01 && Math.abs(g[1]) < 0.01, 'le milieu du green est l\'origine de la vue');
  ok(Math.abs(dep[0]) < 0.5 && dep[1] < -320, 'le départ est en bas, dans l\'axe : ' + dep.map(Math.round).join(', '));
  const q = C.depuisVue(rep, C.versVue(rep, [12, -34]));
  proche(q[0], 12, 1e-6, 'aller-retour de la vue x'); proche(q[1], -34, 1e-6, 'aller-retour de la vue y');
  const sans = C.repereTrou({ g: t.g, l: null }, [C.centrePoly(C.dePlat(t.g))[0] + 100, C.centrePoly(C.dePlat(t.g))[1]]);
  const moi = C.versVue(sans, [C.centrePoly(C.dePlat(t.g))[0] + 100, C.centrePoly(C.dePlat(t.g))[1]]);
  ok(Math.abs(moi[0]) < 0.01 && Math.abs(moi[1] + 100) < 0.01, 'sans tracé : la vue part de ma position');
}

/* --- Recherche --- */
{
  ok(C.motsNom('Golf de la Jonchère').join() === 'jonchere', 'mots utiles du nom');
  ok(C.motifNom('Golf de la Jonchère') === 'j(o|ô|ö)n(c|ç)h(e|é|è|ê|ë)r(e|é|è|ê|ë)', 'motif insensible aux accents : ' + C.motifNom('Golf de la Jonchère'));
  ok(new RegExp(C.motifNom('jonchere'), 'i').test('Golf de la Jonchère') && new RegExp(C.motifNom('La Jonchère Gouzon'), 'i').test('Golf de la Jonchère - Gouzon'), 'le motif retrouve le nom');
  ok(C.motifNom('golf') === null && C.motifNom('ab') === null && C.motifNom('') === null, 'nom vide ou trop court');
  ok(!/["\\]/.test(C.motifNom('jon"ch\\ere')), 'guillemets et barres retirés du motif');
  ok(/name"~"j\(o/.test(C.requeteNom('jonchere')) && /out tags bb 20;$/.test(C.requeteNom('jonchere')), 'requête par nom');
  ok(/around:8000,46\.19000,2\.24000/.test(C.requeteAutour(46.19, 2.24)), 'requête autour de moi');
  const rq = C.requeteGolf([46.18, 2.23, 46.2, 2.25]);
  ok(/nwr\["golf"\]\(46\.17880,2\.22880,46\.20120,2\.25120\)/.test(rq) && /out body geom;$/.test(rq), 'requête du parcours : ' + rq);
  const l = C.lireGolfs(D.rechercheTest());
  ok(l.length === 2 && l[0].nom === 'Golf de la Jonchère' && l[0].lieu === 'Gouzon' && l[0].bornes.length === 4 && l[1].bornes[2] - l[1].bornes[0] > 0.01, 'golfs trouvés : ' + l.map(x => x.nom).join(', '));
  ok(C.lireGolfs(null).length === 0 && C.lireGolfs({ elements: [{ type: 'way', tags: { leisure: 'park' } }] }).length === 0, 'réponse vide');
}

/* --- Golf sans green dessiné : drapeaux et tracés (comme La Jonchère) --- */
{
  const r = C.construireCarte(D.golfDrapeaux(), 'osm', '2026-11-16');
  ok(r && r.bilan.greens === 0 && r.bilan.numerotes === 18 && r.bilan.estimes === 18 && r.bilan.drapeaux === 19 && r.bilan.nom === 'Golf de la Jonchère', 'drapeaux seuls : ' + JSON.stringify(r && r.bilan));
  const c = r.carte, T = D.trous();
  ok(c.trous.every(t => t && t.est === 1 && t.g.length === 32) && c.libres.length === 1 && c.libres[0].est === 1, '18 greens estimés, le putting green reste sans numéro');
  const P = q => { const ll = C.deprojeter(D.O, q[0], q[1]); return C.projeter(c.o, ll[0], ll[1]); };
  const g1 = C.centrePoly(C.dePlat(c.trous[0].g)), m1 = P(T[0].green);
  ok(C.dist2(g1, m1) < 0.5, 'le green estimé est centré sur le drapeau');
  const d1 = C.distancesTrou(c, 0, P(T[0].dep));
  ok(d1 && Math.abs(d1.milieu - 150) <= 1 && Math.abs(d1.entree - 136) <= 1 && Math.abs(d1.fond - 164) <= 1, 'par 3 depuis le départ : ' + JSON.stringify(d1));
  const d7 = C.distancesTrou(c, 6, P(T[6].dep));
  ok(d7 && Math.abs(d7.milieu - C.dist2(P(T[6].dep), P(T[6].green))) <= 1 && d7.fond - d7.entree === 28, 'tracé à l\'envers remis dans le bon sens : ' + JSON.stringify(d7));
  const sans = C.construireCarte(D.golfDrapeaux({ sansDrapeau: [4] }), 'osm');
  ok(sans.bilan.estimes === 18 && C.dist2(C.centrePoly(C.dePlat(sans.carte.trous[3].g)), C.projeter(sans.carte.o, ...C.deprojeter(D.O, T[3].green[0], T[3].green[1]))) < 0.5, 'sans drapeau : green estimé au bout du tracé');
  const a = C.assainirCarte(JSON.parse(JSON.stringify(c)));
  ok(JSON.stringify(a) === JSON.stringify(c), 'la marque « estimé » survit au stockage');
  C.poserReleve(c, 1, [0, 0], [0, 30]);
  ok(!c.trous[0].est && c.trous[0].rel && c.trous[1].est === 1, 'un relevé sur place remplace le green estimé');
  C.numeroterGreen(c, 0, 2);
  ok(c.trous[1].est === 1 && c.libres.length === 1 && c.libres[0].est === 1, 'numéroter un green estimé garde la marque');
}

/* --- Recherche par Nominatim et téléchargement par l'API d'OpenStreetMap --- */
{
  const u = C.urlRechercheGolf('Jonchère');
  ok(/^https:\/\/nominatim\.openstreetmap\.org\/search\?format=jsonv2&addressdetails=1/.test(u) && /&q=golf%20Jonch%C3%A8re$/.test(u), 'recherche par nom : ' + u);
  ok(/&q=Golf%20de%20la%20Jonch%C3%A8re$/.test(C.urlRechercheGolf('Golf de la Jonchère')) && /&q=Jonch%C3%A8re$/.test(C.urlRechercheGolf('Jonchère', true)), 'pas de « golf » en double');
  ok(C.urlRechercheGolf('le') === null && C.urlRechercheGolf('golf') === null, 'nom trop court');
  ok(/&bounded=1&viewbox=2\.1200,46\.2700,2\.3600,46\.1100&q=golf$/.test(C.urlGolfsAutour(46.19, 2.24)), 'recherche autour de moi : ' + C.urlGolfsAutour(46.19, 2.24));
  const l = C.lireNominatim(D.nominatimTest());
  ok(l.length === 2 && l[0].nom === 'Golf de la Jonchère' && l[0].lieu === 'Gouzon, Creuse' && l[1].lieu === 'Montluçon, Auvergne-Rhône-Alpes' && l[0].bornes[0] < l[0].bornes[2] && l[0].bornes[1] < l[0].bornes[3], 'golfs lus dans Nominatim : ' + JSON.stringify(l.map(x => [x.nom, x.lieu])));
  const pres = C.lireNominatim(D.nominatimTest(), [46.4, 2.6]);
  ok(pres[0].nom === 'Golf des Jonchères', 'autour de moi : le plus proche en premier');
  ok(C.lireNominatim(null).length === 0 && C.lireNominatim([{ category: 'leisure', type: 'golf_course', boundingbox: ['x'] }]).length === 0, 'réponse Nominatim vide ou abîmée');
  const uo = C.urlCarteOSM([46.2048538, 2.2541593, 46.2110429, 2.2688742]);
  ok(uo === 'https://api.openstreetmap.org/api/0.6/map.json?bbox=2.252959,46.203654,2.270074,46.212243', 'téléchargement du parcours : ' + uo);
}

/* --- Apprentissage au fil des parties --- */
{
  const r = C.construireCarte(D.golfDrapeaux(), 'osm'), c = r.carte, T = D.trous();
  const P = q => C.projeter(c.o, ...C.deprojeter(D.O, q[0], q[1]));
  const vrai = P([T[0].green[0] + 4, T[0].green[1] + 6]);   /* le vrai green est décalé de 7 m par rapport au drapeau de la carte */
  /* Drapeaux du jour, répartis sur un green de 30 m sur 22 */
  const drapeaux = [[-8, -5], [7, 4], [0, 9], [-3, -8], [9, -2], [-6, 6]];
  let res = [];
  drapeaux.forEach((d, j) => res.push(C.noterFinTrou(c, 0, [vrai[0] + d[0], vrai[1] + d[1]], 20000 + j)));
  ok(res.join() === 'note,note,note,note,appris,note', 'green appris à la 5e partie : ' + res.join());
  const t = c.trous[0], g = C.centrePoly(C.dePlat(t.g));
  ok(!t.est && t.app === 6 && C.dist2(g, vrai) < 3, 'green appris : centré à ' + C.dist2(g, vrai).toFixed(1) + ' m du vrai green');
  ok(C.noterFinTrou(c, 0, [vrai[0] + 60, vrai[1]], 20010) === null, 'un point à 60 m du green est écarté');
  ok(C.noterFinTrou(c, 1, P(T[1].green), 20000) === 'note' && C.noterFinTrou(c, 1, P(T[1].green), 20000) === 'note' && C.joursDistincts(c.trous[1].ap) === 1, 'deux fois le même jour : un seul jour compté');
  const a2 = C.assainirCarte(JSON.parse(JSON.stringify(c)));
  ok(JSON.stringify(a2.trous[0]) === JSON.stringify(c.trous[0]) && a2.trous[0].app === 6, 'green appris et points gardés au stockage');
  C.poserReleve(c, 3, [0, 0], [0, 30]);
  ok(C.noterFinTrou(c, 2, [0, 15], 20000) === null && !c.trous[2].app, 'un green relevé sur place ne bouge plus');
  const brut = C.construireCarte(D.golfTest(), 'osm').carte;
  ok(C.noterFinTrou(brut, 0, C.centrePoly(C.dePlat(brut.trous[0].g)), 20000) === null, 'un green dessiné sur OpenStreetMap ne bouge pas');
  /* Départ appris */
  const dep = P([T[4].dep[0] + 12, T[4].dep[1] - 8]);
  const rd = [0, 1, 2].map(j => C.noterDepart(c, 4, [dep[0] + j, dep[1]], 20000 + j));
  ok(rd.join() === 'note,note,depart' && C.dist2(C.dePlat(c.trous[4].l)[0], [dep[0] + 1, dep[1]]) < 0.2, 'départ appris à la 3e partie : ' + rd.join());
  ok(C.noterDepart(c, 4, P(T[4].green), 20005) === null, 'un « départ » sur le green est écarté');
  const e = C.ellipseNuage([[-10, 0], [10, 0], [0, 4], [0, -4], [-6, 2], [6, -2], [-6, -2], [6, 2]]);
  const d = e.pts.map(q => Math.hypot(q[0] - e.c[0], q[1] - e.c[1]));
  ok(Math.abs(Math.atan2(e.pts[0][1], e.pts[0][0])) < 0.05 && Math.max(...d) > Math.min(...d) + 3, 'ellipse allongée dans l\'axe du nuage');
}

/* --- Photos aériennes --- */
{
  const o = [46.2079, 2.2615];
  ok(C.photoPossible(o) && !C.photoPossible([40.4, -3.7]) && !C.photoPossible(null), 'photos IGN : France seulement');
  const ll = C.tuileLL(132718, 93042, 18), xy = C.tuileXY(ll[0], ll[1], 18);
  ok(Math.abs(xy[0] - 132718) < 1e-6 && Math.abs(xy[1] - 93042) < 1e-6, 'tuiles : aller-retour');
  const tu = C.tuilesPour(o, [[-100, -200], [100, 200]], 18, 40);
  ok(tu.length === 15 && Math.abs(tu[0].x1 - tu[0].x0 - 105.7) < 0.5 && /TILEMATRIX=18&TILEROW=\d+&TILECOL=\d+$/.test(tu[0].url), 'tuiles d\'un trou au zoom 18 : ' + tu.length);
  ok(C.tuilesPour(o, [[-2000, -2000], [2000, 2000]], 19, 40)[0].z < 17, 'trop de tuiles : le zoom baisse');
  const n = C.tuilesParcours(C.construireCarte(D.golfDrapeaux(), 'osm').carte).length;
  ok(n > 50 && n < 1500, 'photos du parcours pour jouer sans réseau : ' + n + ' tuiles');
  ok(C.zoomPhoto(o, 2) === 19 && C.zoomPhoto(o, 0.05) === 14, 'niveau de zoom borné');
}

/* --- Depuis la balle : cône et dangers --- */
{
  const e = { d: 150, cx: 4, rx: 12, ry: 10 };
  const cn = C.coneTir([0, 0], [0, 200], e);
  ok(Math.abs(cn.c[0] - 4) < 1e-9 && Math.abs(cn.c[1] - 150) < 1e-9 && cn.court === 140 && cn.long === 160 && cn.reste === 50, 'cône : centre à 150 m, 4 m à droite, reste 50 m');
  ok(Math.abs(cn.gauche[0] + 8) < 1e-9 && Math.abs(cn.droite[0] - 16) < 1e-9 && cn.pts.length === 24, 'cône : bords gauche et droit');
  const cn2 = C.coneTir([0, 0], [100, 0], { d: 120, cx: 0, rx: 10, ry: 8 });
  ok(Math.abs(cn2.c[0] - 120) < 1e-9 && Math.abs(cn2.c[1]) < 1e-9 && cn2.reste === -20 && Math.abs(cn2.droite[1] + 10) < 1e-9, 'cône vers l\'est : la droite est au sud ; dépasse de 20 m');
  ok(C.coneTir([0, 0], [0, 100], null) === null, 'sans ellipse, pas de cône');
  const carre = (x, y, r) => C.aPlat([[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r]]);
  const trou = { b: [carre(-20, 180, 8), carre(0, -50, 5)], e: [carre(30, 120, 10)] };
  const dg = C.dangersDepuis([0, 0], [0, 250], trou);
  ok(dg.length === 2 && dg[0].nom === 'Eau' && dg[0].cote === 'à droite' && dg[0].atteindre === 112 && dg[1].nom === 'Bunker' && dg[1].cote === 'à gauche', 'dangers devant, pas derrière : ' + JSON.stringify(dg));
  ok(dg[1].passer === Math.round(Math.hypot(28, 188)), 'distance pour passer le bunker');
  ok(C.dangersDepuis([0, -50], [0, 250], trou)[0].atteindre === 0, 'balle dans le bunker');
}

/* --- Précision du GPS --- */
{
  const O = [46.2, 2.25], pt = (x, y, pr, t) => ({ ll: C.deprojeter(O, x, y), pr, t });
  /* Immobile : 6 points bruités de ± 4 m autour de (0, 0) */
  const bruit = [[3, -2], [-4, 1], [2, 3], [-1, -4], [4, 2], [-3, -1]];
  const h = bruit.map((b, i) => pt(b[0], b[1], 5, 1000 * i));
  const L = C.lisserGPS(h, 5000), q = C.projeter(O, L.ll[0], L.ll[1]);
  ok(C.dist2(q, [0, 0]) < 1.5 && L.n === 6 && L.pr === 3, 'immobile : moyenne des points (' + C.dist2(q, [0, 0]).toFixed(1) + ' m du vrai point, ± ' + L.pr + ' m)');
  /* En marche : 1,3 m/s, seul le dernier point compte */
  const m = [0, 1, 2, 3, 4].map(i => pt(0, 1.3 * i * 4, 4, 4000 * i));
  const Lm = C.lisserGPS(m, 16000), qm = C.projeter(O, Lm.ll[0], Lm.ll[1]);
  ok(Math.abs(qm[1] - 20.8) < 0.5 && Lm.n === 1, 'en marche : le dernier point');
  /* Saut de précision : un point à ± 40 m est ignoré */
  const s = h.concat([pt(30, 30, 40, 5500)]), Ls = C.lisserGPS(s, 5600), qs = C.projeter(O, Ls.ll[0], Ls.ll[1]);
  ok(C.dist2(qs, [0, 0]) < 3, 'point imprécis ignoré');
  /* Moyenne d'un relevé : un reflet à 25 m est écarté */
  const r = C.moyenneGPS([pt(1, 0, 4, 0), pt(-1, 1, 4, 1), pt(0, -1, 5, 2), pt(25, 0, 5, 3), pt(0, 1, 4, 4)]), qr = C.projeter(O, r.ll[0], r.ll[1]);
  ok(C.dist2(qr, [0, 0]) < 1 && r.n === 4, 'relevé : point aberrant écarté (' + C.dist2(qr, [0, 0]).toFixed(1) + ' m)');
  ok(C.moyenneGPS([]) === null && C.lisserGPS([], 0) === null, 'sans point');
}

/* --- Contrôle du stockage --- */
{
  const a = C.assainirCarte(JSON.parse(JSON.stringify(carte)));
  ok(JSON.stringify(a) === JSON.stringify(carte), 'une carte saine est conservée à l\'identique');
  ok(C.assainirCarte(null) === null && C.assainirCarte({ o: [200, 0], trous: [] }) === null && C.assainirCarte({ o: ['a', 2] }) === null, 'origine invalide');
  const b = C.assainirCarte({ o: [46, 2], src: 'x', trous: [{ g: [1, 2, 3] }, { g: [0, 0, 10, 0, 10, 10], l: 'x', par: 9, b: [[1, 2], 'x', [0, 0, 1, 1, 2, 2]] }, 'x'], libres: 'x' });
  ok(b.src === 'osm' && b.trous[0] === null && b.trous[1].par === 0 && b.trous[1].l === null && b.trous[1].b.length === 1 && b.trous[2] === null && b.libres.length === 0 && C.assainirCarte({ o: [46, 2], trous: [], libres: [{ g: [0, 0, 5, 0, 5, 5], b: 'x' }, 'x', { g: [1] }] }).libres.length === 1, 'formes invalides écartées : ' + JSON.stringify(b));
  ok(C.assainirForme([1, 2, 3, 4, 5, 1e9]) === null && C.assainirForme([1, 2, 3, 4, 5]) === null, 'forme hors limites ou impaire');
}

/* Le téléphone peut fournir des données obsolètes, non datées ou sans précision. */
{
  const P = (accuracy, timestamp = 9999, latitude = 46) => ({ coords: { latitude, longitude: 2, accuracy }, timestamp });
  const mesure = p => C.lireFixGPS(p, 10000, 2000);
  [null, P(-1), P(0), P(NaN), P(null), P(3, 7999), P(3, 20000), P(3, 9000, 100), P(3, null)].forEach(p =>
    ok(mesure(p) === null, 'fix GPS non fiable ignoré ' + JSON.stringify(p)));
  ok(mesure(P(5.1, 8000)).pr === 6, 'précision arrondie sans surestimer le GPS');
  ok(mesure(P(42)).pr === 42, 'le signal à 42 m reste identifié comme tel');
}
/* Aller-retour entre le doigt et une position du parcours, y compris en vue tournée. */
{
  const tr = { g: C.aPlat([[70, 110], [90, 110], [90, 130], [70, 130]]), l: C.aPlat([[-120, -150], [80, 120]]) };
  const rep = C.repereTrou(tr), balle = C.versVue(rep, [-120, -150]), arrivee = C.versVue(rep, [80, 120]);
  for (const [W, H] of [[320, 340], [410, 580], [550, 265]]) {
    const cadre = C.cadreGPS([balle, arrivee], W, H);
    const v = { rep, W, H, k: cadre.k, cxv: cadre.x, cyv: cadre.y };
    for (const q of [[-120,-150], [80,120], [-30,-20]]) {
      const r = C.versVue(rep, q);
      const px = W/2 + (r[0] - cadre.x)*v.k, py = H/2 - (r[1] - cadre.y)*v.k;
      ok(px > 0 && py > 0 && px < W && py < H, 'point dans le cadre');
      proche(C.dist2(C.cibleGPS(v,px,py), q),0,0.08,'position du doigt');
    }
    ok(C.cadreGPS([[0, -80], arrivee], W, H).k > v.k, 'zoom progressif en approche');
  }
}

/* Acquisition GPS et intégrité des cartes lors des mises à jour. */
{
  const now=35000, fix=(x,age,pr=5)=>({ll:C.deprojeter(D.O,x,0),t:now-age,pr});
  const l=[fix(-2,2400),fix(1,1200),fix(0,0)];
  const stable=C.positionStableGPS(l,now);
  ok(stable && stable.n===3 && stable.pr===5,'3 lectures distinctes, précision conservée');
  proche(C.projeter(D.O,...stable.ll)[0],-1/3,0.12,'position lissée');
  ok(!C.positionStableGPS(l.slice(1),now),'deux mesures ne suffisent pas');
  ok(!C.positionStableGPS([l[2],l[2],l[2]],now),'doublons de géolocalisation');
  ok(!C.positionStableGPS(l,now+5100),'expiration des positions');
  ok(!C.positionStableGPS(l.concat(fix(1,0,20)),now),'précision dégradée');
  ok(!C.positionStableGPS(l.concat(fix(60,0)),now),'saut de position');
  ok(C.sautGPS(l[1],fix(100,0)) && !C.sautGPS(l[1],fix(5,0)),'saut ou déplacement ordinaire');
  ok(!C.sautGPS(fix(0,13000),fix(250,0)),'reprise après interruption');
  const anc=C.carteVide(...D.O), nouv=C.carteVide(...C.deprojeter(D.O,170,-90));
  C.poserReleve(anc,1,[-5,10],[3,40]); C.poserReleve(anc,2,[10,20],[10,40]);
  anc.trous[0].ap=[100,200,1000,130,220,1002];
  C.poserReleve(nouv,1,[-174,101],[-166,130]); delete nouv.trous[0].rel;
  nouv.trous[0].b=[[3,1,6,6,4,9]];
  const avant=JSON.stringify(anc);
  ok(C.fusionCarte(anc,nouv) && JSON.stringify(anc)===avant,'fusion sans modifier la source');
  ok(nouv.trous[0].b.length===1 && nouv.trous[1].rel,'obstacles et trou manquant conservés');
  const ll=C.deprojeter(nouv.o,...C.dePlat(nouv.trous[0].rel)[0]);
  proche(C.dist2(C.projeter(anc.o,...ll),[-5,10]),0,0.15,'relevé reprojeté entre deux origines');
  ok(nouv.trous[0].ap[2]===1000 && nouv.trous[0].ap[5]===1002,'jours des mesures conservés');
  const autre=C.carteVide(...D.O); C.poserReleve(autre,1,[200,300],[200,320]);
  ok(!C.fusionCarte(anc,autre),'refus de fusion de trous incompatibles');
  ok(C.procheTrace([[0,0],[0,300]],[[-140,120],[140,120],[140,130],[-140,130]],60),'eau transversale sans sommet proche');
  ok(!C.procheTrace([[0,0],[0,300]],[[120,120],[140,120],[140,130],[120,130]],60),'polygone distant exclu');
  const pin={type:'node',id:10,lat:46,lon:2,tags:{golf:'pin',ref:'03'}};
  const r=C.construireCarte({elements:[pin]});
  ok(r.carte.trous[2].est && r.bilan.traces===0,'drapeau numéroté sans tracé');
  ok(!C.construireCarte({elements:[pin,{...pin,id:11}]}).bilan.numerotes,'numéro ambigu laissé libre');
  ok(!C.construireCarte({elements:[{...pin,tags:{golf:'pin',ref:'1b'}}]}).bilan.numerotes,'numéro alphanumérique ignoré');
}
{
  const c={d:150,l:0,distanceType:'carry'};
  ok(C.volUtilisable(c),'direction dans l’axe acceptée');
  for(const exclu of [{l:null},{l:NaN},{d:0},{d:20,l:30},{source:'gps'},{dm:1},{distanceType:'total'},{distanceType:'inconnu'}]){
    ok(!C.volUtilisable({...c,...exclu}),'coup hors échantillon '+JSON.stringify(exclu));
  }
  const rectangle=(a,b,y,z)=>C.aPlat([[a,y],[b,y],[b,z],[a,z]]);
  const tr={g:rectangle(-12,12,270,300),b:[rectangle(8,24,140,165)],e:[rectangle(10,25,140,165)],f:[rectangle(-24,7,130,170)]};
  const l=Array.from({length:10},(_,i)=>({...c,l:i<4?12:i<6?9:0}));
  const bilan=(t,pts)=>C.bilanVisee([0,0],[0,150],t,pts);
  ok(!bilan(tr,l.slice(1)),'pas de projection avant dix coups');
  const b=bilan(tr,l);
  ok(b.eau===4 && b.sable===2 && b.danger===6 && b.piste===4,'pas de double compte des obstacles superposés');
  ok(b.conseil.ecart<0 && b.conseil.danger===0 && b.conseil.jouable===10,'décalage vers le fairway à gauche');
  ok(!bilan({...tr,f:[]},l).conseil,'pas de suggestion vers une zone non cartographiée');
  const vide=bilan({g:tr.g},l);
  ok(!vide.eauConnue && !vide.sableConnu && !vide.conseil,'obstacles absents de la carte');
  ok(C.bilanVisee([0,0],[150,0],{...tr,e:[rectangle(140,165,-15,-10)]},l).eau===4,'axe de jeu vers l’est');
}

/* GPS terrain : ne jamais transformer un arrêt en distance de vol. */
{
  const o = D.O, ll = (x,y) => C.deprojeter(o,x,y);
  const c = {c:"b5", g:o.concat(ll(10,150)), d:150, precGPS:[4,6], source:"gps", distanceType:"total", butGPS:ll(0,160)};
  const total = C.pointTotalGPS(c);
  ok(total.d===150 && total.l===10 && !C.volUtilisable(c),"GPS à droite de la cible, roule comprise");
  ok(C.pointTotalGPS({...c,g:o.concat(ll(-10,150))}).l===-10,"écart à gauche");
  ok(C.pointTotalGPS({...c,butGPS:null}).l===null,"pas de cible supposée");
  ok(C.pointTotalGPS({...c,precGPS:null}).l===null,"axe sans précision non utilisé");
  ok(C.pointTotalGPS({...c,l:-3}).l===-3,"écart saisi prioritaire");
  for (const patch of [{g:null},{g:[-95,1,2,3]},{x:1},{dm:1},{source:"manuel"},{distanceType:"carry"},{d:140},{g:o.concat(ll(0,8)),d:8}]) {
    ok(!C.pointTotalGPS({...c,...patch}),"exclure du modèle GPS "+JSON.stringify(patch));
  }
  const l = C.tracesGolf([{},c],o);
  ok(l.length===1 && l[0].numero===2 && l[0].but && l[0].prec[1]===6,"mémoire du numéro, de la cible et de la précision");
  ok(!C.tracesGolf([c],o,{g:[1800,0,1802,0,1800,3].map(v=>10*v)}).length,"trou trop éloigné");
  const tr={e:[[-15,100,10,100,10,140,-15,140].map(v=>10*v)],b:[[-5,50,5,50,5,60,-5,60].map(v=>10*v),[10,20,20,20,20,30,10,30].map(v=>10*v)]};
  const z = C.traverseesGPS([0,0],[0,115],tr);
  ok(z.length===2 && z[0].nom==="Bunker" && z[0].debut===50 && z[0].fin===60,"ordre des obstacles et bunker latéral ignoré");
  ok(z[1].nom==="Eau" && z[1].surCible && z[1].fin===140,"cible dans l’eau");
  ok(C.traverseesGPS([0,115],[0,180],tr)[0].debut===0,"départ dans l'obstacle");
  ok(!C.traverseesGPS([0,0],[0,-50],tr).length,"obstacle derrière le joueur");
  ok(!C.traverseesGPS([0,0],[0,0],tr).length,"visée vide");
  ok(C.traverseesGPS([0,0],[0,200],{b:[[-5,5,5,5,5,10,-2,10,-2,15,5,15,5,20,-5,20].map(v=>10*v)]}).length===2,"deux traversées d’un même polygone");
  const marche = [0,1.5,3].map((x,i)=>({ll:ll(x,0),pr:4,t:i*1000}));
  ok(!C.positionStableGPS(marche,2000),"ne pas marquer un coup en marchant");
  ok(C.positionStableGPS(marche.concat([3,3,3].map((x,i)=>({ll:ll(x,0),pr:4,t:3000+i*1000}))),5000),"nouvelle position après arrêt");
}

/* En marche, éviter le retard de plusieurs mètres. À l'arrêt, filtrer
   chaque extrémité sans inventer une précision meilleure que celle du mobile. */
{
  const point = (y,t,pr=5) => ({ll:C.deprojeter(D.O,0,y),t,pr});
  const marche = [0,1,2,3,4].map(i=>point(i,750*i));
  const l = C.lisserGPS(marche,3000);
  proche(C.projeter(D.O,...l.ll)[1],4,0.1,'marche régulière sans vitesse fournie');
  ok(!C.positionStableGPS(marche.slice(0,3),1500),'ne pas valider une marche avec trois lectures rapprochées');
  const arret = [0,750,1500].map(t=>point(0,t));
  ok(C.positionStableGPS(arret,1500).pr === 5,'trois points précis en 1,5 s');
  ok(!C.positionStableGPS(arret.map(x=>({...x,vitesse:1.2})),1500),'vitesse annoncée exclut la validation');
  for (const pr of [6,10,12,25]) {
    ok(!C.positionStableGPS(arret.map(x=>({...x,pr})),1500),'précision insuffisante '+pr);
  }
  ok(!C.positionStableGPS(arret,4001),'la dernière lecture a plus de 2,5 s');
  ok(!C.positionStableGPS(arret.concat(point(0,2000,12),point(0,2750)),2750),'nouvelle série après perte du signal');
  ok(C.lireFixGPS({coords:{latitude:46,longitude:2,accuracy:4,speed:1.2},timestamp:1000},1000,1000).vitesse===1.2,'prise en compte de la vitesse');
}

console.log(n + ' vérifications · ' + ko + ' échec' + (ko > 1 ? 's' : ''));
process.exit(ko ? 1 : 0);
