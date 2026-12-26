  /* ============================================================
     OUTILS : contrôle des données, carnet de distances, coups gagnés
     ============================================================ */
  function objet(v) { return v && typeof v === "object" && !Array.isArray(v) ? v : {}; }
  /* Un trou : quatre réponses, puis score, par et réponses détaillées (voir le moteur).
     Les parties d'avant la carte de score n'ont que les quatre premières valeurs ; celles notées avec le pavé
     en ont onze : le premier putt y suit l'échelle en cinq rangs, puis viennent les erreurs évitables et le bunker. */
  function assainirTrou(tr) {
    if (!Array.isArray(tr) || (tr.length !== 4 && tr.length !== 9 && tr.length !== 11 && tr.length !== 12)) return null;
    var j = entier(tr[0], 0, 1, null), g = entier(tr[1], 0, 1, null), p = entier(tr[2], 0, 5, null), x = entier(tr[3], 0, 3, null);
    if (j == null || g == null || p == null || x == null) return null;
    var par = entier(tr[5], 3, 5, 0), sc = par ? entier(tr[4], 1, 15, 0) : 0, onze = tr.length >= 11;
    if (sc) sc = Math.max(sc, scoreMini(p, x));
    var v = [j, g, p, x, sc, par, j ? 0 : entier(tr[6], 0, 3, 0), par === 3 ? 0 : entier(tr[7], 0, 4, 0), p ? entier(tr[8], 0, onze ? 5 : 4, 0) : 0];
    if (onze) v.push(entier(tr[9], 0, 7, 0) & (EVIT_DOUBLE | EVIT_PUTT3), entier(tr[10], 0, 2, 0));
    /* Douzième case (P08), seulement quand elle a servi : le premier putt a laissé un second putt difficile. */
    if (tr.length === 12) v.push(p >= 2 ? entier(tr[11], 0, 1, 0) : 0);
    return v;
  }
  /* Un trou noté avant le pavé, repris dans le pavé : onze cases ; seul un premier putt de moins d'un mètre garde son rang. */
  function trouOnze(v) {
    if (!v || v.length >= 11) return v;
    var r = v.slice(0, 9); while (r.length < 9) r.push(0);
    if (r[8] !== 1) r[8] = 0;
    return r.concat([0, 0]);
  }
  function texteCourt(v, max) { return (typeof v === "string" ? v : "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max); }
  function assainirParcours(l) {
    var vus = {};
    return liste(l).map(function (pc) {
      if (!pc || typeof pc !== "object" || !jeton(pc.id) || !/^p\d{1,6}$/.test(pc.id) || vus[pc.id]) return null;
      var pars = liste(pc.pars);
      if (pars.length !== 9 && pars.length !== 18) return null;
      vus[pc.id] = true;
      var lg = liste(pc.longueurs), dz = liste(pc.dangers), gr = liste(pc.greens);
      return { id: pc.id, nom: texteCourt(pc.nom, 40) || "Parcours", pars: pars.map(function (v) { return entier(v, 3, 5, 0); }),
        longueurs: pars.map(function (v, i) { return entier(lg[i], 40, 700, 0); }),
        dangers: pars.map(function (v, i) { return assainirDangers(dz[i]); }),
        greens: pars.map(function (v, i) { return a(GREENS, gr[i]) ? gr[i] : "m"; }),
        sss: null, slope: null, reps: assainirReps(pc), hcp: assainirHcp(pc.hcp, pars.length) };
    }).filter(Boolean).map(function (pc) {
      /* SSS et slope du parcours : ceux du premier repère (anciens calculs). */
      if (pc.reps.length) { pc.sss = pc.reps[0].sss; pc.slope = pc.reps[0].slope; }
      return pc;
    }).slice(0, 20);
  }
  /* Repères : nom, SSS et slope (valeurs 18 trous). Un ancien parcours garde son SSS et son slope comme premier repère. */
  function assainirReps(pc) {
    var l = liste(pc.reps).map(function (r) {
      if (!r || typeof r !== "object") return null;
      var sss = nombre(r.sss) && r.sss >= 50 && r.sss <= 85 ? Math.round(r.sss * 10) / 10 : null, slope = entier(r.slope, 55, 155, null);
      return sss || slope ? { n: texteCourt(r.n, 30), sss: sss, slope: slope } : null;
    }).filter(Boolean).slice(0, 8);
    if (!l.length && ((nombre(pc.sss) && pc.sss >= 50 && pc.sss <= 85) || entier(pc.slope, 55, 155, null))) l.push({ n: "", sss: nombre(pc.sss) && pc.sss >= 50 && pc.sss <= 85 ? Math.round(pc.sss * 10) / 10 : null, slope: entier(pc.slope, 55, 155, null) });
    return l;
  }
  /* Handicap des trous : une valeur de 1 à 18 par trou, sans doublon ; 0 si inconnu. */
  function assainirHcp(l, n) {
    var r = [], vus = {};
    for (var i = 0; i < n; i++) { var v = entier(liste(l)[i], 1, 18, 0); if (v && vus[v]) v = 0; if (v) vus[v] = true; r.push(v); }
    return r.some(Boolean) ? r : null;
  }
  /* Dangers autour d'un green : à gauche, à droite, court, long ; chacun un danger connu ou rien. */
  function assainirDangers(d) {
    var o = objet(d), r = {}, n = 0;
    COTES_GREEN.forEach(function (k) { var v = o[k.id]; if (DANGERS.some(function (x) { return x.id === v; })) { r[k.id] = v; n++; } });
    return n ? r : null;
  }
  /* Coups d'un trou : club connu, distance bornée, amplitude connue, positions GPS plausibles, écart latéral (− à gauche). */
  function assainirCoups(l) {
    return liste(l).slice(0, 15).map(function (c) {
      if (!c || typeof c !== "object" || typeof c.c !== "string" || !a(CLUB, c.c)) return null;
      var g = liste(c.g), gOk = g.length === 4 && g.every(nombre) && Math.abs(g[0]) <= 90 && Math.abs(g[2]) <= 90 && Math.abs(g[1]) <= 180 && Math.abs(g[3]) <= 180;
      var am = AMPLITUDES_COUP.indexOf(c.a) >= 0 && (c.a === "plein" || CLUB[c.c].fam === "w") ? c.a : "plein";
      var r = { c: c.c, d: entier(c.d, 1, 400, null), a: am, g: gOk ? g.map(function (v) { return Math.round(v * 1e6) / 1e6; }) : null }, l = entier(c.l, -60, 60, null);
      r.source = c.source === "gps" && gOk ? "gps" : c.source === "import" ? "import" : c.source === "manuel" ? "manuel" : "inconnu";
      r.distanceType = c.distanceType === "total" ? "total" : c.distanceType === "carry" ? "carry" : "inconnu";
      r.mesureLe = nombre(c.mesureLe) && c.mesureLe > 0 ? c.mesureLe : null;
      if (r.source === "gps") {
        if (coordGolf(c.butGPS)) r.butGPS = c.butGPS.slice();
        if (Array.isArray(c.precGPS) && c.precGPS.length === 2 && c.precGPS.every(function(n){ return nombre(n) && n>0 && n<=12; })) r.precGPS = c.precGPS.slice();
      }
      if (l != null) r.l = l;
      else if (COTES_COUP.indexOf(c.cote) >= 0) r.cote = c.cote;
      if (EFFETS_COUP.indexOf(c.effet) >= 0) r.effet = c.effet;
      if (LIES.some(function (x) { return x.id === c.p; })) r.p = c.p;
      if (c.t && TYPES_COUP.some(function (x) { return x.id === c.t; })) r.t = c.t;
      if (c.dm === 1 && r.d) r.dm = 1;
      if (idValide(c.id, "c")) r.id = c.id;
      /* P04 : coup exclu des calculs (réversible) ; distance inhabituelle confirmée par le joueur. */
      if (c.x === 1) r.x = 1;
      if (c.ok === 1) r.ok = 1;
      return r;
    }).filter(Boolean);
  }
  /* Partenaires du mode marqueur : un nom, un score par trou (aligné sur les trous gardés). */
  function assainirJoueurs(l, idx) {
    return liste(l).slice(0, 3).map(function (j) {
      if (!j || typeof j !== "object") return null;
      var nom = texteCourt(j.nom, 20), s = liste(j.s);
      return nom ? { nom: nom, s: idx.map(function (i) { return entier(s[i], 1, 15, null); }) } : null;
    }).filter(Boolean);
  }
  /* Carnet, défis et parties d'une sauvegarde : mêmes règles que le reste, on ne garde
     que des nombres bornés et des identifiants connus. */
  function assainirOutils(o, e) {
    var c = objet(o.carnet), cl = objet(c.clubs), w = objet(c.wedges), lo = objet(c.lofts);
    /* Wedges : lofts précisés pour les wedges de base, wedges ajoutés désignés par leur loft. */
    Object.keys(WEDGES_BASE).forEach(function (id) { if (a(lo, id) && loftValide(lo[id])) e.carnet.lofts[id] = Math.round(lo[id]); });
    var vus = {};
    e.carnet.wedgesPerso = liste(c.wedgesPerso).filter(function (v) { if (!loftValide(v) || vus[Math.round(v)]) return false; vus[Math.round(v)] = true; return true; })
      .map(Math.round).sort(function (x, y) { return x - y; }).slice(0, 8);
    definirWedges(e.carnet.wedgesPerso, e.carnet.lofts);
    /* Séries de balles au practice (archivées depuis V4-03 : gardées et exportables, hors analyses) : un club, une date,
       les distances et, balle par balle, l'écart latéral (− à gauche). */
    e.carnet.series = liste(c.series).map(function (x) {
      if (!x || typeof x !== "object" || typeof x.c !== "string" || !a(CLUB, x.c)) return null;
      var lb = liste(x.l), v = [], l = [];
      liste(x.v).forEach(function (d, i) { if (nombre(d) && d >= 5 && d <= 400 && v.length < 30) { v.push(Math.round(d)); l.push(entier(lb[i], -60, 60, null)); } });
      if (!v.length) return null;
      var r = { d: dateOk(x.d), c: x.c, v: v };
      if (idValide(x.id, "s")) r.id = x.id;
      if (l.some(function (y) { return y != null; })) r.l = l;
      return r;
    }).filter(Boolean);
    /* V4 S01 : distance de référence saisie par club (aide au choix, jamais une observation). */
    var rf = objet(c.references); e.carnet.references = {};
    CLUBS.forEach(function (k) { if (a(rf, k.id) && nombre(rf[k.id]) && rf[k.id] >= 10 && rf[k.id] <= 400) e.carnet.references[k.id] = Math.round(rf[k.id]); });
    /* Mesures héritées (anciennes saisies et balles de séries mêlées) : gardées telles quelles. */
    CLUBS.forEach(function (k) {
      if (!a(cl, k.id)) return;
      var l = liste(cl[k.id]).filter(function (v) { return nombre(v) && v >= 5 && v <= 400; }).map(Math.round);
      if (l.length) e.carnet.clubs[k.id] = l;
    });
    /* Composition du sac : clubs connus, sans doublon, du plus long au plus court, 13 au plus. */
    if (Array.isArray(c.sac)) {
      e.carnet.sac = CLUBS.filter(function (k) { return c.sac.indexOf(k.id) >= 0; }).map(function (k) { return k.id; }).slice(0, 13);
    }
    WEDGES.forEach(function (id) {
      if (!a(w, id)) return;
      var r = objet(w[id]), out = {};
      AMPLITUDES.forEach(function (am) {
        if (a(r, am.id) && nombre(r[am.id]) && r[am.id] >= 5 && r[am.id] <= 200) out[am.id] = Math.round(r[am.id]);
      });
      if (Object.keys(out).length) e.carnet.wedges[id] = out;
    });
    var dd = objet(o.defis);
    DEFIS.forEach(function (df) {
      if (!a(dd, df.id) || !dd[df.id] || typeof dd[df.id] !== "object") return;
      var r = dd[df.id], D = defiNeuf();
      D.niv = entier(r.niv, 0, df.niveaux.length, 0);
      D.essais = entier(r.essais, 0, 1e6, 0);
      D.coups = entier(r.coups, 0, 1e7, 0);
      D.ok = Math.min(D.coups, entier(r.ok, 0, 1e7, 0));
      D.record = entier(r.record, 0, df.mode === "compte" ? df.n : 999, 0);
      D.eN = entier(r.eN, 0, 1e6, 0);
      D.parNiv = [0, 1, 2].map(function (i) { return i < D.niv ? entier(liste(r.parNiv)[i], 1, 1e6, 1) : null; });
      D.hist = liste(r.hist).filter(function (x) { return x && nombre(x.v) && x.v >= 0 && x.v <= 999; }).slice(-30)
        .map(function (x) { var h = { d: dateOk(x.d), v: Math.round(x.v) }; if (nombre(x.s) && x.s >= 1 && x.s <= 36000) h.s = Math.round(x.s); return h; });
      D.temps = entier(r.temps, 1, 36000, null);
      var c2 = r.cours;
      if (c2 && typeof c2 === "object") {
        if (df.mode === "serie") D.cours = { s: entier(c2.s, 0, 999, 0), m: entier(c2.m, 0, 999, 0), e: entier(c2.e, 0, 1e6, 0) };
        else {
          var l2 = liste(c2.l).filter(function (v) { return v === 0 || v === 1; }).slice(0, df.n - 1);
          if (l2.length) D.cours = { l: l2 };
        }
        if (D.cours && df.chrono && nombre(c2.t0) && c2.t0 > 1.5e12 && c2.t0 <= Date.now()) D.cours.t0 = c2.t0;
      }
      e.defis[df.id] = D;
    });
    e.parcours = assainirParcours(o.parcours);
    function lien(p) { return typeof p.pc === "string" && e.parcours.some(function (x) { return x.id === p.pc; }) ? p.pc : null; }
    function decalage(p, pc, n) { return pc && p.o === 9 && n <= 9 && e.parcours.filter(function (x) { return x.id === pc; })[0].pars.length === 18 ? 9 : 0; }
    e.parties = liste(o.parties).map(function (p) {
      if (!p || typeof p !== "object") return null;
      var brut = liste(p.trous).slice(0, 18).map(assainirTrou), idx = [], pc = lien(p);
      brut.forEach(function (x, i) { if (x) idx.push(i); });
      var tr = idx.map(function (i) { return brut[i]; });
      if (tr.length < 9) return null;
      var r = { d: dateOk(p.d), trous: tr, pc: pc, o: decalage(p, pc, tr.length) }, cp = liste(p.coups);
      if (idValide(p.id, "p")) r.id = p.id;
      if (p.exclue === 1) r.exclue = 1;
      if (p.source === "import") r.source = p.source;
      if (Array.isArray(p.clubAuto)) r.clubAuto = idx.map(function (i) { return p.clubAuto[i] === true; });
      var nt = noteValide(p.note); if (nt) r.note = nt;
      if (Array.isArray(p.renseigne)) r.renseigne = idx.map(function (i) { return entier(p.renseigne[i], 0, 7, 0); });
      if (pc && entier(p.rep, 0, 7, null) != null) r.rep = p.rep;
      r.validation = idx.map(function (i) { return liste(p.validation)[i] === "confirme" ? "confirme" : "inconnu"; });
      var coups = idx.map(function (i) { return assainirCoups(cp[i]); });
      if (coups.some(function (x) { return x.length; })) r.coups = coups;
      var js = assainirJoueurs(p.joueurs, idx); if (js.length) r.joueurs = js;
      return r;
    }).filter(Boolean);
    e.parties = trierParties(e.parties);
    var pc = o.partie;
    if (pc && typeof pc === "object" && (pc.n === 9 || pc.n === 18) && Array.isArray(pc.trous)) {
      var tr2 = [], pc2 = lien(pc);
      var crs = pc2 ? e.parcours.filter(function (x) { return x.id === pc2; })[0] : null, dec = decalage(pc, pc2, pc.n);
      for (var i = 0; i < pc.n; i++) {
        var tr = assainirTrou(pc.trous[i]);
        /* Un trou saisi sans par ni score (partie commencée avant la carte de score) est complété. */
        if (tr && !tr[5]) tr[5] = (crs && crs.pars[(dec + i) % crs.pars.length]) || 4;
        if (tr && !tr[4]) tr[4] = scoreSuggere(tr[5], tr[1], tr[2], tr[3]);
        tr2.push(tr);
      }
      e.partie = { d: dateOk(pc.d), n: pc.n, i: entier(pc.i, 0, pc.n - 1, 0), trous: tr2, pc: pc2, o: decalage(pc, pc2, pc.n), validation: tr2.map(function (tr, i) { return liste(pc.validation)[i] === "confirme" ? "confirme" : pc.edition && liste(pc.validation)[i] === "inconnu" ? "inconnu" : "suggere"; }) };
      if (Array.isArray(pc.clubAuto)) e.partie.clubAuto = tr2.map(function (tr, i) { return pc.clubAuto[i] === true; });
      if (pc2 && entier(pc.rep, 0, 7, null) != null) e.partie.rep = pc.rep;
      if (idValide(pc.id, "p")) e.partie.id = pc.id;
      if (Array.isArray(pc.renseigne)) e.partie.renseigne = tr2.map(function (x, i) { return entier(pc.renseigne[i], 0, 7, 0); });
      /* Partie terminée rouverte pour être complétée : elle remplacera l'originale (même identifiant) à la fin. */
      if (pc.edition === true && e.partie.id) e.partie.edition = true;
      var tous = []; for (var k = 0; k < pc.n; k++) tous.push(k);
      var cp2 = liste(pc.coups);
      e.partie.coups = tous.map(function (k) { return assainirCoups(cp2[k]); });
      var dep = pc.departGPS;
      if (dep && dep.i === e.partie.i && coordGolf(dep.ll) && nombre(dep.pr) && dep.pr>0 && dep.pr<=GPS_PRECISION_COUP &&
          nombre(dep.t) && dep.t<=Date.now() && Date.now()-dep.t<=7200000) {
        e.partie.departGPS = { i:dep.i,ll:dep.ll.slice(),pr:dep.pr,t:dep.t,
          club:typeof dep.club==="string" && a(CLUB,dep.club) ? dep.club : null, butGPS:coordGolf(dep.butGPS) ? dep.butGPS.slice() : null };
      }
      e.partie.joueurs = assainirJoueurs(pc.joueurs, tous);
      var cd = objet(pc.cond);
      e.partie.cond = { vent: VENT_DIRS.some(function (x) { return x.id === cd.vent; }) ? cd.vent : null, force: entier(cd.force, 0, 3, 0),
        temp: TEMPERATURES.some(function (x) { return x.id === cd.temp; }) ? cd.temp : null };
    }
    e.detail = o.detail === true;
    e.cartePhoto = o.cartePhoto !== false;
    e.modeSaisie = o.modeSaisie === "detail" || o.modeSaisie === "standard" ? o.modeSaisie : "express";
    /* Historique de l'index : dates et valeurs ; sans historique, le point de départ est l'index actuel. */
    e.indexHist = liste(o.indexHist).map(function (x) { return x && nombre(x.v) && x.v >= -10 && x.v <= 54 ? { d: dateOk(x.d), v: Math.round(x.v * 10) / 10 } : null; }).filter(function (x) { return x && x.d; });
    if (!e.indexHist.length && e.profil && !e.profil.sansIndex && nombre(e.profil.index)) {
      var dm = e.profil.maj; e.indexHist = [{ d: typeof dm === "number" && isFinite(dm) ? new Date(dm).toISOString() : dateOk(dm), v: e.profil.index }];
    }
    e.ecranClair = o.ecranClair === true;
    var co = o.conditions;
    e.conditions = co && typeof co === "object" && typeof co.d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(co.d)
      ? { d: co.d, vent: entier(co.vent, 0, 3, 0), temp: entier(co.temp, 0, 3, 0) } : null;
    /* Objectif d'index : il remplace le « joueur cible » des coups gagnés des anciennes sauvegardes. */
    if (e.profil && e.profil.indexVise == null && OBJ_INDEX.indexOf(o.cibleSG) >= 0) e.profil.indexVise = o.cibleSG;
    /* Identifiants stables : ceux déjà enregistrés sont gardés, les manquants sont calculés (P01). */
    attribuerIds(e);
  }

  /* ---------- Textes ---------- */
  function nb1(v) { return Math.abs(v).toFixed(1).replace(".", ","); }
  function nb2(v) { return Math.abs(v).toFixed(2).replace(".", ","); }
  function signe(v) { return (v > 0 ? "+" : v < 0 ? "−" : "") + nb1(v); }
  function coupsLib(v, mot) { return nb1(v) + " coup" + (Math.abs(v) >= 2 ? "s" : "") + " " + mot + (Math.abs(v) >= 2 ? "s" : ""); }
  function nomSimple(c) { return c.nom.split(",")[0].toLowerCase(); }
  function leClub(c) { var n = nomSimple(c); return (/^h/.test(n) ? "l'" : "le ") + n; }
  function majuscule(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function nomAmplitude(id) {
    if (id === "plein") return "plein swing";
    var am = AMPLITUDES.filter(function (x) { return x.id === id; })[0];
    return am ? am.nom : "";
  }
  function nomPoint(p) { return CLUB[p.w].court + ", " + nomAmplitude(p.a); }

  /* ============================================================
     CARNET : parties, distances par club, matrice de wedges
     ============================================================ */
  /* V4-08 : Jouer = la collecte. Une action principale (nouvelle partie, ou reprise), puis : saisir une ancienne partie,
     mes parcours et GPS, conditions de jeu, niveau de saisie au lancement. L'historique est dans Activité. */
  function ligneJouerHTML(a, titre, sous, extra) {
    var symbole = a === "dp-ancienne" ? "carnet" : a === "cond-ouvrir" ? "vent" : "carte";
    return '<li><button class="ligne" type="button" data-a="' + a + '"' + (extra || '') + '>' + icone(symbole) + '<span class="quoi"><b>' + t(titre) + '</b><small>' + t(sous) + '</small></span><span class="chev" aria-hidden="true">›</span></button></li>';
  }
  VUES.parcours = function () {
    var pt = etat.partie, c = conditionsDuJour();
    var h = '<section class="bloc premier"><h1>Jouer</h1>';
    if (!pt && !ui.depart) h += '<button class="carte-tb lien-tb jouer-cta cta-partie" type="button" data-a="dp-ouvrir"><p class="tb-titre">' + icone("drapeau") + ' Nouvelle partie</p><p class="tb-meta">' + t("Score et coups sur le parcours") + '</p>' + icone("chevron") + '</button>';
    h += '</section>' + partieEnDirectHTML();
    if (!pt && !ui.depart) h += '<section class="bloc"><ul class="liste-exos jouer-liens">' +
      ligneJouerHTML("dp-ancienne", "Saisir une ancienne partie", "Compléter mon historique, à sa date") +
      ligneJouerHTML("aller-a", "Mes parcours et GPS", etat.parcours.length ? pluriel(etat.parcours.length, "parcours") + " · préparer et visualiser" : "Ajouter un golf et sa carte", ' data-v="parcours" data-s="' + (etat.parcours.length ? "c-parcours" : "c-carte") + '"') +
      ligneJouerHTML("cond-ouvrir", "Conditions de jeu", c ? [c.vent ? VENTS[c.vent].nom : "", c.temp ? TEMPS[c.temp].nom : ""].filter(Boolean).join(" · ") : "Vent et température du jour") +
      '</ul></section>';
    if (!ui.depart) h += '<section class="bloc" id="niveau-saisie"><h2>' + t("Niveau de saisie") + '</h2>' + modesHTML() + '<p class="aide">' + t("Modifiable pendant la partie ; la distance reste facultative.") + '</p></section>';
    return h + parcoursListeHTML() + carteAppelHTML();
  };
  /* V4-S02 : trois onglets — Distances (par défaut), Performance, Wedges — et la configuration derrière une icône.
     Les ancres existantes (#c-synthese, #c-distances, #c-wedges, #c-historique, #st-clubs) ouvrent le bon onglet. */
  var ONGLETS_SAC = [{ id: "distances", court: "Distances" }, { id: "performance", court: "Performance" }, { id: "wedges", court: "Wedges" }];
  var SECTION_ONGLET_SAC = { "c-wedges": "wedges", "st-clubs": "performance", "c-perf-clubs": "performance" };
  function ongletSac() { return ui.sacOnglet || "distances"; }
  function ongletSacDeSection(sec) { return SECTION_ONGLET_SAC[sec] || (/^(c-synthese|c-distances|c-historique|sac-bilan)$/.test(sec) ? "distances" : null); }
  ACTIONS["sac-onglet"] = function (el) {
    ui.sacOnglet = el.getAttribute("data-v"); ui.sacClub = null; rendre();
    var b = app.querySelector('.sac-onglets [data-v="' + ui.sacOnglet + '"]'); if (b) b.focus({ preventScroll: true });
  };
  /* Chiffres d'en-tête de l'onglet Distances : clubs dans le sac, documentés (≥ 3 coups observés), à vérifier. */
  function chiffresSacHTML() {
    var ids = sacActuel(), obs = mesuresObservees(), an = analyseSac();
    var doc = ids.filter(function (id) { return (obs[id] || []).length >= MIN_OBS_DISTANCE; }).length;
    var averif = ids.filter(function (id) { return alertesDe(an, id).length; }).length;
    return kpisHTML([
      { t: "Clubs", v: (ids.length + 1) + "/" + (SAC_MAX + 1), u: "putter compris" },
      { t: "Documentés", v: String(doc), u: "au moins " + MIN_OBS_DISTANCE + " coups joués" },
      { t: "À vérifier", v: String(averif), u: averif === 1 ? "écart anormal" : "écarts anormaux" }], "sac-chiffres");
  }
  VUES.sac = function () {
    if (ui.sacClub && (CLUB[ui.sacClub] || ui.sacClub === "putter")) return ficheClubPageHTML(ui.sacClub);
    var o = ongletSac();
    var h = '<section class="bloc premier sac-tete"><div class="titre-ligne"><h1>Sac</h1>' +
      '<button class="icone-btn" type="button" data-a="sac-composer" data-id="sac" aria-label="Configurer mon sac : composition, lofts, wedges">' + icone("reglages") + '</button></div>' +
      '<nav class="fenetres sac-onglets" aria-label="Vues du sac">' + ONGLETS_SAC.map(function (x) {
        return '<button class="opt" type="button" data-a="sac-onglet" data-v="' + x.id + '" aria-pressed="' + (x.id === o) + '"' + (x.id === o ? ' aria-current="true"' : '') + '>' + t(x.court) + '</button>';
      }).join("") + '</nav></section>';
    /* V4-S05 : seul endroit des statistiques par club ; même filtre de période que Performance (même état, mêmes calculs). */
    if (o === "performance") return h + '<section class="bloc sac-perf-intro" id="c-perf-clubs">' + pastillesPeriodeHTML() + rappelFiltresHTML() + '<p class="aide">' + t(perimetreTexte(partiesFiltrees()) + " Même période que Performance.") + '</p></section>' + clubsStatsHTML();
    if (o === "wedges") return h + '<section class="bloc" id="c-wedges"><h2>Ma matrice de wedges</h2>' + wedgesHTML() + '</section>';
    if (!sacCompose()) h += '<button type="button" class="sac-propose" data-a="sac-composer" data-id="sac"><span>Sac proposé</span><b>Personnaliser ›</b></button>';
    return h + '<section class="bloc sac-resume-chiffres">' + chiffresSacHTML() + '</section>' + syntheseSacHTML() +
      vigilanceSacHTML() + clubsRetiresHTML() + archiveSeriesHTML();
  };

  /* ---------- Matrice de wedges ---------- */
  function constatsWedges(an) {
    var lo = WEDGE_FENETRE[0], hi = WEDGE_FENETRE[1];
    var h = '<p class="legende"><span><svg class="cle" viewBox="0 0 14 14" aria-hidden="true"><circle class="g-point" cx="7" cy="7" r="5"/></svg> amplitude</span>' +
      '<span><svg class="cle" viewBox="0 0 14 14" aria-hidden="true"><circle class="g-point creux" cx="7" cy="7" r="5"/></svg> plein swing</span>' +
      '<span><svg class="cle large" viewBox="0 0 24 14" aria-hidden="true"><rect class="g-trou" x="1" y="3" width="22" height="8" rx="4"/></svg> trou</span></p>';
    h += '<ul class="constats">' + an.trous.map(function (tr) {
      var txt;
      if (!tr.de) txt = "Rien entre " + lo + " et " + tr.a.v + " m : ta plus petite distance est " + tr.a.v + " m (" + nomPoint(tr.a) + ").";
      else if (!tr.a) txt = "Rien entre " + tr.de.v + " et " + hi + " m : note un wedge moins ouvert, ou ta distance en plein swing.";
      else txt = "Trou de " + tr.ecart + " m entre " + tr.de.v + " m (" + nomPoint(tr.de) + ") et " + tr.a.v + " m (" + nomPoint(tr.a) + ").";
      return '<li class="alerte">' + t(txt) + '</li>';
    }).join("");
    if (an.trous.length) h += '<li>' + t("Pour combler un trou, joue le coup du dessus en descendant les mains de 2 cm sur le grip, puis note la nouvelle distance.") + '</li>';
    else if (an.n >= 6) h += '<li>' + t("Aucun trou de plus de " + WEDGE_TROU + " m entre " + lo + " et " + hi + " m : ta matrice est complète.") + '</li>';
    else h += '<li>' + t("Continue : il faut au moins six distances pour couvrir de " + lo + " à " + hi + " m.") + '</li>';
    return h + '</ul>';
  }

  function grapheWedgesHTML() {
    var an = analyseWedges(wedgesTout(), mesuresTout());
    return an.n ? grapheWedges(an) + constatsWedges(an) : "";
  }

  /* Lignes de la matrice, rangées par loft : tant que le sac n'a pas été composé, les quatre wedges de base ;
     ensuite, les wedges du sac. Un wedge qui a déjà des distances garde toujours sa ligne. */
  function wedgesMatrice() {
    var sac = etat.carnet.sac, w = etat.carnet.wedges;
    var l = WEDGES.filter(function (id) { return (sac ? sac.indexOf(id) >= 0 : !CLUB[id].perso) || w[id]; });
    return l.length ? l : ["pw", "gw", "sw", "lw"];
  }
  /* V4-S07 : matrice compacte loft × amplitude (¼ ½ ¾ Plein). Chaque case distingue la référence (ce que le joueur
     déclare) des observations (coups joués sur le parcours, moyenne et effectif). Rien n'est déduit : sans l'un ni
     l'autre, la case affiche « — ». Toucher une case ouvre son détail sous le tableau. */
  var COLONNES_WEDGES = [{ id: "a1", frac: "¼", nom: "7 h 30" }, { id: "a2", frac: "½", nom: "9 h" }, { id: "a3", frac: "¾", nom: "10 h 30" }, { id: "plein", frac: "Plein", nom: "" }];
  function caseWedge(id, am) {
    var obs = am === "plein" ? mesuresObservees()[id] : (coupsDuParcours().wedges[id] || {})[am];
    var ref = am === "plein" ? referencesClubs()[id] : (etat.carnet.wedges[id] || {})[am];
    var herit = am === "plein" && !estNombre(ref) ? statsClub(etat.carnet.clubs[id]) : null;
    return { ref: estNombre(ref) ? ref : null, obs: statsClub(obs), herit: herit };
  }
  function celluleWedgeHTML(id, col) {
    var C = caseWedge(id, col.id), actif = ui.wedgeCase && ui.wedgeCase.id === id && ui.wedgeCase.am === col.id;
    var lib = nomLoft(CLUB[id]) + ", " + (col.id === "plein" ? "plein swing" : "amplitude " + col.frac + " (" + col.nom + ")") + " : " +
      (C.ref != null ? "référence " + C.ref + " m" : "pas de référence") + ", " + (C.obs ? "observé " + C.obs.moy + " m sur " + pluriel(C.obs.n, "coup") : "aucun coup observé") +
      (C.herit ? ", ancienne valeur " + C.herit.moy + " m" : "") + ". Ouvrir le détail";
    var h = C.ref != null ? '<span class="w-ref">' + C.ref + '</span>' : (C.herit ? '<span class="w-herit">' + C.herit.moy + '</span>' : (C.obs ? '' : '<span class="w-vide">—</span>'));
    if (C.obs) h += '<span class="w-obs">' + C.obs.moy + '<small>' + C.obs.n + '×</small></span>';
    return '<td class="num"><button class="w-case" type="button" data-a="w-case" data-w="' + id + '" data-am="' + col.id + '" aria-pressed="' + !!actif + '" aria-label="' + at(lib) + '">' + h + '</button></td>';
  }
  function detailWedgeHTML() {
    var c = ui.wedgeCase; if (!c || !CLUB[c.id] || wedgesMatrice().indexOf(c.id) < 0) return "";
    var col = COLONNES_WEDGES.filter(function (x) { return x.id === c.am; })[0]; if (!col) return "";
    var C = caseWedge(c.id, c.am), plein = c.am === "plein";
    var h = '<div class="w-detail" id="w-detail"><h3 class="titre-bloc">' + t(nomLoft(CLUB[c.id]) + " · " + (plein ? "plein swing" : col.frac + " (" + col.nom + ")")) + '</h3>';
    h += '<p class="etiq">' + t("Ta référence (déclarée)") + '</p>';
    if (plein) h += '<p>' + t(C.ref != null ? C.ref + " m, la distance de référence du club." : "Pas de référence pour ce club.") + ' <button class="lien" type="button" data-a="sac-reglages-id" data-id="' + c.id + '">' + t(C.ref != null ? "Modifier" : "Ajouter") + '</button></p>' +
      (C.herit ? '<p class="aide">' + t("Ancienne valeur du carnet : " + C.herit.moy + " m (" + pluriel(C.herit.n, "mesure") + ", origine non précisée).") + '</p>' : '');
    else h += '<p class="w-saisie"><input type="text" inputmode="numeric" autocomplete="off" maxlength="3" id="w-' + c.id + '-' + c.am + '" data-c="wedge" data-w="' + c.id + '" data-am="' + c.am + '" aria-label="' + at("Référence " + nomLoft(CLUB[c.id]) + ", amplitude " + col.frac + ", en mètres") + '" value="' + (C.ref == null ? "" : C.ref) + '"> m</p>' +
      '<p class="erreur" id="w-err" role="alert" hidden></p>';
    h += '<p class="etiq">' + t("Observé sur le parcours") + '</p><p>' + t(C.obs ? C.obs.moy + " m en moyenne sur " + pluriel(C.obs.n, "coup") + (C.obs.n > 1 ? " (de " + C.obs.min + " à " + C.obs.max + " m)" : "") + "." :
      plein ? "Aucun coup plein noté avec ce club et une distance." : "Aucun coup noté à cette amplitude : en partie, indique l'amplitude d'un coup de wedge et sa distance.") + '</p>';
    if (C.obs && C.ref != null && Math.abs(C.obs.moy - C.ref) >= 8) h += '<p class="aide">' + t("Écart de " + Math.abs(C.obs.moy - C.ref) + " m entre ta référence et tes coups joués" + (C.obs.n < 3 ? " ; avec " + pluriel(C.obs.n, "coup") + ", c'est encore peu." : ".")) + '</p>';
    return h + '<button class="lien" type="button" data-a="w-case-fermer">' + t("Fermer le détail") + '</button></div>';
  }
  function lignesWedgesHTML() {
    return wedgesMatrice().map(function (id) {
      return '<tr><th scope="row">' + t(courtSac(CLUB[id])) + ' <small>' + t(CLUB[id].perso ? "" : CLUB[id].petit) + '</small></th>' + COLONNES_WEDGES.map(function (col) { return celluleWedgeHTML(id, col); }).join("") + '</tr>';
    }).join("");
  }
  function wedgesHTML() {
    return '<p class="legende w-legende"><span><span class="w-ref">52</span> ' + t("ta référence") + '</span><span><span class="w-obs">49<small>4×</small></span> ' + t("observé (moyenne, nombre de coups)") + '</span><span><span class="w-vide">—</span> ' + t("inconnu") + '</span></p>' +
      '<div class="defile"><table class="carte-score grille matrice-wedges"><caption class="vh">' + t("Distances de vol par wedge et amplitude, en mètres") + '</caption><thead><tr><th scope="col">Wedge</th>' +
      COLONNES_WEDGES.map(function (col) { return '<th scope="col" class="num"><span class="w-frac">' + t(col.frac) + '</span>' + (col.nom ? '<small>' + t(col.nom) + '</small>' : '') + '</th>'; }).join("") + '</tr></thead><tbody>' +
      lignesWedgesHTML() + '</tbody></table></div>' +
      detailWedgeHTML() +
      aideHTML('<p>' + t("Distances de vol, en mètres. ¼, ½ et ¾ : les mains montent à 7 h 30, 9 h ou 10 h 30, comme dans l'exercice de l'horloge. Touche une case pour saisir ta référence ou voir tes coups joués. Les lignes suivent les wedges de ton sac : ajoutes-en un avec son loft depuis la configuration du sac (icône en haut de la page).") + '</p>', "Lire la matrice") +
      '<div id="graph-wedges">' + grapheWedgesHTML() + '</div>';
  }
  ACTIONS["w-case"] = function (el) {
    var id = el.getAttribute("data-w"), am = el.getAttribute("data-am");
    ui.wedgeCase = ui.wedgeCase && ui.wedgeCase.id === id && ui.wedgeCase.am === am ? null : { id: id, am: am };
    rendre();
    var inp = document.getElementById("w-" + id + "-" + am), d = document.getElementById("w-detail");
    if (inp) { inp.focus({ preventScroll: true }); inp.select(); } else { var b = app.querySelector('[data-a="w-case"][data-w="' + id + '"][data-am="' + am + '"]'); if (b) b.focus({ preventScroll: true }); }
    if (d && d.scrollIntoView) d.scrollIntoView({ block: "nearest" });
  };
  ACTIONS["w-case-fermer"] = function () {
    var c = ui.wedgeCase; ui.wedgeCase = null; rendre();
    if (c) { var b = app.querySelector('[data-a="w-case"][data-w="' + c.id + '"][data-am="' + c.am + '"]'); if (b) b.focus({ preventScroll: true }); }
  };
  ACTIONS["sac-reglages-id"] = function (el) { var id = el.getAttribute("data-id"); if (CLUB[id]) ouvrirSac({ sac: id }, el); };

  /* ============================================================
     COUPS GAGNÉS : estimation par secteur face à un joueur cible
     ============================================================ */
  /* Texte de l'infobulle de chaque secteur : le résultat, puis les chiffres qui le fondent. */
  function detailsSG(r) {
    var J = r.joueur, C = r.ref, d = {
      depart: J.u == null ? "Pas assez de mises en jeu renseignées pour estimer le départ : il reste compris dans les attaques de green." : "Mises en jeu ratées qui font manquer le green : toi " + nb1(J.u) + ", cible " + nb1(C.u) + " par partie.",
      attaque: "Greens manqués : toi " + nb1(J.m) + ", cible " + nb1(C.m) + " par partie.",
      petit: J.pm == null ? "" : "Putts par green manqué : toi " + nb2(J.pm) + ", cible " + nb2(C.pm) + ".",
      putting: J.pg == null ? "" : "Putts par green touché : toi " + nb2(J.pg) + ", cible " + nb2(C.pg) + ".",
      penal: "Coups de pénalité : toi " + nb1(J.x) + ", cible " + nb1(C.x) + " par partie.",
      rattrapage: J.e == null ? "Il se mesure avec un score à chaque trou." : "Coups joués en plus pour rejoindre le green : toi " + nb1(J.e) + ", cible " + nb1(C.e) + " par partie."
    };
    r.secteurs.forEach(function (s) {
      d[s.id] = (s.sg == null ? "Non mesuré. " : s.sg === 0 ? "À égalité avec la cible. " : coupsLib(s.sg, s.sg > 0 ? "gagné" : "perdu") + " par partie. ") + d[s.id];
    });
    return d;
  }

  /* Objectif d'index du joueur ; sans objectif choisi, un index repère trois points sous le sien. */
  function indexVise() { var p = etat.profil; return p && p.indexVise != null ? p.indexVise : cibleAuto(indexNiveau(p)); }
  function rangIndexVise() {
    var v = indexVise(), i = OBJ_INDEX.indexOf(v);
    if (i >= 0) return i;
    return OBJ_INDEX.reduce(function (b, x, k) { return Math.abs(x - v) < Math.abs(OBJ_INDEX[b] - v) ? k : b; }, 0);
  }
  /* P10 : méthode, fiabilité et données manquantes, consultables. */
  function methodeEstimationHTML(r) {
    var L = limitesEstimation(r); if (!L) return "";
    return '<details class="calcul methode-estimation"><summary>' + t("Méthode, fiabilité et limites") + '</summary>' +
      '<p>' + t("Fiabilité : " + L.fiabilite + " (" + r.T + " trous, " + pluriel(r.n, "partie") + " ; « tendance » sous 36 trous, « indicative » jusqu'à 72, « établie » au-delà).") + '</p>' +
      '<ul class="constats">' +
        '<li>' + t("Données utilisées : score de chaque trou, greens en régulation déduits du score et des putts, mises en jeu renseignées, putts, longueur du premier putt quand elle est notée, pénalités. Aucune distance.") + '</li>' +
        '<li>' + t("Référence : les chiffres moyens d'un joueur de l'index visé, interpolés entre des repères internes (ordres de grandeur, pas une base de données officielle).") + '</li>' +
        '<li>' + t("Un green manqué coûte, d'après ces repères, la différence entre putts après un green manqué et putts après un green touché, plus un coup pour le rejoindre.") + '</li>' +
        '<li>' + t("Ce n'est pas du Strokes Gained : il faudrait la distance et la position de la balle à chaque coup.") + '</li>' +
        L.limites.map(function (x) { return '<li class="limite">' + t(x.txt) + '</li>'; }).join("") +
      '</ul></details>';
  }
  /* P10 : écart des dernières parties au jeu habituel, sans index cible ni distance. */
  function habituelHTML() {
    var H = ecartsHabituels(partiesFiltrees());
    var h = '<h3 class="titre-bloc">Par rapport à ton jeu habituel</h3>';
    if (!H.ok) return h + '<p class="aide">' + t(H.raison === "parties" ? "Il faut au moins deux parties pour comparer les dernières à ton jeu habituel." :
      "Il faut au moins " + HABITUEL_MIN_RECENT + " trous récents et " + HABITUEL_MIN_BASE + " trous de référence" + (H.manqueBase ? " (encore " + H.manqueBase + " trous de référence)" : "") + " pour une comparaison qui ait du sens.") + '</p>';
    var R = H.recent, B = H.base;
    h += '<p class="aide">' + t((R.parties > 1 ? "Tes " + R.parties + " dernières parties" : "Ta dernière partie") + " (" + R.trous + " trous, " + periodeLib(R.du, R.au) + ") comparée" + (R.parties > 1 ? "s" : "") + " aux " + pluriel(B.parties, "partie") + " d'avant (" + B.trous + " trous). Estimation par secteur, en coups pour 18 trous : positif, mieux que d'habitude.") + '</p>' +
      '<div class="defile"><table class="carte-score habituel"><tbody>' + H.secteurs.map(function (s) {
        return '<tr><th scope="row">' + t(s.nom) + '</th><td class="num">' + (s.ecart == null ? '<span class="marque inconnu">–</span>' : t(s.ecart === 0 ? "=" : signe(s.ecart))) + '</td><td>' + t(s.ecart == null ? "non estimé" : Math.abs(s.ecart) < 0.3 ? "comme d'habitude" : s.ecart > 0 ? "mieux" : "moins bien") + '</td></tr>';
      }).join("") + '</tbody></table></div>' +
      (H.scoreEcart != null ? '<p>' + t("Score : " + (Math.abs(H.scoreEcart) < 0.5 ? "comme d'habitude." : coupsLib(H.scoreEcart, H.scoreEcart > 0 ? "gagné" : "perdu") + " pour 18 trous par rapport à d'habitude.")) + '</p>' : '') +
      '<p class="aide">' + t("Un écart sur quelques parties peut venir du parcours ou de la météo : c'est un constat, pas une cause.") + '</p>';
    return h;
  }
  function coupsGagnesHTML() {
    var p = etat.profil, cible = indexVise();
    var selection = partiesFiltrees(), r = coupsGagnes(selection, cible);
    var h = "";
    if (!r) {
      if (etat.parties.length) return { resume: "sélection insuffisante", corps: "<p>Choisis au moins neuf trous pour estimer les coups perdus.</p>" };
      return { resume: "à mesurer en partie", corps: '<p>Saisis une partie d’au moins 9 trous dans le carnet. L’appli te dira ce qu’il te manque pour jouer l’index que tu vises, et où tu gagnes et perds des coups, secteur par secteur.</p>' +
        '<button class="btn" type="button" data-a="partie-rapide">Commencer une partie</button>' };
    }
    var i = rangIndexVise();
    h += '<div class="cible"><button class="pm" type="button" data-a="sg-cible" data-d="-1" aria-label="Objectif plus ambitieux"' + (i <= 0 ? " disabled" : "") + '>−</button>' +
      '<p aria-live="polite">' + (p.indexVise == null ? "Index de référence " : "Objectif d’index ") + '<b class="main">' + cible + '</b><small>sur 18 trous</small></p>' +
      '<button class="pm" type="button" data-a="sg-cible" data-d="1" aria-label="Objectif moins ambitieux"' + (i >= OBJ_INDEX.length - 1 ? " disabled" : "") + '>+</button></div>' +
      '<p class="aide" style="margin-top:12px">' + t("Estimation sur " + r.T + " trous, soit " + pluriel(r.n, "partie") + (r.n < selection.length ? " parmi les plus récentes de la sélection (limite de 90 trous)." : " de la sélection.") + (r.T < 36 ? " En dessous de 36 trous, lis-la comme une tendance." : "")) + '</p>' +
      deuxSecteursHTML(cible) + objectifsHTML(cible) + reperesPlusHTML(cible) +
      '<h3 class="titre-bloc">Estimation des coups gagnés ou perdus par secteur</h3>' +
      '<p class="aide estimation-avertissement">' + t("Estimation à partir de ton score, de tes greens en régulation (déduits), de tes mises en jeu renseignées, de tes putts et de tes pénalités. Ce n'est pas du Strokes Gained, qui compare chaque coup selon sa distance et la position de la balle.") + '</p>' +
      grapheSG(r, detailsSG(r));
    h += '<p class="sg-total">' + t(r.total < 0 ? "Au total : environ " + coupsLib(r.total, "perdu") + " par partie."
      : r.total > 0 ? "Au total : environ " + coupsLib(r.total, "gagné") + " par partie." : "Au total : tu es au niveau de cette cible.") + '</p>';
    var mesures = r.secteurs.filter(function (s) { return s.sg != null; });
    var pire = mesures.slice().sort(function (x, y) { return x.sg - y.sg; })[0];
    if (pire && pire.sg <= -0.5) {
      /* Putting : la longueur du premier putt dit s'il faut travailler les longs putts ou les courts. */
      var rl = releveDetail(selection, 90), p3 = rl.p1[1][2] + rl.p1[2][2] + rl.p1[3][2] + rl.p1[4][2];
      if (pire.id === "putting" && p3 >= 3 && rl.p1[4][2] * 2 < p3) pire = { nom: pire.nom, sg: pire.sg, d: "putt_court" };
      h += '<p>' + t("Le secteur qui te coûte le plus : " + pire.nom.toLowerCase() + ", " + coupsLib(pire.sg, "perdu") + " par partie.") + '</p>' +
        '<button class="btn large" type="button" data-a="voir-exos" data-v="' + pire.d + '">' + t("Exercices : " + DOM[pire.d].nom.toLowerCase()) + '</button>';
    } else {
      h += '<p>' + t("Aucun secteur ne te coûte un demi-coup face à cette cible." + (i > 0 ? " Vise un joueur plus fort avec le bouton −." : "")) + '</p>';
    }
    if (r.joueur.e != null && r.N >= 18 && !r.corriges) {
      h += '<p class="note">Aucun de tes scores n’a été corrigé à la saisie. Si tu joues parfois plus de coups que le score calculé, ajuste-le sur le trou : sinon ton rattrapage est surestimé.</p>';
    }
    function ligne(lib, moi, ref) {
      return '<tr><td>' + t(lib) + '</td><td class="num">' + (moi == null ? '<span class="marque inconnu">–</span>' : '<span class="marque">' + moi + '</span>') + '</td><td class="num rep">' + ref + '</td></tr>';
    }
    h += '<details class="calcul"><summary>Les chiffres du calcul</summary><div class="defile"><table class="carte-score calcul"><thead><tr><th scope="col">Sur 18 trous</th><th scope="col" class="num">Toi</th><th scope="col" class="num">Cible</th></tr></thead><tbody>' +
      ligne("Score au-dessus du par", r.joueur.s == null ? null : signe(r.joueur.s), signe(r.ref.s)) +
      ligne("Mises en jeu ratées qui font manquer le green", r.joueur.u == null ? null : nb1(r.joueur.u), nb1(r.ref.u)) +
      ligne("Greens manqués", nb1(r.joueur.m), nb1(r.ref.m)) +
      ligne("Putts par green touché en régulation", r.joueur.pg == null ? null : nb2(r.joueur.pg), nb2(r.ref.pg)) +
      ligne("Putts par green manqué", r.joueur.pm == null ? null : nb2(r.joueur.pm), nb2(r.ref.pm)) +
      ligne("Coups de pénalité", nb1(r.joueur.x), nb1(r.ref.x)) +
      ligne("Coups de rattrapage", r.joueur.e == null ? null : nb1(r.joueur.e), nb1(r.ref.e)) +
      '</tbody></table></div>' +
      '<p class="aide" style="margin-top:10px">Méthode : un green manqué coûte un coup pour le rejoindre, et les coups joués en plus (recentrages, coups grattés, approches en deux fois) sont comptés au rattrapage. Tes putts sont comparés à ceux de la cible : sur les greens touchés pour le putting, sur les greens manqués pour le petit jeu, où le nombre de putts dépend surtout de l’approche. Quand tu notes la longueur du premier putt, la distance laissée revient au coup d’avant et ton putting est jugé à distance égale. ' +
      (r.joueur.s != null && r.N === r.T ? "Avec un score à chaque trou, le total est exactement l’écart entre ton score moyen et celui de la cible. " : "Sans score à chaque trou, une mise en jeu ratée qui fait manquer le green est comptée un demi-coup de plus. ") +
      'Les repères de la cible sont des ordres de grandeur.</p></details>' + methodeEstimationHTML(r) + habituelHTML();
    return { resume: (r.total < 0 ? coupsLib(r.total, "perdu") : r.total > 0 ? coupsLib(r.total, "gagné") : "à égalité") + " face à un index " + cible + " · " + r.T + " trous", corps: h };
  }

  /* ---------- Actions du carnet et des coups gagnés ---------- */
  function allerSection(id) {
    var el = document.getElementById(id), pli = el && el.closest ? el.closest(".pli") : null;
    /* Une section repliée s'ouvre avant d'être montrée. */
    if (pli && !pli.classList.contains("ouvert")) { ui.plis[pli.id] = true; rendre(); el = document.getElementById(id); }
    if (el && el.scrollIntoView) el.scrollIntoView({ block: "start" }); else window.scrollTo(0, 0);
  }
  ACTIONS.club = function (el) { ui.club = el.getAttribute("data-v"); rendreEtFocus(el); };
  ACTIONS["sg-cible"] = function (el) {
    var i = rangIndexVise() + parseInt(el.getAttribute("data-d"), 10);
    if (i < 0 || i >= OBJ_INDEX.length) return;
    etat.profil.indexVise = OBJ_INDEX[i];
    sauver(); rendreEtFocus(el);
  };
  ACTIONS["voir-exos"] = function (el) {
    var d = el.getAttribute("data-v");
    ui.filtre.d = a(DOM, d) ? d : "tous";
    allerOnglet("exercices", true);
  };
  ACTIONS["aller-carnet"] = function (el) {
    var cible = el.getAttribute("data-v");
    ui.feuille = null; ui.feuilleRetour = null; ui.retourFocus = null; rendreFeuille();
    if (cible === "c-partie") { ACTIONS["partie-rapide"](); return; }
    allerA(cible === "c-parcours" ? "parcours" : "sac", cible);
  };

  var CHANGEMENTS = {
    wedge: function (el) {
      var id = el.getAttribute("data-w"), am = el.getAttribute("data-am"), err = document.getElementById("w-err");
      if (WEDGES.indexOf(id) < 0 || !AMPLITUDES.some(function (x) { return x.id === am; })) return;
      var brut = el.value.trim(), v = /^\d+$/.test(brut) ? parseInt(brut, 10) : NaN, w = etat.carnet.wedges;
      if (brut !== "" && (isNaN(v) || v < 5 || v > 200)) {
        el.setAttribute("aria-invalid", "true");
        if (err) { err.textContent = "Entre une distance en mètres, entre 5 et 200, ou laisse la case vide."; err.hidden = false; }
        return;
      }
      el.removeAttribute("aria-invalid"); if (err) err.hidden = true;
      /* Rien de changé (le « change » du blur après une saisie déjà prise) : la matrice n'est pas redessinée, pour ne pas
         avaler le toucher sur une autre case. */
      var avant = w[id] && w[id][am];
      if ((brut === "" && avant == null) || v === avant) return;
      if (brut === "") { if (w[id]) { delete w[id][am]; if (!Object.keys(w[id]).length) delete w[id]; } }
      else { (w[id] = w[id] || {})[am] = v; el.value = String(v); }
      sauver();
      /* V4-S07 : la matrice est redessinée (la case montre la nouvelle référence), la saisie garde le focus. */
      var tb = document.querySelector(".matrice-wedges tbody"), g = document.getElementById("graph-wedges");
      if (tb) tb.innerHTML = lignesWedgesHTML();
      if (g) { g.innerHTML = grapheWedgesHTML(); monterGraphes(); }
    }
  };

