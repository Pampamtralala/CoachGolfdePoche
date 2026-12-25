/* ============================================================
   CARTE GPS : fonctions pures, sans accès à l'écran ni au réseau.
   Lecture des données OpenStreetMap (réponse Overpass ou GeoJSON), rattachement des greens aux trous,
   projection en mètres, distances à l'entrée, au milieu et au fond du green, green relevé à la main.
   ============================================================ */

var CARTE_R = 6371008.8;        /* rayon moyen de la Terre, en mètres */
var CARTE_MAX_TROUS = 27;
var CARTE_GREEN_MAX = 60;       /* un green rattaché à un trou est à moins de 60 m du bout de son tracé */
var CARTE_SEUILS = { b: 50, e: 60, f: 35, d: 30 };  /* bunkers, eau, fairways, départs : distance maximale à l'axe du trou */
var CARTE_AUTOUR = 90;          /* sans tracé : ce qui est à moins de 90 m du centre du green */
var CARTE_ESTIME = [14, 11];     /* green estimé autour du drapeau : 28 m de profondeur, 22 m de large */
var CARTE_FRANCE = [41.2, -5.6, 51.3, 9.8];
var CARTE_MOTS_VIDES = ["golf", "club", "country", "de", "du", "des", "la", "le", "les", "l", "d", "et", "international", "parcours"];
var CARTE_ACCENTS = { a: "a|à|â|ä", e: "e|é|è|ê|ë", i: "i|î|ï", o: "o|ô|ö", u: "u|ù|û|ü", c: "c|ç", y: "y|ÿ" };

function carteNb(v) { return typeof v === "number" && isFinite(v); }

/* ---------- Projection : degrés ↔ mètres autour d'une origine [lat, lon] ---------- */
function projeter(o, lat, lon) {
  var k = Math.PI / 180;
  return [CARTE_R * (lon - o[1]) * k * Math.cos(o[0] * k), CARTE_R * (lat - o[0]) * k];
}
function deprojeter(o, x, y) {
  var k = Math.PI / 180;
  return [o[0] + y / (CARTE_R * k), o[1] + x / (CARTE_R * k * Math.cos(o[0] * k))];
}

/* ---------- Géométrie plane, en mètres ---------- */
function dist2(a, b) { var dx = a[0] - b[0], dy = a[1] - b[1]; return Math.sqrt(dx * dx + dy * dy); }
function centrePoly(p) {
  var A = 0, cx = 0, cy = 0, n = p.length;
  for (var i = 0; i < n; i++) {
    var a = p[i], b = p[(i + 1) % n], k = a[0] * b[1] - b[0] * a[1];
    A += k; cx += (a[0] + b[0]) * k; cy += (a[1] + b[1]) * k;
  }
  if (Math.abs(A) < 1e-6) {
    var sx = 0, sy = 0; p.forEach(function (q) { sx += q[0]; sy += q[1]; });
    return n ? [sx / n, sy / n] : [0, 0];
  }
  return [cx / (3 * A), cy / (3 * A)];
}
function airePoly(p) {
  var A = 0;
  for (var i = 0; i < p.length; i++) { var a = p[i], b = p[(i + 1) % p.length]; A += a[0] * b[1] - b[0] * a[1]; }
  return Math.abs(A) / 2;
}
function pointDansPoly(q, p) {
  var dedans = false;
  for (var i = 0, j = p.length - 1; i < p.length; j = i++) {
    var a = p[i], b = p[j];
    if ((a[1] > q[1]) !== (b[1] > q[1]) && q[0] < (b[0] - a[0]) * (q[1] - a[1]) / (b[1] - a[1]) + a[0]) dedans = !dedans;
  }
  return dedans;
}
function distSegment(q, a, b) {
  var dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  var t = l2 ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l2)) : 0;
  return dist2(q, [a[0] + t * dx, a[1] + t * dy]);
}
/* Distance d'un point à une ligne brisée (ou au bord d'un polygone si ferme). */
function distLigne(q, pts, ferme) {
  if (!pts.length) return Infinity;
  if (pts.length === 1) return dist2(q, pts[0]);
  var d = Infinity, n = ferme ? pts.length : pts.length - 1;
  for (var i = 0; i < n; i++) d = Math.min(d, distSegment(q, pts[i], pts[(i + 1) % pts.length]));
  return d;
}
function longueurLigne(pts) { var l = 0; for (var i = 1; i < pts.length; i++) l += dist2(pts[i - 1], pts[i]); return l; }
/* Simplification de Douglas-Peucker : retire les points à moins de tol mètres de la ligne. */
function simplifier(pts, tol) {
  if (pts.length <= 3) return pts.slice();
  var garde = [], n = pts.length;
  for (var i = 0; i < n; i++) garde.push(false);
  garde[0] = garde[n - 1] = true;
  var pile = [[0, n - 1]];
  while (pile.length) {
    var s = pile.pop(), mx = 0, im = -1;
    for (var k = s[0] + 1; k < s[1]; k++) { var d = distSegment(pts[k], pts[s[0]], pts[s[1]]); if (d > mx) { mx = d; im = k; } }
    if (im > 0 && mx > tol) { garde[im] = true; pile.push([s[0], im], [im, s[1]]); }
  }
  return pts.filter(function (q, i) { return garde[i]; });
}
/* Stockage compact : liste plate d'entiers en décimètres. */
function aPlat(pts) { var r = []; pts.forEach(function (q) { r.push(Math.round(q[0] * 10), Math.round(q[1] * 10)); }); return r; }
function dePlat(l) { var r = []; for (var i = 0; i + 1 < (l || []).length; i += 2) r.push([l[i] / 10, l[i + 1] / 10]); return r; }

/* ---------- Lecture des données OpenStreetMap ---------- */
function estFerme(p) { return p.length >= 4 && Math.abs(p[0][0] - p[p.length - 1][0]) < 1e-9 && Math.abs(p[0][1] - p[p.length - 1][1]) < 1e-9; }
/* Assemble des tronçons en anneaux fermés (contours extérieurs d'un multipolygone). */
function anneaux(troncons) {
  var out = [], reste = [];
  troncons.forEach(function (p) { if (estFerme(p)) out.push(p); else if (p.length > 1) reste.push(p.slice()); });
  var meme = function (a, b) { return Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9; };
  while (reste.length) {
    var cur = reste.shift(), avance = true;
    while (avance && !estFerme(cur)) {
      avance = false;
      for (var i = 0; i < reste.length; i++) {
        var q = reste[i], fin = cur[cur.length - 1];
        if (meme(fin, q[0])) { cur = cur.concat(q.slice(1)); reste.splice(i, 1); avance = true; break; }
        if (meme(fin, q[q.length - 1])) { cur = cur.concat(q.slice(0, -1).reverse()); reste.splice(i, 1); avance = true; break; }
      }
    }
    if (estFerme(cur)) out.push(cur);
  }
  return out;
}
/* Rend des objets { tags, pts: [[lat, lon]…], ferme } depuis une réponse Overpass (JSON) ou un GeoJSON. */
function lireOSM(data) {
  var out = [];
  if (!data || typeof data !== "object") return out;
  if (Array.isArray(data.elements)) {
    var noeuds = {}, voies = {};
    data.elements.forEach(function (e) { if (e && e.type === "node" && carteNb(e.lat) && carteNb(e.lon)) noeuds[e.id] = [e.lat, e.lon]; });
    var geom = function (e) {
      if (Array.isArray(e.geometry)) return e.geometry.filter(function (g) { return g && carteNb(g.lat) && carteNb(g.lon); }).map(function (g) { return [g.lat, g.lon]; });
      if (Array.isArray(e.nodes)) return e.nodes.map(function (id) { return noeuds[id]; }).filter(Boolean);
      return [];
    };
    data.elements.forEach(function (e) { if (e && e.type === "way") voies[e.id] = geom(e); });
    data.elements.forEach(function (e) {
      if (!e || !e.tags || typeof e.tags !== "object") return;
      if (e.type === "node") { if (noeuds[e.id]) out.push({ tags: e.tags, pts: [noeuds[e.id]], ferme: false }); }
      else if (e.type === "way") { var p = voies[e.id] || []; if (p.length) out.push({ tags: e.tags, pts: p, ferme: estFerme(p) }); }
      else if (e.type === "relation" && Array.isArray(e.members)) {
        var ext = e.members.filter(function (m) { return m && m.type === "way" && m.role !== "inner"; })
          .map(function (m) { return Array.isArray(m.geometry) ? geom(m) : (voies[m.ref] || []); });
        anneaux(ext).forEach(function (p) { out.push({ tags: e.tags, pts: p, ferme: true }); });
      }
    });
    return out;
  }
  if (data.type === "FeatureCollection" && Array.isArray(data.features)) {
    var ll = function (c) { return (Array.isArray(c) ? c : []).filter(function (q) { return Array.isArray(q) && carteNb(q[0]) && carteNb(q[1]); }).map(function (q) { return [q[1], q[0]]; }); };
    data.features.forEach(function (f) {
      var g = f && f.geometry, pr = f && f.properties && typeof f.properties === "object" ? f.properties : null;
      var tags = pr && pr.tags && typeof pr.tags === "object" ? pr.tags : pr;
      if (!g || !tags) return;
      if (g.type === "Point") { var p0 = ll([g.coordinates]); if (p0.length) out.push({ tags: tags, pts: p0, ferme: false }); }
      else if (g.type === "LineString") { var p1 = ll(g.coordinates); if (p1.length) out.push({ tags: tags, pts: p1, ferme: estFerme(p1) }); }
      else if (g.type === "Polygon") { var p2 = ll((g.coordinates || [])[0]); if (p2.length) out.push({ tags: tags, pts: p2, ferme: true }); }
      else if (g.type === "MultiPolygon") (g.coordinates || []).forEach(function (poly) { var p3 = ll((poly || [])[0]); if (p3.length) out.push({ tags: tags, pts: p3, ferme: true }); });
    });
  }
  return out;
}
function genreOSM(tags) {
  var g = tags.golf;
  if (tags.sport === "miniature_golf" || tags.leisure === "miniature_golf") return null;
  if (g === "green") return "green";
  if (g === "hole") return "trou";
  if (g === "pin") return "pin";
  if (g === "tee") return "d";
  if (g === "bunker") return "b";
  if (g === "fairway") return "f";
  if (g === "water_hazard" || g === "lateral_water_hazard" || tags.natural === "water") return "e";
  if (tags.leisure === "golf_course") return "golf";
  return null;
}

