  /* Écran de jeu cartographique. La visée reste distincte des coups enregistrés. */
  var glisseGPS = null, ignorerClicCarte = 0, tailleGPS = null;
  function initialiserCarte(auto) {
    var x = ctxCarte();
    POS.main = null; ui.carteMesure = null; ui.carteClub = null; ui.carteDessin = null;
    ui.carteMode = null; ui.carteZoom = "auto"; ui.carteVolet = null; ui.releve = null;
    ui.traceFiltre = null; reprendreDepart(x); ui.cartePhotoKO = false; ui.carteScoreHaut = 0;
    ui.pvPanneau = auto && x && x.trou ? "carte" : null;
  }
  function placerSurCarte(x) {
    return ui.carteMode === "position" || (!positionJoueur(x) && ui.carteMode !== "mesure");
  }
  function viseeHTML(x, vue) {
    if (ui.carteDessin) return "";
    var pos = vue.pos, M = ui.carteMesure, S = vue.S, V = vue.V;
    var but = S([0, 0]), balle = pos && S(V(pos.q)), cible = M && S(V(M.q)), h = "";
    if (vue.zoom && cible && (cible[0] < 0 || cible[1] < 0 || cible[0] > vue.W || cible[1] > vue.H)) cible = null;
    var C = pos && !vue.zoom && ui.carteDispersion !== false ? coneCourant(x, pos) : null;
    if (C && !pointDansPoly(pos.q, dePlat(x.trou.g))) {
      h += '<path class="cp-ellipse-tir" d="' + chemin(C.cn.pts.map(function (q) { return S(V(q)); })) + '"/>';
    }
    function trait(a, b, suite) {
      return '<path class="gps-trait' + (suite ? ' suite' : '') + '" d="M' + a.join(' ') + 'L' + b.join(' ') + '"/>';
    }
    function repere(p, n, suite) {
      var dx = p[0] < vue.W * .35 ? 48 : p[0] > vue.W * .65 ? -48 : suite ? 48 : -48;
      var cx = Math.max(34, Math.min(vue.W - 34, p[0] + dx));
      var cy = Math.max(20, Math.min(vue.H - 32, p[1] + (suite ? -36 : 36)));
      return '<g class="gps-distance' + (suite ? ' suite' : '') + '" transform="translate(' + cx + ' ' + cy + ')">' +
        '<rect x="-32" y="-14" width="64" height="28" rx="9"/><text text-anchor="middle" y="5">' + Math.round(n) + ' m</text></g>';
    }
    if (cible) {
      if (balle) h += trait(balle, cible, false);
      h += trait(cible, but, true);
      if (balle) h += repere(cible, dist2(pos.q, M.q), false);
      h += repere(cible, dist2(V(M.q), [0, 0]), true);
      h += '<g class="cp-mesure" transform="translate(' + cible.join(" ") + ')"><circle r="11"/><path d="M0 -18v11M0 18v-11M-18 0h11M18 0h-11"/></g>';
    } else if (balle && !pointDansPoly(pos.q, dePlat(x.trou.g))) h += trait(balle, but, true);
    return h;
  }

  /* Les tuiles et le cadrage restent immobiles pendant le geste. */
  function lierPlanGPS() {
    if (tailleGPS) tailleGPS.disconnect();
    glisseGPS = null;
    var z = document.getElementById("carte-plan");
    if (!z) return;
    if (typeof ResizeObserver !== "undefined") {
      tailleGPS = new ResizeObserver(function () {
        if (z.isConnected && VUE && (z.clientHeight !== VUE.H || z.clientWidth !== VUE.W)) majCartePanneau();
      });
      tailleGPS.observe(z);
    }
    z.addEventListener("error", function (ev) {
      if (!ev.target.closest || !ev.target.closest(".cp-photo") || !z.isConnected || ui.cartePhotoKO) return;
      ui.cartePhotoKO = true; ui.carteDessin = null; majCartePanneau();
    }, true);
    z.addEventListener("pointerdown", function (ev) {
      var x = ctxCarte();
      if (!VUE || !ev.isPrimary || ev.button !== 0 || !x || !x.trou || ui.carteDessin || placerSurCarte(x)) return;
      glisseGPS = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, depart: ui.carteMesure, clubs: modeleCarte().clubs, ellipses: {}, zone: z.getBoundingClientRect() };
      z.setPointerCapture(ev.pointerId);
    });
    z.addEventListener("pointermove", function (ev) {
      var g = glisseGPS, x = ctxCarte();
      if (!g || ev.pointerId !== g.id || !x || !VUE || (!g.bouge && Math.hypot(ev.clientX - g.x, ev.clientY - g.y) < 4)) return;
      g.bouge = true;
      var px = Math.max(16, Math.min(VUE.W - 16, ev.clientX - g.zone.left));
      var py = Math.max(18, Math.min(VUE.H - 20, ev.clientY - g.zone.top));
      ui.carteMesure = { pc: x.pc.id, h: x.h, q: cibleGPS(VUE, px, py) };
      var couche = document.getElementById("gps-visee");
      if (couche) couche.innerHTML = viseeHTML(x, VUE);
    });
    function fini(ev) {
      var g = glisseGPS;
      if (!g || g.id !== ev.pointerId) return;
      glisseGPS = null;
      if (ev.type === "pointercancel") ui.carteMesure = g.depart;
      if (g.bouge) ignorerClicCarte = Date.now() + 180;
      if (g.bouge || g.actualiser || ev.type === "pointercancel") majCartePanneau();
    }
    ["pointerup", "pointercancel", "lostpointercapture"].forEach(function (k) { z.addEventListener(k, fini); });
  }

  function boutonGPS(action, texte, classe, extra) {
    return '<button type="button" class="cg-btn ' + (classe || '') + '" data-a="' + action + '" ' + (extra || "") + '>' + texte + '</button>';
  }
  function voletGPS(nom, texte, classe) {
    return boutonGPS("gps-volet", texte, classe, 'data-v="' + nom + '"');
  }
  function scoreGPS(x, complet) {
    var p = x.p, v = trouCourant();
    function compteur(action, lib, val, min, max) {
      function pas(d) {
        return boutonGPS(action, d < 0 ? "−" : "+", "cg-pas", 'data-d="' + d + '" aria-label="' + lib + (d < 0 ? ' en moins' : ' en plus') + '"' +
          ((d < 0 ? val <= min : val >= max) ? " disabled" : ""));
      }
      return '<div class="cg-compteur"><span>' + lib + '</span>' + pas(-1) + '<b>' + val + '</b>' + pas(1) + '</div>';
    }
    return compteur("pt-score", "Score", v[4], scoreMini(v[2], v[3]), 15) +
      compteur("pv-putts", "Putts", v[2], 0, 4) + compteur("pv-penal", "Pénalités", v[3], 0, 3) +
      '<p class="cg-note">' + t(nomScore(v[4], v[5])) + ' · ' + t(cumulPartie(p)) + '</p>' +
      (complet ? '<div class="cg-details-score"><div class="cg-trou-info">' + infosTrouHTML(p, v) +
        recusTrouHTML(p, v) + '</div>' + listeCoupsHTML(coupsDuTrou(p, p.i)) + detailsScoreHTML(p, v, 2) + '</div>' :
        voletGPS("score-complet", "Saisie complète" + (p.joueurs && p.joueurs.length ? " et partenaires" : ""), "large")) +
      '<div class="cg-valider">' + boutonGPS("pt-suiv", p.i === p.n - 1 ? "Terminer la partie" : "Valider et passer au trou " + numeroTrou(p, p.i + 1), "cg-go large", 'id="pt-suiv"') + '</div>';
  }
  function comparaisonGPS(x, pos) {
    if (!x || !x.trou || !pos) return null;
    var c = coneCourant(x,pos), but = c ? c.cible : ui.carteMesure ? ui.carteMesure.q : centrePoly(dePlat(x.trou.g));
    var distance = dist2(pos.q,but), milieu = centrePoly(dePlat(x.trou.g)), axe = axeTir(pos.q,but);
    var fiable = !pos.gps || !!positionStableGPS(POS.hist, Date.now());
    var clubs = modeleCarte().clubs.filter(function (k) { return k.f; }).sort(function (a,b) {
      return Math.abs(a.f.med-distance)-Math.abs(b.f.med-distance);
    });
    var actif = ui.carteClub || (c && c.id);
    var choix = clubs.filter(function (k) { return k.id === actif; }).concat(clubs.filter(function (k) { return k.id !== actif; })).slice(0,3).map(function(k){return Object.assign({},k);});
    choix.forEach(function (k) {
      var pts = k.total ? totauxGPS()[k.id].pts : pointsClub(k.id, true);
      k.n = pts.length;
      k.reste = Math.round(dist2(milieu, [pos.q[0]+axe.u[0]*k.f.med, pos.q[1]+axe.u[1]*k.f.med]));
      k.bilan = fiable ? bilanVisee(pos.q, but, x.trou, pts) : null;
      if (k.bilan && k.bilan.conseil) {
        var v = k.bilan.conseil;
        /* Une arrivée GPS au-delà de l’eau ne prouve pas qu’elle a été franchie en vol. */
        if (traverseesGPS(pos.q,v.q,x.trou).some(function (z) {
          return z.nom === "Eau" && z.debut <= k.f.haut && (k.total || k.f.provisoire || k.f.bas <= z.fin + (pos.pr || 0));
        })) delete k.bilan.conseil;
      }
    });
    return { choix: choix, actif: actif, distance: Math.round(distance), fiable: fiable };
  }
  function comparerHTML(x,pos) {
    var r = comparaisonGPS(x,pos);
    if (!r) return '<p>Place ta balle sur la carte ou attends le GPS.</p>';
    if (r.distance < 25) return '<p>Choisis une cible à au moins 25 m pour comparer les pleins coups.</p>';
    if (!r.choix.length) return switchDistancesGPS() + '<p>Renseigne les distances de tes clubs dans Mon sac pour les comparer.</p>';
    var h = switchDistancesGPS() + obstaclesAxeHTML(x,pos) + '<p class="cg-note">Cible à <b>' + r.distance + ' m</b> · ' + (pos.gps ? (r.fiable ? 'GPS stable' : 'GPS en cours de stabilisation') : 'Balle placée à la main') + (x.trou.est ? ' · Green estimé' : '') + '</p>';
    if (!r.fiable) h += '<p class="cg-note">Projections en pause. Reste immobile pour stabiliser le GPS ou place ta balle à la main.</p>';
    var obstacles = (x.trou.e || []).length || (x.trou.b || []).length;

    if (!obstacles) h += '<p class="cg-note">Aucun obstacle cartographié sur ce trou. Risque inconnu.</p>';
    function taux(b) { return Math.round(100*b.danger/b.n) + ' %'; }
    r.choix.forEach(function (k) {
      var b = k.bilan, attr = 'data-v="' + at(k.id) + '"';
      h += '<div class="cg-option' + (k.id === r.actif ? ' actif' : '') + '">' +
        boutonGPS("gps-choix", '<span>' + t(nomClub(k.id)) + ' · ' + k.f.med + ' m</span><small>Reste ≈ ' + k.reste + ' m ›</small>', 'large', attr);
      h += '<p class="cg-repartition">' + t(k.origine + (k.f.n > 1 ? " · " + k.f.n + " coups · " + libFourchette(k.f) : "")) + '</p>';
      if (r.fiable && obstacles) {
        if (!b) h += '<p>' + k.n + (k.total ? '/10 coups GPS avec cible ou écart latéral</p>' : '/10 coups avec vol et écart latéral</p>');
        else {
          h += '<p><b>' + taux(b) + ' projetés en obstacle</b> · ' + b.danger + ' sur ' + b.n + ' coups</p>' +
            '<div class="cg-barre"><i style="width:' + (100*b.eau/b.n) + '%"></i><i style="width:' + (100*b.sable/b.n) + '%"></i></div>' +
            '<p class="cg-repartition">Eau ' + (b.eauConnue ? b.eau : 'inconnue') + ' · Bunker ' + (b.sableConnu ? b.sable : 'inconnu') + ' · Fairway ou green ' + b.jouable + '</p>';
          if (b.conseil && (!pos.gps || Math.abs(b.conseil.ecart) >= pos.pr)) {
            var dx = b.conseil.ecart;
            h += boutonGPS("gps-viser", 'Viser ' + Math.abs(dx) + ' m à ' + (dx > 0 ? 'droite' : 'gauche') + ' · ' + taux(b) + ' → ' + taux(b.conseil), 'large cg-go', attr + ' data-d="' + dx + '"');
          }
        }
      }
      h += '</div>';
    });
    return h + '<p class="cg-note">Le reste est la distance au centre du green après un coup dans l’axe à ta distance médiane. Les pourcentages rejouent jusqu’à 60 pleins coups sur les obstacles connus. La carte peut être incomplète. Les impacts de vol et les arrêts GPS sont analysés séparément. Le vent n’est pas modélisé.</p>';
  }
  ACTIONS["gps-viser"] = function (el) {
    var x = ctxCarte(), r = comparaisonGPS(x, positionJoueur(x)), id = el.getAttribute("data-v");
    var k = r && r.choix.find(function (p) { return p.id === id; });
    var v = k && k.bilan && k.bilan.conseil;
    if (!v || v.ecart !== Number(el.getAttribute("data-d"))) { majCartePanneau(); return; }
    ui.carteMesure = { pc: x.pc.id, h: x.h, q: v.q };
    ui.carteClub = id; ui.carteZoom = "auto"; ui.carteDispersion = true;
    ACTIONS["gps-retour"]();
  };
  function panneauGPS(x, pos) {
    var v = ui.carteVolet, h = "", titre = "";
    if (!v) return "";
    if (v === "strategie") { titre = "Comparer les clubs"; h = comparerHTML(x,pos); }
    if (v === "score" || v === "score-complet") {
      titre = (v === "score" ? "Score du trou " : "Saisie complète · trou ") + numeroTrou(x.p, x.p.i);
      h = scoreGPS(x, v === "score-complet");
    }
    if (v === "suite") { titre = "À la balle"; h = suiteGPS(x); }
    if (v === "dernier") {
      var joues = coupsDuTrou(x.p, x.p.i), coup = joues[joues.length - 1];
      if (!coup) return "";
      titre = nomClub(coup.c) + (coup.d ? libDistanceCoup(coup) : "");
      h = choixTrajectoireHTML(coup, true) +
        '<p class="cg-note" role="status">Modification enregistrée à chaque choix. Un second appui efface le choix.</p>' +
        boutonGPS("pv-coup", "Tous les détails", "large", 'data-v="' + (joues.length - 1) + '"') +
        boutonGPS("gps-retour", "Retour à la carte", "large cg-go");
    }
    if (v === "relecture") {
      var dernier = historiqueGPS(x).dernier;
      titre = "Dernier passage";
      h = dernier ? relectureGPS(dernier.p,dernier.i,ui.relectureNumero,true) : "";
      h += voletGPS("traces","Retour aux traces","large");
    }
    if (v === "traces") { titre = "Traces du trou " + numeroTrou(x.p,x.p.i); h = optionsTraces(x); }
    if (v === "options") {
      titre = "Carte et GPS";
      h = carteReglagesHTML() +
        (x.trou ? boutonGPS("gps-arcs", "Cercles tous les 50 m · " + (ui.carteArcs ? "oui" : "non"), "large", 'aria-pressed="' + !!ui.carteArcs + '"') : "") +
        (ui.carteMesure ? boutonGPS("gps-effacer", "Effacer la cible", "large") : "") +
        boutonGPS("carte-gps", "Recentrer sur le GPS", "large") +
        boutonGPS("pt-fermer", "Mettre la partie en pause", "large");
    }
    if (v === "clubs") {
      titre = "Choisir un club";
      h = switchDistancesGPS() + '<div class="cg-grille">' + boutonGPS("gps-choix", "Auto", "", 'data-v="" aria-pressed="' + !ui.carteClub + '"') +
        sacActuel().map(function (id) {
          var f = clubCarte(id).f;
          return boutonGPS("gps-choix", t(nomClub(id)) + (f ? '<small>' + f.med + ' m</small>' : ""), "", 'data-v="' + at(id) + '" aria-pressed="' + (ui.carteClub === id) + '"');
        }).join("") + '</div><p class="cg-note">Distances médianes de ton sac. En mode Auto, le club suit la distance visée.</p>';
    }
    if (v === "dangers") {
      titre = "Club et obstacles";
      h = pos ? switchDistancesGPS() + coneHTML(x, pos) : '<p>Place ta balle pour voir les distances.</p>';
    }
    if (v === "coup") {
      titre = "Noter un coup";
      var cs = coupsDuTrou(x.p, x.p.i);
      if (cs.length < 15) {
        h = boutonGPS("gps-depart", icone("position") + " Marquer le départ GPS", "cg-go large", !fixPourCoup(x) ? "disabled" : "") +
          '<p class="cg-note">' + (fixPourCoup(x) ? "Joue, rejoins ta balle, puis marque l’arrivée." : "Reste immobile à côté de la balle. Si le signal reste faible, saisis le coup sans GPS.") + '</p>' +
          boutonGPS("gps-manuel", "Saisir le coup sans GPS", "large");
      }
      if (cs.length) h += '<h4>Coups du trou</h4>' + cs.map(function (c, i) {
        return boutonGPS("pv-coup", t(libCoup(c, i + 1)), "large", 'data-v="' + i + '"');
      }).join("");
      h += '<p class="cg-note">Les coups et le score se valident séparément.</p>';
    }
    return '<div class="cg-voile" data-a="gps-retour"></div><section class="cg-tiroir" role="dialog" aria-modal="true" aria-labelledby="gps-titre">' +
      '<div class="cg-entete">' + (v === "score-complet" ? boutonGPS("gps-volet", icone("retour"), "cg-pas", 'data-v="score" aria-label="Revenir au score rapide"') : "") +
      '<h3 id="gps-titre">' + t(titre) + '</h3>' + boutonGPS("gps-retour", "×", "cg-pas", 'aria-label="Fermer le panneau"') + '</div>' + h + '</section>';
  }
  function fixPourCoup(x) {
    var f = positionJoueur(x);
    var m = f && f.gps && positionStableGPS(POS.hist, Date.now());
    if (!m) return null;
    m.q = projeter(x.carte.o, m.ll[0], m.ll[1]);
    return m;
  }
  function barreGPS(x, pos) {
    var c = coneCourant(x, pos), id = ui.carteClub || (c && c.id), modele = id && clubCarte(id), f = modele && modele.f;
    var suivi = ui.carteSuivi, h = "";
    if (suivi) {
      var d = pos && pos.gps ? Math.round(dist2(suivi.q, pos.q)) : null;
      var stable = fixPourCoup(x), proche = stable && distanceGPS(suivi.ll,stable.ll) <= suivi.pr+stable.pr;
      var action = !stable ? boutonGPS("gps-manuel","Sans GPS") + boutonGPS("gps-affiner","Stabiliser le GPS","cg-go") :
        proche ? (ui.carteMesure ? boutonGPS("gps-but","Garder cette visée","cg-go") : boutonGPS("gps-arrivee","Rejoins ta balle","cg-go","disabled")) :
        suivi.club ? boutonGPS("gps-arrivee","Détails et effet") + voletGPS("suite","Enchaîner","cg-go") : boutonGPS("gps-arrivee","Marquer l’arrivée","cg-go");
      h = '<div class="cg-ligne"><b>' + t((suivi.club ? nomClub(suivi.club) : "Coup en cours") + (d == null ? "" : " · ≈ " + d + " m")) + '</b>' +
        boutonGPS("gps-annuler", "Annuler") + '</div><div class="cg-actions">' +
        action + '</div>';
    } else {
      var texte = (id ? t(nomClub(id)) : "Choisir un club") + (f ? ' <span>· ' + f.med + (modele.total ? ' m GPS' : ' m') + '</span>' : "");
      var estime = c && (c.e.estimeeP || c.e.estimeeL || c.e.estimation);
      h = '<div class="cg-ligne">' + voletGPS("clubs", icone("putt") + '<span>' + texte + '</span>' + icone("chevron"), "cg-club") +
        boutonGPS("gps-dispersion", '<span>Dispersion' + (estime ? '<small>estimée</small>' : '') + '</span><i></i>', "cg-switch",
          'role="switch" aria-checked="' + (!!c && !VUE.zoom && ui.carteDispersion !== false) + '"' + (!c || VUE.zoom ? " disabled" : "")) + '</div>' +
        (x.trou && !ui.carteDessin ?  '<div class="cg-raccourcis">' + voletGPS("strategie", "Comparer les clubs", "cg-comparer") +
          (coupsDuTrou(x.p,x.p.i).length >= 15 ? "" : pos && pos.gps ? boutonGPS(fixPourCoup(x) ? "gps-depart" : "gps-affiner", fixPourCoup(x) ? "Départ GPS" : "Stabiliser", "cg-comparer") : "") + '</div>'  : "") +
        '<div class="cg-actions">' + voletGPS("coup", '<b>＋</b> Noter un coup', "cg-go") +
        voletGPS("score", icone("carteScore") + " Score", "cg-score") + '</div>';
    }
    var liste = coupsDuTrou(x.p, x.p.i), dernier = liste[liste.length - 1];
    if (dernier && !ui.carteDessin) {
      var resume = nomClub(dernier.c) + (dernier.d ? libDistanceCoup(dernier) : "");
      h = voletGPS("dernier", '<span>' + t(resume) + '</span><b>' +
        t(dernier.effet ? nomEffet(dernier.effet) + " · Modifier" : "Ajouter un effet") + ' ›</b>', "cg-dernier") + h;
    }
    return h;
  }
  /* Ne modifier que le champ choisi. La géométrie, l’heure et le départ du coup suivant restent intacts. */
  function corrigerDernierGPS(el, effet) {
    var p = etat.partie, id = el.getAttribute("data-v");
    if (!p || ui.carteVolet !== "dernier" || ui.pvCoup) return;
    var l = coupsDuTrou(p, p.i), c = l[l.length - 1], champ = effet ? "effet" : "cote";
    if (!c || (!effet && c.l != null) || (effet ? EFFETS_COUP : COTES_COUP).indexOf(id) < 0) return;
    if (c[champ] === id) delete c[champ]; else c[champ] = id;
    sauver(); majCartePanneau();
  }
  ACTIONS["gps-effet"] = function (el) { corrigerDernierGPS(el, true); };
  ACTIONS["gps-cote"] = function (el) { corrigerDernierGPS(el, false); };
  function surfaceGPS(x, pos) {
    var info = ui.carteDessin ? carteInfo() : !x.trou ? "" : placerSurCarte(x) ? "Touche la carte pour placer ta balle" :
      ui.cartePhotoKO ? "Photo indisponible · plan du trou" : !ui.carteMesure ? "Touche la carte pour viser" : "";
    var h = '<div class="cg-outils">' + boutonGPS("gps-volet", icone("reglages"), "", 'data-v="options" aria-label="Options de la carte"');
    if (x.trou) {
      h += boutonGPS("gps-zoom", icone(ui.carteZoom === "green" ? "carte" : "drapeau"), "", 'aria-label="' + (ui.carteZoom === "green" ? "Revenir au trou" : "Zoom sur le green") + '"');
      h += boutonGPS("gps-volet", '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5"/></svg>', "cg-traces", 'data-v="traces" aria-label="Traces GPS du trou" aria-pressed="' + !!ui.traceFiltre + '"');
      if (pos) h += boutonGPS("gps-volet", icone("entrainement"), "", 'data-v="dangers" aria-label="Club et obstacles"');
    }
    h += '</div>' + boutonGPS("carte-gps", icone("position"), "cg-recentre", 'aria-label="Recentrer sur le GPS"');
    if (ui.carteDessin) h += boutonGPS("carte-dessin", "Annuler", "cg-reset");
    else if (ui.carteMesure) h += boutonGPS("gps-effacer", "× Cible", "cg-reset");
    if (!info && pos && ui.carteMesure) {
      var z = traverseesGPS(pos.q,ui.carteMesure.q,x.trou)[0];
      if (z && z.debut <= dist2(pos.q,ui.carteMesure.q)) info = z.nom + " · " + z.debut + "–" + z.fin + " m" + (z.surCible ? " · cible dedans" : "");
    }
    if (info) h += '<div class="cg-info">' + t(info) + '</div>';
    var credit = x.carte && x.carte.src === "releve" ? "Relevés du parcours" : "© contributeurs OpenStreetMap";
    return h + '<span class="cg-credit">' + credit + (photoOk(x.carte) ? " · © IGN" : "") + '</span>';
  }
  function cartePanneauHTML() {
    var x = ctxCarte(), p = x.p, v = trouCourant();
    return '<section class="partie cg-gps" role="dialog" aria-modal="true" aria-labelledby="carte-titre">' +
      '<div class="cg-fond"' + (ui.pvCoup || ui.carteVolet ? " inert" : "") + '><div class="cg-haut"><div class="cg-titre">' +
      boutonGPS("carte-fermer", icone("retour"), "", 'aria-label="Revenir à la saisie complète" id="carte-fermer"') +
      '<h3 id="carte-titre">Trou ' + numeroTrou(p, p.i) + ' <span>Par ' + v[5] + '</span></h3><button type="button" data-a="gps-precision" id="cg-signal" title="Vérifier la précision GPS"></button></div>' +
      '<div id="carte-chiffres"></div></div><div class="cg-zone"><div class="carte-plan" id="carte-plan" data-a="carte-toucher"></div>' +
      '<div id="cg-outils"></div><p class="vh" id="carte-info" aria-live="polite"></p></div>' +
      '<div id="cg-bas"></div></div><div id="carte-reglages"></div>' + (ui.pvCoup ? coupPanneauHTML() : "") + '</section>';
  }
  function majCartePanneau() {
    var z = document.getElementById("carte-plan"), x = ctxCarte();
    if (!z || !x) return;
    if (glisseGPS && VUE && VUE.pos && VUE.pos.gps && !positionGPS(x)) glisseGPS = null;
    if (glisseGPS) { glisseGPS.actualiser = true; return; }
    var pos = positionJoueur(x), d = pos && x.trou && distancesGreen(pos.q, dePlat(x.trou.g));
    function mettre(id, html) {
      var el = document.getElementById(id);
      if (el._contenu === html) return;
      var actif = document.activeElement, focus = actif && el.contains(actif);
      var tiroir = el.querySelector(".cg-tiroir"), haut = tiroir ? tiroir.scrollTop : 0;
      el.innerHTML = html; el._contenu = html;
      if (tiroir && el.querySelector(".cg-tiroir")) el.querySelector(".cg-tiroir").scrollTop = haut;
      if (focus) Array.prototype.some.call(el.querySelectorAll("button"), function (b) {
        if (["data-a", "data-v", "data-d"].every(function (k) { return b.getAttribute(k) === actif.getAttribute(k); })) {
          b.focus({ preventScroll: true }); return true;
        }
      });
    }
    var stable = pos && pos.gps && positionStableGPS(POS.hist, Date.now());
    mettre("cg-signal", '<span class="' + (stable ? 'bon' : 'faible') + '">' +
      t(emfEtat(x, pos, d) + (stable ? " · stable" : "")) + '</span>');
    mettre("carte-chiffres", x.trou ? '<div class="emf-grand" aria-label="' + at(emfAria(x, pos, d).replace(". Ouvrir la carte du trou", "")) + '">' + emfChiffres(d) + '</div>' : "");
    mettre("carte-plan", cartePlanHTML());
    mettre("cg-outils", surfaceGPS(x, pos));
    mettre("carte-info", t(carteInfo()));
    mettre("cg-bas", barreGPS(x, pos));
    mettre("carte-reglages", ui.pvCoup ? "" : panneauGPS(x, pos));
    z.closest(".cg-fond").inert = !!(ui.carteVolet || ui.pvCoup);
    if (VUE && (z.clientHeight !== VUE.H || z.clientWidth !== VUE.W)) mettre("carte-plan", cartePlanHTML());
  }
  ACTIONS["carte-ouvrir"] = function () {
    var x = ctxCarte(); if (!x || !x.carte) return;
    ui.pvCoup = null; ui.pvPanneau = "carte"; ui.carteVolet = x.trou ? null : "options";
    rendrePartie(); focusPartie(x.trou ? "#carte-fermer" : '[data-a="gps-retour"]');
  };
  ACTIONS["carte-fermer"] = function () {
    ui.pvPanneau = null; ui.carteVolet = null; ui.carteDessin = null;
    rendrePartie(); focusPartie(".pv-emf");
  };
  ACTIONS["gps-volet"] = function (el) {
    var ancien = ui.carteVolet;
    ui.carteVolet = el.getAttribute("data-v");
    ui.relectureNumero = null;
    if (ancien === "score-complet") ui.pvLong = false;
    if (ui.carteVolet === "score-complet") ui.carteScoreHaut = 0;
    if (ui.carteVolet === "coup" || ui.carteVolet === "strategie") affinerGPS();
    majCartePanneau();
    var panneau = document.querySelector(".cg-tiroir");
    if (panneau) panneau.scrollTop = 0;
    focusPartie(ancien === "score-complet" ? '[data-v="score-complet"]' : '.cg-tiroir button');
  };
  ACTIONS["gps-retour"] = function () {
    var v = ui.carteVolet;
    if (v === "score-complet") { v = "score"; ui.pvLong = false; }
    ui.carteVolet = null; majCartePanneau(); focusPartie('[data-a="gps-volet"][data-v="' + v + '"]');
  };
  ACTIONS["gps-zoom"] = function () { ui.carteZoom = ui.carteZoom === "green" ? "auto" : "green"; majCartePanneau(); };
  ACTIONS["gps-dispersion"] = function () { ui.carteDispersion = ui.carteDispersion === false; majCartePanneau(); };
  ACTIONS["gps-arcs"] = function () { ui.carteArcs = !ui.carteArcs; majCartePanneau(); };
  ACTIONS["gps-effacer"] = function () { ui.carteMesure = null; ui.carteVolet = null; majCartePanneau(); };
  ACTIONS["gps-choix"] = function (el) {
    ui.carteClub = el.getAttribute("data-v") || null;
    ACTIONS["gps-retour"]();
  };
  ACTIONS["gps-manuel"] = function () {
    var x = ctxCarte(), c = coneCourant(x, positionJoueur(x));
    ouvrirCoupCarte((ui.carteSuivi && ui.carteSuivi.club) || ui.carteClub || (c && c.id), null);
  };
  function reprendreDepart(x) {
    var p = x && x.p, d = p && p.departGPS;
    ui.carteSuivi = null;
    if (!d) return;
    if (p.i !== d.i || Date.now()-d.t > 7200000 || d.pr > GPS_PRECISION_COUP || !x.carte) { delete p.departGPS; return; }
    ui.carteSuivi = Object.assign({ q:projeter(x.carte.o,d.ll[0],d.ll[1]) },d);
  }
  function departGPS(x,pos,id) {
    var m = ui.carteMesure;
    return { i:x.p.i, t:Date.now(), ll:pos.ll.slice(), pr:pos.pr, club:id || null,
      butGPS:m && m.pc === x.p.pc && m.h === x.h ? deprojeter(x.carte.o,m.q[0],m.q[1]) : null };
  }
  ACTIONS["gps-depart"] = function () {
    var x = ctxCarte(), pos = fixPourCoup(x);
    if (ui.carteSuivi || coupsDuTrou(x.p,x.p.i).length >= 15) return;
    if (!pos) { ACTIONS["gps-affiner"](); return; }
    var c = coneCourant(x, pos);
    x.p.departGPS = departGPS(x,pos,ui.carteClub || (c && c.id));
    reprendreDepart(x); sauver();
    ui.carteVolet = null; ui.carteMesure = null; ui.traceFiltre = null; ui.carteZoom = "auto"; majCartePanneau();
  };
  ACTIONS["gps-but"] = function () {
    var x = ctxCarte(), s = x.p.departGPS, pos = fixPourCoup(x);
    if (!s || !pos || !ui.carteMesure || distanceGPS(s.ll,pos.ll)>s.pr+pos.pr) return;
    s.butGPS = departGPS(x,pos,s.club).butGPS; reprendreDepart(x);
    ui.carteMesure = null; sauver(); majCartePanneau(); messageEnregistre("Visée associée au coup en cours.");
  };
  ACTIONS["gps-affiner"] = function () { affinerGPS(true); message("Reste immobile quelques secondes à côté de la balle."); };
  ACTIONS["gps-annuler"] = function () { delete etat.partie.departGPS; ui.carteSuivi = null; sauver(); majCartePanneau(); };
  function validerArrivee(suite) {
    var x = ctxCarte(), pos = fixPourCoup(x), suivi = ui.carteSuivi;
    if (!suivi || suivi.i !== x.p.i || ui.pvCoup) return;
    if (!pos) { ACTIONS["gps-affiner"](); majCartePanneau(); return; }
    var d = distanceGPS(suivi.ll, pos.ll);
    if (d <= suivi.pr + pos.pr || d > 400) {
      message(d > 400 ? "Distance supérieure à 400 m. Vérifie la position." : "Déplacement trop faible pour la précision du GPS.");
      return;
    }
    var m = { g: suivi.ll.concat(pos.ll), d:d, precGPS:[suivi.pr,pos.pr], butGPS:suivi.butGPS };
    if (suite != null && suivi.club) {
      m.rapide = true;
      if (suite) {
        if (!CLUB[suite] || coupsDuTrou(x.p,x.p.i).length >= 14) return;
        m.suivant = departGPS(x,pos,suite);
      }
    }
    ouvrirCoupCarte(suivi.club,m);
  }
  ACTIONS["gps-arrivee"] = function () { validerArrivee(null); };
  ACTIONS["gps-suite"] = function (el) {
    if (ui.carteVolet === "suite") validerArrivee(el.getAttribute("data-v"));
  };
  function suiteGPS(x) {
    var s = ui.carteSuivi, pos = fixPourCoup(x);
    if (!s || !pos) return boutonGPS("gps-affiner", "Stabiliser le GPS", "large") + boutonGPS("gps-manuel", "Saisir le coup sans GPS", "large");
    var d = distanceGPS(s.ll,pos.ll);
    if (d <= s.pr+pos.pr || d>400) return '<p>Rejoins ta balle et attends une position stable.</p>';
    var h = '<p><b>' + t(nomClub(s.club)) + ' · ' + d + ' m</b> au total, roule comprise</p>' +
      boutonGPS("gps-arrivee", "Détails et effet", "large") +
      boutonGPS("gps-suite", "Enregistrer et terminer le suivi", "large cg-go", 'data-v=""');
    if (coupsDuTrou(x.p,x.p.i).length < 14) h += '<h4>Enregistrer et enchaîner</h4><p class="cg-note">Choisis le prochain club. L’arrivée devient ton nouveau départ GPS.</p><div class="cg-grille">' +
      modeleCarte().clubs.map(function(k) {
        return boutonGPS("gps-suite",t(nomClub(k.id))+(k.f ? '<small>'+k.f.med+(k.total ? ' m GPS':' m')+'</small>' : ""),"",'data-v="'+at(k.id)+'"');
      }).join("") + '</div>';
    return h + '<p class="cg-note">Enregistrement en plein coup. Tu peux préciser l’effet ensuite sur la carte.</p>';
  }