/* ---------- Construction de la carte d'un parcours ----------
   Rend { carte, bilan } ou null s'il n'y a aucun green dans les données.
   carte = { src, nom, maj, o: [lat, lon], trous: [null | { g, l, par, b, e, f, d }], libres: [green…] }
   où chaque forme est une liste plate d'entiers (décimètres autour de l'origine). */
function numeroOSM(tags) {
  var ref = String(tags.ref || "").trim();
  return /^0*[1-9][0-9]?$/.test(ref) && +ref <= CARTE_MAX_TROUS ? +ref : 0;
}
/* Un long bras d'eau peut traverser le trou avec tous ses sommets loin de l'axe. */
function procheTrace(axe, poly, seuil) {
  if (axe.some(function (q) { return pointDansPoly(q, poly) || distLigne(q, poly, true) <= seuil; })) return true;
  function cote(a, b, q) { return (b[0]-a[0])*(q[1]-a[1]) - (b[1]-a[1])*(q[0]-a[0]); }
  return poly.some(function (p, j) {
    if (distLigne(p, axe, false) <= seuil) return true;
    var q = poly[(j+1) % poly.length];
    for (var i = 1; i < axe.length; i++) {
      var a = axe[i-1], b = axe[i];
      if (cote(a,b,p)*cote(a,b,q) < 0 && cote(p,q,a)*cote(p,q,b) < 0) return true;
    }
    return false;
  });
}
function construireCarte(data, src, maj) {
  var objets = lireOSM(data).map(function (x) { return { genre: genreOSM(x.tags), tags: x.tags, ll: x.pts, ferme: x.ferme }; }).filter(function (x) { return x.genre; });
  var greensLL = objets.filter(function (x) { return x.genre === "green" && x.ferme && x.ll.length >= 4; });
  var pinsLL = objets.filter(function (x) { return x.genre === "pin" && x.ll.length === 1; });
  var lignesLL = objets.filter(function (x) { return x.genre === "trou" && !x.ferme && x.ll.length >= 2; });
  /* Sans green dessiné, les drapeaux et les tracés des trous suffisent : le green est alors estimé. */
  if (!greensLL.length && !pinsLL.length && !lignesLL.length) return null;
  /* Origine : milieu des greens (ou des drapeaux et des tracés). */
  var la = 0, lo = 0, n = 0;
  (greensLL.length ? greensLL : pinsLL.concat(lignesLL)).forEach(function (g) { g.ll.forEach(function (q) { la += q[0]; lo += q[1]; n++; }); });
  var o = [Math.round(la / n * 1e6) / 1e6, Math.round(lo / n * 1e6) / 1e6];
  objets.forEach(function (x) {
    x.pts = x.ll.map(function (q) { return projeter(o, q[0], q[1]); });
    if (x.ferme) x.pts = x.pts.slice(0, -1);
  });
  var greens = greensLL.map(function (x) { return { pts: x.pts, c: centrePoly(x.pts), num: numeroOSM(x.tags), pris: false }; });
  /* Un drapeau posé sur un green dessiné n'apporte rien de plus. */
  var pins = pinsLL.map(function (x) { return { q: x.pts[0], num: numeroOSM(x.tags), pris: false }; }).filter(function (p) {
    return !greens.some(function (g) { return pointDansPoly(p.q, g.pts) || distLigne(p.q, g.pts, true) < 5; });
  });
  var presPin = function (q, num) { var b = null; pins.forEach(function (p) { if (p.pris || (p.num && p.num !== num)) return; var d = dist2(q, p.q); if (!b || d < b.d) b = { p: p, d: d }; }); return b; };
  var nom = "";
  objets.forEach(function (x) { if (x.genre === "golf" && !nom && typeof x.tags.name === "string") nom = x.tags.name.slice(0, 60); });
  /* Tracés des trous : du départ vers le green, numérotés par ref. */
  var trous = [], doublons = 0;
  objets.filter(function (x) { return x.genre === "trou" && !x.ferme && x.pts.length >= 2; }).forEach(function (x) {
    var num = numeroOSM(x.tags);
    if (!num) return;
    if (trous[num - 1]) { doublons++; return; }
    var pts = x.pts, pres = function (q) { var b = null; greens.forEach(function (g) { if (g.pris || (g.num && g.num !== num)) return; var d = pointDansPoly(q, g.pts) ? 0 : distLigne(q, g.pts, true); if (!b || d < b.d) b = { g: g, d: d }; }); return b; };
    var fin = pres(pts[pts.length - 1]), deb = pres(pts[0]);
    /* Tracé dessiné à l'envers : le green est du côté du premier point. */
    if (deb && fin && deb.d < fin.d && deb.d <= CARTE_GREEN_MAX && fin.d > CARTE_GREEN_MAX) { pts = pts.slice().reverse(); fin = deb; }
    var par = parseInt(x.tags.par, 10);
    var hc = parseInt(x.tags.handicap || x.tags.hcp, 10);
    var t = { l: pts, par: par >= 3 && par <= 6 ? par : 0, hcp: hc >= 1 && hc <= 18 ? hc : 0, g: null };
    if (fin && fin.d <= CARTE_GREEN_MAX && !fin.g.pris) { fin.g.pris = true; t.g = fin.g; }
    trous[num - 1] = t;
  });
  /* Trous sans green dessiné : green estimé autour du drapeau, ou au bout du tracé. */
  trous.forEach(function (t, i) {
    if (!t || t.g) return;
    var pts = t.l, fin = presPin(pts[pts.length - 1], i+1), deb = presPin(pts[0], i+1);
    if (deb && (!fin || deb.d < fin.d) && deb.d <= CARTE_GREEN_MAX && (!fin || fin.d > CARTE_GREEN_MAX)) { pts = t.l = pts.slice().reverse(); fin = deb; }
    var c = pts[pts.length - 1];
    if (fin && fin.d <= CARTE_GREEN_MAX) { fin.p.pris = true; c = fin.p.q; }
    var av = null;
    for (var k = pts.length - 1; k >= 0 && !av; k--) if (dist2(pts[k], c) > 3) av = pts[k];
    var g = greenEstime(c, av ? Math.atan2(c[1] - av[1], c[0] - av[0]) : Math.PI / 2);
    t.g = { pts: g, c: c, pris: true }; t.est = true;
  });
  /* Un numéro unique sur le green ou le drapeau suffit même sans tracé. */
  var traces = trous.filter(Boolean).length, sansTrace = greens.concat(pins).filter(function (g) { return g.num && !g.pris && !trous[g.num-1]; });
  sansTrace.forEach(function (g) {
    if (sansTrace.some(function (autre) { return autre !== g && autre.num === g.num; })) return;
    g.pris = true;
    trous[g.num-1] = { g: g.q ? { pts: greenEstime(g.q, Math.PI/2), c: g.q } : g, est: !!g.q };
  });
  var formes = { b: [], e: [], f: [], d: [] };
  objets.forEach(function (x) { if (formes[x.genre] && x.ferme && x.pts.length >= 3) formes[x.genre].push({ pts: x.pts, c: centrePoly(x.pts) }); });
  var tol = { b: 0.4, e: 1, f: 1, d: 0.4 };
  var autour = function (t) {
    var c = t.g ? t.g.c : null, axe = t.l ? (c ? t.l.concat([c]) : t.l) : null, r = { b: [], e: [], f: [], d: [] };
    Object.keys(formes).forEach(function (k) {
      formes[k].forEach(function (f) {
        var pres = axe ? procheTrace(axe, f.pts, CARTE_SEUILS[k]) :
          c && (pointDansPoly(c, f.pts) || distLigne(c, f.pts, true) <= CARTE_AUTOUR);
        if (pres) r[k].push(aPlat(simplifier(f.pts.concat([f.pts[0]]), tol[k]).slice(0, -1)));
      });
    });
    return r;
  };
  var encoder = function (t) {
    if (!t || !t.g) return null;
    var f = autour(t);
    var r = { g: aPlat(t.est ? t.g.pts : simplifier(t.g.pts.concat([t.g.pts[0]]), 0.3).slice(0, -1)), l: t.l ? aPlat(t.l) : null, par: t.par || 0, b: f.b, e: f.e, f: f.f, d: f.d };
    if (t.est) r.est = 1;
    return r;
  };
  /* Un green sans numéro garde ce qui l'entoure : il servira tel quel une fois numéroté à la main. */
  var encoderLibre = function (g) { var x = encoder({ g: g, l: null, par: 0, est: g.est }); var r = { g: x.g, b: x.b, e: x.e, f: x.f, d: x.d }; if (x.est) r.est = 1; return r; };
  var carte = { src: src || "osm", nom: nom, maj: maj || null, o: o, trous: [], libres: [] };
  for (var i = 0; i < trous.length; i++) carte.trous.push(encoder(trous[i]));
  var restes = greens.filter(function (g) { return !g.pris; });
  pins.forEach(function (p) { if (!p.pris) restes.push({ pts: greenEstime(p.q, Math.PI / 2), c: p.q, est: true }); });
  restes.slice(0, 30).forEach(function (g) { carte.libres.push(encoderLibre(g)); });
  var estimes = carte.trous.filter(function (t) { return t && t.est; }).length;
  var bilan = { nom: nom, greens: greens.length, estimes: estimes, drapeaux: pinsLL.length, numerotes: carte.trous.filter(Boolean).length, libres: carte.libres.length, traces: traces,
    bunkers: formes.b.length, eaux: formes.e.length, fairways: formes.f.length, doublons: doublons, pars: trous.map(function (t) { return t ? t.par : 0; }), hcp: trous.map(function (t) { return t ? t.hcp : 0; }) };
  return { carte: carte, bilan: bilan };
}
/* Donne un numéro à un green sans numéro (ou retire son numéro à un trou : num = 0). */
function numeroterGreen(carte, iLibre, num) {
  var x = carte.libres[iLibre];
  if (!x || !(num >= 1 && num <= CARTE_MAX_TROUS)) return false;
  while (carte.trous.length < num) carte.trous.push(null);
  var ancien = carte.trous[num - 1];
  carte.libres.splice(iLibre, 1);
  if (ancien && ancien.g && !ancien.rel) { var lb = { g: ancien.g, b: ancien.b, e: ancien.e, f: ancien.f, d: ancien.d }; if (ancien.est) lb.est = 1; carte.libres.push(lb); }
  /* Le tracé du trou, s'il existe, reste : seul le green change. */
  carte.trous[num - 1] = { g: x.g, l: ancien ? ancien.l : null, par: ancien ? ancien.par : 0, b: x.b || [], e: x.e || [], f: x.f || [], d: x.d || [] };
  if (x.est) carte.trous[num - 1].est = 1;
  if (ancien && ancien.ad) carte.trous[num - 1].ad = ancien.ad;
  return true;
}
/* Green relevé sur place : deux positions, l'entrée et le fond. Le green est dessiné comme un ovale entre les deux. */
function greenReleve(entree, fond) {
  var d = dist2(entree, fond), a = Math.max(4, d / 2), b = a * 0.85, c = [(entree[0] + fond[0]) / 2, (entree[1] + fond[1]) / 2];
  var ang = d > 0.5 ? Math.atan2(fond[1] - entree[1], fond[0] - entree[0]) : Math.PI / 2, pts = [];
  for (var i = 0; i < 20; i++) {
    var t = 2 * Math.PI * i / 20, x = a * Math.cos(t), y = b * Math.sin(t);
    pts.push([c[0] + x * Math.cos(ang) - y * Math.sin(ang), c[1] + x * Math.sin(ang) + y * Math.cos(ang)]);
  }
  return pts;
}
/* Green estimé : un ovale centré sur le drapeau, allongé dans l'axe du jeu (ang). */
function greenEstime(c, ang) {
  var a = CARTE_ESTIME[0], b = CARTE_ESTIME[1], pts = [];
  for (var i = 0; i < 16; i++) {
    var t = 2 * Math.PI * i / 16, x = a * Math.cos(t), y = b * Math.sin(t);
    pts.push([c[0] + x * Math.cos(ang) - y * Math.sin(ang), c[1] + x * Math.sin(ang) + y * Math.cos(ang)]);
  }
  return pts;
}
function carteVide(lat, lon, maj) { return { src: "releve", nom: "", maj: maj || null, o: [Math.round(lat * 1e6) / 1e6, Math.round(lon * 1e6) / 1e6], trous: [], libres: [] }; }
function poserReleve(carte, num, entree, fond) {
  if (!(num >= 1 && num <= CARTE_MAX_TROUS)) return false;
  while (carte.trous.length < num) carte.trous.push(null);
  var t = carte.trous[num - 1] || { g: null, l: null, par: 0, b: [], e: [], f: [], d: [] };
  t.g = aPlat(greenReleve(entree, fond)); t.rel = aPlat([entree, fond]); delete t.est; delete t.app;
  carte.trous[num - 1] = t;
  return true;
}

/* Les données locales sont en décimètres depuis l’origine propre à chaque carte.
   Refuser une mise à jour incohérente avant toute modification. */
function fusionCarte(anc, nouv) {
  function convertir(q) {
    var ll = deprojeter(anc.o, q[0], q[1]);
    return projeter(nouv.o, ll[0], ll[1]);
  }
  function forme(l) { return aPlat(dePlat(l).map(convertir)); }
  if (dist2(projeter(nouv.o, anc.o[0], anc.o[1]), [0,0]) > 4000) return false;
  var commun = 0;
  if (anc.trous.some(function (tr, i) {
    var cible = trouCarte(nouv, i);
    if (!tr || !cible) return false;
    commun++;
    return dist2(convertir(centrePoly(dePlat(tr.g))), centrePoly(dePlat(cible.g))) > 80;
  })) return false;
  if (!commun && anc.trous.some(Boolean) && dist2(projeter(nouv.o, anc.o[0], anc.o[1]), [0,0]) > 1500) return false;
  anc.trous.forEach(function (tr, i) {
    if (!tr) return;
    var t = trouCarte(nouv, i), absent = !t;
    if (!t) {
      while (nouv.trous.length <= i) nouv.trous.push(null);
      t = nouv.trous[i] = { g: forme(tr.g), par: tr.par, l: null, b: [], e: [], f: [], d: [] };
      if (tr.est) t.est = 1;
    }
    if (!t.l && tr.l) t.l = forme(tr.l);
    ["b","e","f","d"].forEach(function (k) { if (!t[k].length && tr[k]) t[k] = tr[k].map(forme); });
    ["ap","ad"].forEach(function (k) {
      if (!tr[k]) return;
      t[k] = [];
      pointsAppris(tr[k]).forEach(function (q, j) { t[k].push.apply(t[k], aPlat([convertir(q)]).concat(tr[k][3*j+2])); });
    });
    if (tr.rel) {
      var pts = dePlat(tr.rel).map(convertir);
      poserReleve(nouv, i+1, pts[0], pts[1]);
    } else if (!tr.est && (t.est || absent)) {
      t.g = forme(tr.g); delete t.est;
      if (tr.app) t.app = tr.app;
    }
  });
  return true;
}
/* Un saut hors de portée d’une voiturette attend un second point concordant. */
function sautGPS(avant, fix) {
  if (!avant || !fix || fix.t - avant.t > 10000) return false;
  var q = projeter(avant.ll, fix.ll[0], fix.ll[1]);
  return dist2(q, [0,0]) > avant.pr + fix.pr + 10 + Math.max(0, fix.t - avant.t) * 0.012;
}

/* ---------- Précision du GPS ----------
   Points GPS bruts : [{ ll: [lat, lon], pr: précision en m, t: ms }].
   lisserGPS : la position affichée. À l'arrêt, les points des 6 dernières secondes qui s'accordent avec le dernier
   sont moyennés (pondérés par la précision) : le bruit baisse. En marche, les anciens points sont trop loin et seul
   le dernier compte. Un point beaucoup moins précis que les autres récents est ignoré.
   moyenneGPS : pour un relevé ou un coup, la moyenne des points, après avoir écarté les aberrants. */
/* Le timestamp du téléphone fait foi, y compris si un point est livré au réveil.
   Une précision absente ne doit jamais devenir une précision de 1 mètre. */
function lireFixGPS(p, maintenant, ageMax) {
  var c = p && p.coords, t = p && p.timestamp;
  if (!c || !carteNb(c.latitude) || !carteNb(c.longitude) || Math.abs(c.latitude) > 90 || Math.abs(c.longitude) > 180 ||
      !carteNb(c.accuracy) || c.accuracy <= 0 || !carteNb(t) || t > maintenant + 1000 || maintenant - t > ageMax) return null;
  var fix = { ll: [c.latitude, c.longitude], pr: Math.ceil(c.accuracy), t: Math.min(t, maintenant) };
  if (carteNb(c.speed) && c.speed >= 0) fix.vitesse = c.speed;
  return fix;
}

/* Deux extrémités annoncées à 5 m au plus. Ce filtre ne garantit pas
   l'erreur réelle, notamment en cas de biais commun aux échantillons. */
var GPS_PRECISION_COUP = 5;
function enMarcheGPS(hist) {
  if (!hist.length) return false;
  var fin = hist[hist.length-1];
  if (fin.vitesse >= 0.8) return true;
  /* Certains navigateurs ne donnent pas la vitesse. Une progression
     cohérente se distingue d'un nuage qui oscille autour de la balle. */
  var trajet = 0;
  for (var i = hist.length-2; i >= 0; i--) {
    var p = hist[i], dt = fin.t - p.t;
    if (dt > 4500) break;
    trajet += dist2(projeter(p.ll, hist[i+1].ll[0], hist[i+1].ll[1]), [0,0]);
    if (i === hist.length-2 || dt < 1000) continue;
    var net = dist2(projeter(fin.ll, p.ll[0], p.ll[1]), [0,0]);
    if (net >= 1.5 && net >= trajet * 0.86 && net > dt * 0.0008) return true;
  }
  return false;
}

/* Trois lectures consécutives, récentes, distinctes et concordantes.
   Un arrêt ou une perte de signal impose de reconstituer le groupe. */
function positionStableGPS(hist, now) {
  var l = [], fin = hist && hist[hist.length-1];
  if (!fin || now - fin.t > 2500 || fin.t > now) return null;
  for (var i = hist.length-1; i >= 0; i--) {
    var p = hist[i];
    if (now-p.t > 5000 || !carteNb(p.pr) || p.pr <= 0 || p.pr > GPS_PRECISION_COUP || p.vitesse >= 0.8) break;
    if (l.length && l[0].t - p.t < 500) continue;
    if (dist2(projeter(fin.ll, p.ll[0], p.ll[1]), [0,0]) > GPS_PRECISION_COUP) break;
    l.unshift(p);
  }
  if (l.length < 3 || fin.t - l[0].t < 1200 || enMarcheGPS(l)) return null;
  var m = moyenneGPS(l);
  if (m.n < 3 || dist2(projeter(m.ll, fin.ll[0], fin.ll[1]), [0,0]) > 3) return null;
  return { ll: m.ll, pr: Math.max.apply(null, l.map(function (p) { return p.pr; })), n: m.n, t: fin.t };
}

function lisserGPS(hist, maintenant) {
  var l = (hist || []).filter(function (x) { return maintenant - x.t <= 10000; });
  if (!l.length) return null;
  var best = Math.min.apply(null, l.map(function (x) { return x.pr; }));
  var der = l[l.length - 1];
  /* Saut de précision (passage sous les arbres, perte de satellites) : on garde le meilleur point récent. */
  if (der.pr > Math.max(15, best * 2.5)) {
    var bon = l.filter(function (x) { return x.pr <= best * 1.5; }).pop();
    if (bon && maintenant - bon.t <= 5000) der = bon;
  }
  var recents = l.filter(function (x) { return maintenant - x.t <= 6000 && x.pr <= Math.max(15, best * 2.5); }), garde = [der];
  if (recents.length >= 2 && !enMarcheGPS(recents)) {
    /* Immobile ou en marche ? On compare la moyenne des points anciens et celle des récents. */
    var moy = function (t) { var a = 0, b = 0; t.forEach(function (x) { a += x.ll[0]; b += x.ll[1]; }); return [a / t.length, b / t.length]; };
    var mi = recents.length >> 1, A = moy(recents.slice(0, Math.max(1, mi))), B = moy(recents.slice(Math.max(1, mi)));
    if (dist2(projeter(A, B[0], B[1]), [0, 0]) <= Math.max(3, best)) {
      var m = moy(recents);
      garde = recents.filter(function (x) { return dist2(projeter(m, x.ll[0], x.ll[1]), [0, 0]) <= Math.max(4, 2 * x.pr); });
      if (!garde.length) garde = [der];
    }
  }
  var w = 0, la = 0, lo = 0, mp = Infinity;
  garde.forEach(function (x) { var k = 1 / (x.pr * x.pr); w += k; la += x.ll[0] * k; lo += x.ll[1] * k; mp = Math.min(mp, x.pr); });
  return { ll: [la / w, lo / w], pr: Math.max(3, Math.round(mp / Math.sqrt(garde.length))), n: garde.length, t: der.t };
}
function moyenneGPS(pts) {
  if (!pts || !pts.length) return null;
  var best = Math.min.apply(null, pts.map(function (x) { return x.pr; }));
  var l = pts.filter(function (x) { return x.pr <= Math.max(best * 1.5, best + 3); });
  /* Écarter les points loin de la médiane (reflets sur les arbres, bâtiments). */
  if (l.length >= 3) {
    var m = [mediane(l.map(function (x) { return x.ll[0]; })), mediane(l.map(function (x) { return x.ll[1]; }))];
    var proches = l.filter(function (x) { return dist2(projeter(m, x.ll[0], x.ll[1]), [0, 0]) <= Math.max(4, 2 * x.pr); });
    if (proches.length >= 2) l = proches;
  }
  var w = 0, la = 0, lo = 0;
  l.forEach(function (x) { var k = 1 / (x.pr * x.pr); w += k; la += x.ll[0] * k; lo += x.ll[1] * k; });
  return { ll: [Math.round(la / w * 1e6) / 1e6, Math.round(lo / w * 1e6) / 1e6], pr: Math.max(3, Math.round(best / Math.sqrt(l.length))), n: l.length };
}

/* ---------- Depuis la balle : dangers devant, cône de dispersion ----------
   pos : la balle ; cible : où le joueur vise (milieu du green ou point touché). Repère local en mètres, nord en haut. */
/* Rejouer les distances de vol avec leurs écarts latéraux signés.
   Les résultats décrivent les coups projetés, sans modéliser le roulement. */
/* Points géographiques des coups. Garder les coordonnées absolues pour
   pouvoir rejouer la partie même si l'origine de la carte a changé. */
function coordGolf(q) {
  return Array.isArray(q) && q.length === 2 && carteNb(q[0]) && carteNb(q[1]) &&
    Math.abs(q[0]) <= 90 && Math.abs(q[1]) <= 180;
}
function segmentGolf(c, origine) {
  if (!c || !Array.isArray(c.g) || c.g.length !== 4 || !coordGolf(origine)) return null;
  var a = c.g.slice(0,2), b = c.g.slice(2);
  if (!coordGolf(a) || !coordGolf(b)) return null;
  var dep = projeter(origine,a[0],a[1]), fin = projeter(origine,b[0],b[1]);
  var d = dist2(dep,fin);
  if (d < 0.5 || d > 401) return null;
  return { dep: dep, fin: fin, d: Math.round(d) };
}
/* Estimation de l'écart à la droite réellement visée. Aucun axe supposé
   vers le drapeau si la cible n'a pas été choisie. */
function pointTotalGPS(c) {
  if (!c || c.source !== "gps" || c.distanceType !== "total" || c.x || c.dm ||
      !carteNb(c.d) || c.d < 1 || c.d > 400 || !Array.isArray(c.g)) return null;
  var o = c.g.slice(0,2), s = segmentGolf(c,o);
  if (!s || Math.abs(c.d-s.d) > 2) return null;
  var marge = c.precGPS ? c.precGPS[0] + c.precGPS[1] : 0;
  if (c.d <= marge) return null;
  var r = { d:c.d, l:null };
  if (carteNb(c.l)) {
    if (Math.abs(c.l) <= Math.min(60,c.d)) r.l = c.l;
  } else if (coordGolf(c.butGPS) && marge && c.d >= 3*marge) {
    var q = projeter(o,c.butGPS[0],c.butGPS[1]), a = axeTir(s.dep,q);
    var av = s.fin[0]*a.u[0]+s.fin[1]*a.u[1];
    if (a.L >= 25 && a.L <= 500 && av > 0) r.l = Math.round(s.fin[0]*a.d[0]+s.fin[1]*a.d[1]);
  }
  return r;
}
/* Intersections du rayon de visée avec les polygones, en mètres.
   Chaque traversée est distincte, y compris pour un obstacle concave. */
function traverseesGPS(pos, cible, tr) {
  if (!pos || !cible || !tr || dist2(pos,cible) < 1) return [];
  var a = axeTir(pos,cible), liste = [];
  ["e","b"].forEach(function (k) {
    (tr[k] || []).forEach(function (l) {
      var p = dePlat(l).map(function (q) {
        var x = q[0]-pos[0], y = q[1]-pos[1];
        return [x*a.u[0]+y*a.u[1],x*a.d[0]+y*a.d[1]];
      });
      var abscisses = [];
      p.forEach(function (v,i) {
        var w = p[(i+1)%p.length];
        if ((v[1]>0)!==(w[1]>0)) abscisses.push(v[0]-v[1]*(w[0]-v[0])/(w[1]-v[1]));
      });
      abscisses.sort(function(x,y){return x-y;});
      for (var i=0; i+1<abscisses.length; i+=2) {
        var debut = Math.max(0,abscisses[i]), fin = abscisses[i+1];
        if (fin-debut < 0.1 || debut > 400) continue;
        liste.push({ nom:k==="e"?"Eau":"Bunker", debut:Math.floor(debut), fin:Math.ceil(fin), surCible:a.L>=debut && a.L<=fin });
      }
    });
  });
  return liste.sort(function(x,y){return x.debut-y.debut;});
}
function tracesGolf(coups, origine, tr) {
  var centre = tr && centrePoly(dePlat(tr.g)), liste = [];
  (coups || []).forEach(function(c,i) {
    var s = segmentGolf(c,origine);
    if (!s || (centre && (dist2(s.fin,centre)>1200 || dist2(s.dep,centre)>1200))) return;
    s.club = c.c; s.numero = i+1; s.prec = c.precGPS || null;
    if (coordGolf(c.butGPS)) {
      var q = projeter(origine,c.butGPS[0],c.butGPS[1]);
      if (dist2(q,s.dep) <= 500) s.but = q;
    }
    liste.push(s);
  });
  return liste;
}

function volUtilisable(c) {
  return !!c && !c.dm && c.source !== "gps" && c.distanceType === "carry" &&
    carteNb(c.d) && c.d > 0 && c.d <= 400 && carteNb(c.l) && Math.abs(c.l) <= Math.min(60, c.d);
}
function bilanVisee(pos, cible, tr, points) {
  if (!pos || !cible || !tr || dist2(pos,cible) < 25 || points.length < 10) return null;
  var eau = (tr.e || []).map(dePlat), sable = (tr.b || []).map(dePlat), pistes = (tr.f || []).map(dePlat);
  var green = dePlat(tr.g), axe = axeTir(pos, cible);
  function dedans(q, formes) { return formes.some(function (p) { return pointDansPoly(q, p); }); }
  function zone(q) {
    if (dedans(q,eau)) return "eau";
    if (dedans(q,sable)) return "sable";
    if (!tr.est && pointDansPoly(q,green)) return "green";
    return dedans(q,pistes) ? "piste" : "autre";
  }
  function simuler(ecart) {
    var but = [cible[0]+axe.d[0]*ecart, cible[1]+axe.d[1]*ecart], a = axeTir(pos,but);
    var r = { n: points.length, eau: 0, sable: 0, green: 0, piste: 0, autre: 0,
      q: but, ecart: ecart, eauConnue: !!eau.length, sableConnu: !!sable.length };
    points.forEach(function (p) {
      var avance = Math.sqrt(Math.max(0, p.d*p.d - p.l*p.l));
      var atterri = [pos[0]+a.u[0]*avance+a.d[0]*p.l, pos[1]+a.u[1]*avance+a.d[1]*p.l];
      r[zone(atterri)]++;
    });
    r.danger = r.eau+r.sable;
    r.jouable = r.green+r.piste;
    return r;
  }
  var base = simuler(0), meilleur = base;
  if (!base.danger || (!pistes.length && tr.est)) return base;
  /* Préférer le plus petit décalage à gain égal. Ne jamais troquer
     du bunker contre de l'eau ni viser une zone inconnue. */
  for (var m = 2; m <= Math.min(20, axe.L*0.2); m += 2) {
    [-m,m].forEach(function (dx) {
      var r = simuler(dx);
      if (r.danger >= base.danger || r.eau > base.eau || r.green < base.green ||
          r.jouable <= base.jouable || ["piste","green"].indexOf(zone(r.q)) < 0) return;
      if (r.danger + r.eau < meilleur.danger + meilleur.eau ||
          (r.danger + r.eau === meilleur.danger + meilleur.eau && r.jouable > meilleur.jouable)) meilleur = r;
    });
  }
  if (meilleur !== base) base.conseil = meilleur;
  return base;
}

function axeTir(pos, cible) {
  var ax = cible[0] - pos[0], ay = cible[1] - pos[1], L = Math.sqrt(ax * ax + ay * ay) || 1;
  return { u: [ax / L, ay / L], d: [ay / L, -ax / L], L: L };   /* u : vers la cible ; d : vers la droite */
}
/* Bunkers et eau devant la balle (à moins de 45° de l'axe, à moins de 350 m) : distance pour les atteindre, pour les passer. */
function dangersDepuis(pos, cible, trou) {
  if (!pos || !cible || !trou) return [];
  var A = axeTir(pos, cible), out = [];
  [["b", "Bunker"], ["e", "Eau"]].forEach(function (k) {
    (trou[k[0]] || []).forEach(function (f) {
      var p = dePlat(f); if (p.length < 3) return;
      var c = centrePoly(p), dx = c[0] - pos[0], dy = c[1] - pos[1];
      var av = dx * A.u[0] + dy * A.u[1], lat = dx * A.d[0] + dy * A.d[1];
      var dedans = pointDansPoly(pos, p);
      if (!dedans && (av <= 0 || Math.abs(lat) > av)) return;
      var at = dedans ? 0 : Math.round(distLigne(pos, p, true)), pa = 0;
      p.forEach(function (q) { pa = Math.max(pa, dist2(pos, q)); });
      if (at > 350) return;
      out.push({ nom: k[1], cote: Math.abs(lat) < 8 ? "dans l'axe" : lat > 0 ? "à droite" : "à gauche", atteindre: at, passer: Math.round(pa) });
    });
  });
  return out.sort(function (a, b) { return a.atteindre - b.atteindre; }).slice(0, 5);
}
/* Cône de dispersion d'un club : e = { d, cx, rx, ry } (distance médiane, biais à droite, demi-largeur, demi-profondeur). */
function coneTir(pos, cible, e) {
  if (!pos || !cible || !e || !(e.d > 0)) return null;
  var A = axeTir(pos, cible), cx = e.cx || 0;
  var c = [pos[0] + A.u[0] * e.d + A.d[0] * cx, pos[1] + A.u[1] * e.d + A.d[1] * cx], pts = [];
  for (var i = 0; i < 24; i++) {
    var t = 2 * Math.PI * i / 24, a = e.rx * Math.cos(t), b = e.ry * Math.sin(t);
    pts.push([c[0] + A.d[0] * a + A.u[0] * b, c[1] + A.d[1] * a + A.u[1] * b]);
  }
  return { c: c, pts: pts, gauche: [c[0] - A.d[0] * e.rx, c[1] - A.d[1] * e.rx], droite: [c[0] + A.d[0] * e.rx, c[1] + A.d[1] * e.rx],
    court: Math.round(e.d - e.ry), long: Math.round(e.d + e.ry), reste: Math.round(A.L - e.d) };
}

/* ---------- Apprentissage au fil des parties ----------
   Fin de trou : le joueur est au drapeau du jour. Les drapeaux changent de place sur le green d'une partie à l'autre :
   leur nuage dessine le green. Premier coup du trou : le joueur est au départ.
   Points gardés en décimètres avec le numéro du jour : [x, y, jour, x, y, jour…]. */
var CARTE_APPRIS = { jours: 5, joursDepart: 3, max: 60, rayon: 30 };
function joursDistincts(l) { var v = {}, n = 0; for (var i = 2; i < (l || []).length; i += 3) if (!v[l[i]]) { v[l[i]] = true; n++; } return n; }
function pointsAppris(l) { var r = []; for (var i = 0; i + 2 < (l || []).length; i += 3) r.push([l[i] / 10, l[i + 1] / 10]); return r; }
function mediane(v) { var s = v.slice().sort(function (a, b) { return a - b; }), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
function ajouterPoint(l, q, jour, max) {
  var r = (l || []).concat([Math.round(q[0] * 10), Math.round(q[1] * 10), jour]);
  return r.length > max * 3 ? r.slice(r.length - max * 3) : r;
}
/* Ellipse du nuage de points : centre médian, axes principaux, demi-axes = 2 écarts-types + 4 m (bornés). */
function ellipseNuage(pts) {
  var c = [mediane(pts.map(function (q) { return q[0]; })), mediane(pts.map(function (q) { return q[1]; }))];
  var l = pts.filter(function (q) { return dist2(q, c) <= CARTE_APPRIS.rayon; });
  if (l.length < 3) return null;
  var sxx = 0, syy = 0, sxy = 0;
  l.forEach(function (q) { var dx = q[0] - c[0], dy = q[1] - c[1]; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; });
  sxx /= l.length; syy /= l.length; sxy /= l.length;
  var tr = sxx + syy, det = sxx * syy - sxy * sxy, dl = Math.sqrt(Math.max(0, tr * tr / 4 - det));
  var l1 = tr / 2 + dl, l2 = Math.max(0, tr / 2 - dl), ang = Math.atan2(l1 - sxx, sxy || 1e-9);
  if (Math.abs(sxy) < 1e-9) ang = sxx >= syy ? 0 : Math.PI / 2;
  var a = Math.max(9, Math.min(22, 2 * Math.sqrt(l1) + 4)), b = Math.max(8, Math.min(20, 2 * Math.sqrt(l2) + 4)), out = [];
  for (var i = 0; i < 16; i++) {
    var t = 2 * Math.PI * i / 16, x = a * Math.cos(t), y = b * Math.sin(t);
    out.push([c[0] + x * Math.cos(ang) - y * Math.sin(ang), c[1] + x * Math.sin(ang) + y * Math.cos(ang)]);
  }
  return { c: c, pts: out, n: l.length };
}
/* Point pris en fin de trou (q en mètres). Rend "appris" quand le green estimé vient d'être remplacé, "note" s'il est
   gardé, null s'il est écarté (trop loin du green, green relevé ou dessiné sur OpenStreetMap). */
function noterFinTrou(carte, h, q, jour) {
  var t = trouCarte(carte, h);
  if (!t || t.rel || !(t.est || t.app) || dist2(q, centrePoly(dePlat(t.g))) > CARTE_APPRIS.rayon) return null;
  t.ap = ajouterPoint(t.ap, q, jour, CARTE_APPRIS.max);
  var nj = joursDistincts(t.ap);
  if (nj < CARTE_APPRIS.jours) return "note";
  var e = ellipseNuage(pointsAppris(t.ap));
  if (!e) return "note";
  var neuf = !t.app;
  t.g = aPlat(e.pts); t.app = nj; delete t.est;
  return neuf ? "appris" : "note";
}
/* Position au premier coup du trou : après 3 parties, le départ appris remplace le début du tracé. */
function noterDepart(carte, h, q, jour) {
  var t = trouCarte(carte, h); if (!t) return null;
  var c = centrePoly(dePlat(t.g)), l = t.l ? dePlat(t.l) : null, dc = dist2(q, c);
  if (dc < 60 || dc > 650 || (l && dist2(q, l[0]) > 120)) return null;
  t.ad = ajouterPoint(t.ad, q, jour, 30);
  if (joursDistincts(t.ad) < CARTE_APPRIS.joursDepart) return "note";
  var p = pointsAppris(t.ad), dep = [mediane(p.map(function (x) { return x[0]; })), mediane(p.map(function (x) { return x[1]; }))];
  if (l) { l[0] = dep; t.l = aPlat(l); } else t.l = aPlat([dep, c]);
  return "depart";
}

/* ---------- Distances ----------
   Depuis la position pos (mètres), dans l'axe qui mène au milieu du green :
   l'entrée est le premier bord croisé, le fond le dernier. */
function distancesGreen(pos, poly) {
  if (!pos || !poly || poly.length < 3) return null;
  var c = centrePoly(poly), dx = c[0] - pos[0], dy = c[1] - pos[1], dm = Math.sqrt(dx * dx + dy * dy);
  var dedans = pointDansPoly(pos, poly);
  if (dm < 0.5) return { entree: 0, milieu: 0, fond: 0, sur: true };
  var ux = dx / dm, uy = dy / dm, ts = [];
  for (var i = 0; i < poly.length; i++) {
    var a = poly[i], b = poly[(i + 1) % poly.length], ex = b[0] - a[0], ey = b[1] - a[1], den = ux * ey - uy * ex;
    if (Math.abs(den) < 1e-12) continue;
    var wx = a[0] - pos[0], wy = a[1] - pos[1], t = (wx * ey - wy * ex) / den, s = (wx * uy - wy * ux) / den;
    if (s >= -1e-9 && s <= 1 + 1e-9 && t > -1e-6) ts.push(t);
  }
  if (!ts.length) return { entree: Math.round(dm), milieu: Math.round(dm), fond: Math.round(dm), sur: dedans };
  var mn = dedans ? 0 : Math.min.apply(null, ts), mx = Math.max.apply(null, ts);
  return { entree: Math.round(mn), milieu: Math.round(Math.max(mn, Math.min(mx, dm))), fond: Math.round(mx), sur: dedans };
}
function trouCarte(carte, i) { var t = carte && carte.trous ? carte.trous[i] : null; return t && t.g && t.g.length >= 6 ? t : null; }
function distancesTrou(carte, i, pos) { var t = trouCarte(carte, i); return t && pos ? distancesGreen(pos, dePlat(t.g)) : null; }
function longueurTrouCarte(carte, i) {
  var t = trouCarte(carte, i); if (!t || !t.l) return null;
  var l = dePlat(t.l);
  return Math.round(longueurLigne(l.slice(0, -1).concat([centrePoly(dePlat(t.g))])));
}

/* ---------- Vue d'un trou : repère tourné, le jeu vers le haut ----------
   Rend { cx, cy, cos, sin } ; versVue donne [X vers la droite, Y vers l'avant] en mètres. */
function repereTrou(t, pos) {
  var g = dePlat(t.g), c = centrePoly(g), l = t.l ? dePlat(t.l) : null;
  var dep = l && l.length ? l[0] : (pos && dist2(pos, c) > 15 ? pos : [c[0], c[1] - 100]);
  var ang = Math.atan2(c[1] - dep[1], c[0] - dep[0]), rot = Math.PI / 2 - ang;
  return { cx: c[0], cy: c[1], cos: Math.cos(rot), sin: Math.sin(rot) };
}
function versVue(r, q) { var x = q[0] - r.cx, y = q[1] - r.cy; return [x * r.cos - y * r.sin, x * r.sin + y * r.cos]; }
function depuisVue(r, q) { return [q[0] * r.cos + q[1] * r.sin + r.cx, -q[0] * r.sin + q[1] * r.cos + r.cy]; }

/* Même échelle pour la photo, les formes et les gestes. Marges en pixels pour les repères. */
function cadreGPS(pts, largeur, hauteur) {
  var x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  pts.forEach(function (q) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); });
  var k = Math.min(Math.max(1, largeur - 96) / Math.max(50, x1 - x0), Math.max(1, hauteur - 98) / Math.max(55, y1 - y0));
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, k: k };
}
function cibleGPS(vue, px, py) {
  var q = depuisVue(vue.rep, [vue.cxv + (px - vue.W / 2) / vue.k, vue.cyv - (py - vue.H / 2) / vue.k]);
  return q.map(function (n) { return Math.round(n * 10) / 10; });
}

/* ---------- Recherche d'un golf sur OpenStreetMap (requêtes Overpass) ---------- */
function motsNom(nom) {
  return String(nom || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim().split(" ")
    .filter(function (m) { return m && CARTE_MOTS_VIDES.indexOf(m) < 0; });
}
/* Motif insensible aux accents : chaque voyelle accepte ses variantes accentuées. */
function motifNom(nom) {
  var mots = motsNom(nom);
  if (!mots.length || mots.join("").length < 3) return null;
  return mots.map(function (m) { return m.split("").map(function (ch) { return CARTE_ACCENTS[ch] ? "(" + CARTE_ACCENTS[ch] + ")" : ch; }).join(""); }).join(".*");
}
function requeteNom(nom) {
  var m = motifNom(nom);
  return m ? '[out:json][timeout:25];nwr["leisure"="golf_course"]["name"~"' + m + '",i](' + CARTE_FRANCE.join(",") + ');out tags bb 20;' : null;
}
function requeteAutour(lat, lon) {
  return '[out:json][timeout:25];nwr["leisure"="golf_course"](around:8000,' + lat.toFixed(5) + ',' + lon.toFixed(5) + ');out tags bb 20;';
}
function requeteGolf(b) {
  var m = 0.0012, bb = [(b[0] - m).toFixed(5), (b[1] - m).toFixed(5), (b[2] + m).toFixed(5), (b[3] + m).toFixed(5)].join(",");
  return '[out:json][timeout:60];(nwr["golf"](' + bb + ');way["natural"="water"](' + bb + ');relation["natural"="water"](' + bb + '););out body geom;';
}
/* Golfs d'une réponse de recherche : nom et bornes [sud, ouest, nord, est]. */
/* Recherche par nom ou autour d'un point : Nominatim, le moteur de recherche d'OpenStreetMap. */
var CARTE_NOMINATIM = "https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=10&accept-language=fr";
function urlRechercheGolf(nom, sansGolf) {
  if (!motifNom(nom)) return null;
  var q = String(nom).trim().slice(0, 60);
  if (!sansGolf && !/golf/i.test(q)) q = "golf " + q;
  return CARTE_NOMINATIM + "&q=" + encodeURIComponent(q);
}
function urlGolfsAutour(lat, lon) {
  var b = [(lon - 0.12).toFixed(4), (lat + 0.08).toFixed(4), (lon + 0.12).toFixed(4), (lat - 0.08).toFixed(4)];
  return CARTE_NOMINATIM + "&bounded=1&viewbox=" + b.join(",") + "&q=golf";
}
function lireNominatim(liste, pres) {
  var out = [], vus = {};
  (Array.isArray(liste) ? liste : []).forEach(function (e) {
    if (!e || (e.category || e["class"]) !== "leisure" || e.type !== "golf_course" || !Array.isArray(e.boundingbox)) return;
    var bb = e.boundingbox.map(Number), b = [bb[0], bb[2], bb[1], bb[3]];
    if (!b.every(carteNb) || b[2] < b[0] || b[3] < b[1] || b[2] - b[0] > 0.2 || b[3] - b[1] > 0.3) return;
    var nom = typeof e.name === "string" && e.name.trim() ? e.name.trim().slice(0, 60) : typeof e.display_name === "string" ? e.display_name.split(",")[0].trim().slice(0, 60) : "";
    nom = nom || "Golf sans nom";
    var cle = nom + "|" + b[0].toFixed(2) + "|" + b[1].toFixed(2);
    if (vus[cle]) return; vus[cle] = true;
    var ad = e.address && typeof e.address === "object" ? e.address : {};
    var ville = ad.village || ad.town || ad.city || ad.municipality || ad.hamlet || "", dep = ad.county || ad.state || "";
    var lieu = [ville, dep && dep !== ville ? dep : ""].filter(Boolean).join(", ").slice(0, 60);
    out.push({ nom: nom, bornes: b, c: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], lieu: lieu });
  });
  if (pres) {
    var o = [pres[0], pres[1]];
    out.sort(function (x, y) { return dist2(projeter(o, x.c[0], x.c[1]), [0, 0]) - dist2(projeter(o, y.c[0], y.c[1]), [0, 0]); });
  }
  return out;
}
/* Données du golf : l'API d'OpenStreetMap, tout ce qui est dans le rectangle du golf (avec une marge). */
function urlCarteOSM(b) {
  var m = 0.0012;
  return "https://api.openstreetmap.org/api/0.6/map.json?bbox=" + [b[1] - m, b[0] - m, b[3] + m, b[2] + m].map(function (v) { return v.toFixed(6); }).join(",");
}
function lireGolfs(data) {
  var out = [], vus = {};
  ((data && data.elements) || []).forEach(function (e) {
    if (!e || !e.tags || e.tags.leisure !== "golf_course") return;
    var b = e.bounds && carteNb(e.bounds.minlat) ? [e.bounds.minlat, e.bounds.minlon, e.bounds.maxlat, e.bounds.maxlon]
      : carteNb(e.lat) && carteNb(e.lon) ? [e.lat - 0.008, e.lon - 0.012, e.lat + 0.008, e.lon + 0.012] : null;
    if (!b || b[2] - b[0] > 0.2 || b[3] - b[1] > 0.3) return;
    var nom = typeof e.tags.name === "string" && e.tags.name.trim() ? e.tags.name.trim().slice(0, 60) : "Golf sans nom";
    var cle = nom + "|" + b[0].toFixed(2) + "|" + b[1].toFixed(2);
    if (vus[cle]) return; vus[cle] = true;
    out.push({ nom: nom, bornes: b, c: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], lieu: e.tags["addr:city"] || e.tags["addr:postcode"] || "" });
  });
  return out;
}

/* ---------- Photos aériennes de l'IGN (orthophotos, Licence ouverte) ----------
   Tuiles de 256 px en projection Web Mercator. Sur la taille d'un trou, chaque tuile se pose
   comme un rectangle dans le repère local en mètres. */
var CARTE_IGN = "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM";
function tuileXY(lat, lon, z) {
  var n = Math.pow(2, z), r = lat * Math.PI / 180;
  return [(lon + 180) / 360 * n, (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n];
}
function tuileLL(x, y, z) {
  var n = Math.pow(2, z), m = Math.PI - 2 * Math.PI * y / n;
  return [180 / Math.PI * Math.atan(0.5 * (Math.exp(m) - Math.exp(-m))), x / n * 360 - 180];
}
function urlTuile(z, x, y) { return CARTE_IGN + "&TILEMATRIX=" + z + "&TILEROW=" + y + "&TILECOL=" + x; }
function photoPossible(o) { return !!o && o[0] >= CARTE_FRANCE[0] && o[0] <= CARTE_FRANCE[2] && o[1] >= CARTE_FRANCE[1] && o[1] <= CARTE_FRANCE[3]; }
/* Niveau de zoom : assez fin pour pxParM pixels d'écran par mètre (écran à haute densité compris). */
function zoomPhoto(o, pxParM) {
  var z = Math.ceil(Math.log(156543.03 * Math.cos(o[0] * Math.PI / 180) * pxParM * 2) / Math.LN2);
  return Math.max(14, Math.min(19, z));
}
/* Tuiles qui couvrent les points (mètres, repère de la carte d'origine o) : [{ z, x, y, url, x0, y0, x1, y1 }].
   Au-delà de max tuiles, le zoom baisse d'un cran. */
function tuilesPour(o, pts, z, max) {
  max = max || 40;
  for (; z >= 12; z--) {
    var xs = [], ys = [];
    pts.forEach(function (q) { var ll = deprojeter(o, q[0], q[1]), t = tuileXY(ll[0], ll[1], z); xs.push(t[0]); ys.push(t[1]); });
    var ax = Math.floor(Math.min.apply(null, xs)), bx = Math.floor(Math.max.apply(null, xs)), ay = Math.floor(Math.min.apply(null, ys)), by = Math.floor(Math.max.apply(null, ys));
    if ((bx - ax + 1) * (by - ay + 1) > max) continue;
    var out = [];
    for (var x = ax; x <= bx; x++) for (var y = ay; y <= by; y++) {
      var no = tuileLL(x, y, z), se = tuileLL(x + 1, y + 1, z), a = projeter(o, no[0], no[1]), b = projeter(o, se[0], se[1]);
      out.push({ z: z, x: x, y: y, url: urlTuile(z, x, y), x0: a[0], y1: a[1], x1: b[0], y0: b[1] });
    }
    return out;
  }
  return [];
}
/* Tuiles d'un parcours entier, pour jouer sans réseau : chaque trou au zoom 18, la vue d'ensemble au zoom 16. */
function tuilesParcours(carte) {
  var vus = {}, out = [], ajouter = function (l) { l.forEach(function (t) { if (!vus[t.url]) { vus[t.url] = true; out.push(t.url); } }); }, tous = [];
  (carte.trous || []).concat(carte.libres || []).forEach(function (t) {
    if (!t || !t.g) return;
    var pts = dePlat(t.g).concat(t.l ? dePlat(t.l) : []), c = centrePoly(dePlat(t.g)), x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    if (!t.l) pts.push([c[0] - 160, c[1] - 160], [c[0] + 160, c[1] + 160]);
    pts.forEach(function (q) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); });
    var cadre = [[x0 - 40, y0 - 40], [x1 + 40, y1 + 40]];
    tous = tous.concat(cadre);
    ajouter(tuilesPour(carte.o, cadre, 18, 60));
  });
  if (tous.length) ajouter(tuilesPour(carte.o, tous, 16, 60));
  return out.slice(0, 1500);
}

/* ---------- Contrôle d'une carte lue dans le stockage ---------- */
function assainirForme(l, min) {
  if (!Array.isArray(l) || l.length < (min || 6) || l.length > 4000 || l.length % 2) return null;
  for (var i = 0; i < l.length; i++) if (!carteNb(l[i]) || Math.abs(l[i]) > 200000) return null;
  return l.map(Math.round);
}
function assainirPoints(l, max) {
  if (!Array.isArray(l) || !l.length || l.length % 3 || l.length > max * 3) return null;
  for (var i = 0; i < l.length; i++) if (!carteNb(l[i]) || Math.abs(l[i]) > 200000) return null;
  return l.map(Math.round);
}
function assainirCarte(c) {
  if (!c || typeof c !== "object" || !Array.isArray(c.o) || !carteNb(c.o[0]) || !carteNb(c.o[1]) || Math.abs(c.o[0]) > 90 || Math.abs(c.o[1]) > 180) return null;
  var formes = function (l) { return (Array.isArray(l) ? l : []).map(function (f) { return assainirForme(f); }).filter(Boolean).slice(0, 40); };
  var r = { src: ["osm", "fichier", "releve"].indexOf(c.src) >= 0 ? c.src : "osm", nom: typeof c.nom === "string" ? c.nom.slice(0, 60) : "",
    maj: typeof c.maj === "string" ? c.maj.slice(0, 30) : null, o: [c.o[0], c.o[1]], trous: [], libres: [] };
  (Array.isArray(c.libres) ? c.libres : []).slice(0, 30).forEach(function (x) {
    var g = x && typeof x === "object" ? assainirForme(x.g) : null;
    if (g) { var lb = { g: g, b: formes(x.b), e: formes(x.e), f: formes(x.f), d: formes(x.d) }; if (x.est) lb.est = 1; r.libres.push(lb); }
  });
  (Array.isArray(c.trous) ? c.trous : []).slice(0, CARTE_MAX_TROUS).forEach(function (t) {
    var g = t && typeof t === "object" ? assainirForme(t.g) : null;
    if (!g) { r.trous.push(null); return; }
    var x = { g: g, l: assainirForme(t.l, 4), par: t.par >= 3 && t.par <= 6 ? t.par : 0, b: formes(t.b), e: formes(t.e), f: formes(t.f), d: formes(t.d) };
    var rel = assainirForme(t.rel, 4); if (rel && rel.length === 4) x.rel = rel; else if (t.est) x.est = 1;
    var ap = assainirPoints(t.ap, CARTE_APPRIS.max), ad = assainirPoints(t.ad, 30);
    if (ap) x.ap = ap; if (ad) x.ad = ad;
    if (!x.rel && !x.est && t.app >= 1 && t.app <= 999) x.app = Math.round(t.app);
    r.trous.push(x);
  });
  return r;
}

if (typeof module !== "undefined") {
  module.exports = { GPS_PRECISION_COUP, coordGolf, segmentGolf, tracesGolf, pointTotalGPS, traverseesGPS, volUtilisable, bilanVisee, positionStableGPS, fusionCarte, sautGPS, procheTrace, projeter, deprojeter, dist2, centrePoly, airePoly, pointDansPoly, distSegment, distLigne, longueurLigne, simplifier, aPlat, dePlat, anneaux, lireOSM, genreOSM,
    construireCarte, numeroterGreen, greenReleve, carteVide, poserReleve, distancesGreen, trouCarte, distancesTrou, longueurTrouCarte, repereTrou, versVue, depuisVue, cadreGPS, cibleGPS,
    motsNom, motifNom, requeteNom, requeteAutour, requeteGolf, lireGolfs, assainirForme, assainirCarte, CARTE_MAX_TROUS,
    greenEstime, urlRechercheGolf, urlGolfsAutour, lireNominatim, urlCarteOSM, tuileXY, tuileLL, urlTuile, photoPossible, zoomPhoto, tuilesPour, tuilesParcours, noterFinTrou, noterDepart, ellipseNuage, joursDistincts, CARTE_APPRIS, axeTir, dangersDepuis, coneTir, lireFixGPS, lisserGPS, moyenneGPS };
}
