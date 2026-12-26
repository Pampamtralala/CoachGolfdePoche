  /* ============================================================
     PARTIE EN DIRECT, À UNE MAIN : pavé géant, coups notés avec club et distance,
     position GPS quand le navigateur la donne, partenaires (mode marqueur),
     écran toujours allumé, vibration à la validation d'un trou.
     ============================================================ */

  /* ---------- Écran allumé ----------
     Verrou d'écran du navigateur ; s'il est refusé (cadre, ancien navigateur), une vidéo muette en boucle. */
  var EVEIL = { verrou: null, video: null, voulu: false };
  function videoEveil() {
    if (EVEIL.video) return EVEIL.video;
    var v = document.createElement("video");
    v.setAttribute("muted", ""); v.muted = true; v.setAttribute("playsinline", ""); v.setAttribute("loop", ""); v.setAttribute("aria-hidden", "true");
    v.setAttribute("title", "Écran allumé");
    v.style.cssText = "position:fixed;left:0;bottom:0;width:1px;height:1px;opacity:.01;pointer-events:none";
    [["webm", MEDIA_EVEIL.webm], ["mp4", MEDIA_EVEIL.mp4]].forEach(function (m) { var s = document.createElement("source"); s.src = m[1]; s.type = "video/" + m[0]; v.appendChild(s); });
    document.body.appendChild(v);
    EVEIL.video = v;
    return v;
  }
  function eveilParVideo() { try { var p = videoEveil().play(); if (p && p.catch) p.catch(function () { /* lecture refusée */ }); } catch (e) { /* vidéo indisponible */ } }
  function garderEcran(oui) {
    EVEIL.voulu = !!oui && etat.ecranAllume !== false;
    if (!EVEIL.voulu) {
      if (EVEIL.verrou) { try { EVEIL.verrou.release(); } catch (e) { /* déjà libéré */ } EVEIL.verrou = null; }
      if (EVEIL.video) { try { EVEIL.video.pause(); } catch (e) { /* rien */ } }
      return;
    }
    if (EVEIL.verrou) return;
    if (navigator.wakeLock && navigator.wakeLock.request) {
      navigator.wakeLock.request("screen").then(function (l) {
        EVEIL.verrou = l;
        l.addEventListener("release", function () { EVEIL.verrou = null; });
      }).catch(eveilParVideo);
    } else eveilParVideo();
  }
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible" && EVEIL.voulu && !EVEIL.verrou) garderEcran(true);
  });
  function vibrer(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* vibration refusée */ } }

  /* ---------- Position GPS ----------
     Refusée dans certains cadres (la page hébergée dans claude.ai, par exemple) : les boutons n'y apparaissent pas. */
  var GPS = { refuse: false };
  function gpsPossible() {
    if (GPS.refuse || !navigator.geolocation) return false;
    try { if (document.featurePolicy && !document.featurePolicy.allowsFeature("geolocation")) return false; } catch (e) { /* pas de politique lisible */ }
    return true;
  }
  /* Position du joueur au moment du toucher : un point reçu dans les 2 dernières secondes, sinon le prochain.
     Trois points de moins de 10 m de précision en six secondes au plus, moyennés : la distance du coup gagne en justesse.
     Plus de repli sur une position ancienne : sans point frais, la mesure échoue et le dit. */
  function prendrePosition(fin) { positionFraiche(fin, { age: 2000, n: 3, prMax: 10, attente: 6000 }); }

  /* ---------- Données du trou ---------- */
  function coupsDuTrou(p, k) { if (!p.coups) p.coups = []; return p.coups[k] || []; }
  /* Longueur du trou : celle notée à la main, sinon celle de la carte GPS (départ → milieu du green). Une seule source affichée. */
  function longueurTrou(p, k) {
    var pc = parcoursDe(p.pc), h = trouPhysique(p, k), m = pc && pc.longueurs ? pc.longueurs[h] || 0 : 0;
    if (m) return m;
    var c = pc ? carteDe(pc.id) : null, l = c ? longueurTrouCarte(c, h) : null;
    return l >= 40 && l <= 700 ? l : 0;
  }
  function nomClub(id) { return CLUB[id] ? CLUB[id].nom.split(",")[0] : ""; }
  /* Green en régulation : sur le green en par moins deux coups, pénalités comprises. */
  function girDe(v) { return v[4] - v[2] <= v[5] - 2 ? 1 : 0; }
  /* Ce qui a été renseigné sur le trou en cours (P03) : une partie commencée avant n'a pas le tableau,
     ses trous déjà notés comptent alors comme renseignés. */
  function marquerRenseigne(bit, on) {
    var p = etat.partie; if (!p) return;
    if (!Array.isArray(p.renseigne)) p.renseigne = p.trous.map(function (x) { return x ? 7 : 0; });
    while (p.renseigne.length < p.n) p.renseigne.push(0);
    p.renseigne[p.i] = on ? (p.renseigne[p.i] | bit) : (p.renseigne[p.i] & ~bit);
  }
  /* Mise en jeu en trois états : non renseignée (rien d'enfoncé), jouable, ratée (et de quel côté) ; puis le club de départ. */
  function mejHTML(p, v) {
    var connu = renseigneTrou(p.renseigne, p.i, RENS_MEJ), j = connu && !!v[0], r = connu && !v[0];
    var h = '<div class="pv-mej" role="group" aria-label="' + at("Mise en jeu" + (connu ? "" : ", non renseignée")) + '"><span>Mise en jeu</span>' +
      '<button type="button" data-a="pv-mej" data-v="j" aria-pressed="' + j + '">Jouable ' + TRAIT + '</button>' +
      '<button type="button" data-a="pv-mej" data-v="r" aria-pressed="' + r + '">Ratée ×</button></div>';
    if (r) h += sousChoix("Ratée où ?", 6, COTES, v);
    return h + sousChoix("Club de départ", 7, CLUBS_DEPART, v);
  }
  function poserTrou(v) {
    var p = etat.partie; v[1] = girDe(v);
    v = assainirTrou(v); if (!v) return null;
    p.trous[p.i] = v;
    return v;
  }
  function nomLie(id) { var x = LIES.filter(function (l) { return l.id === id; })[0]; return x ? x.nom : ""; }
  function nomType(id) { var x = TYPES_COUP.filter(function (l) { return l.id === id; })[0]; return x && id ? x.nom : ""; }
  /* Distance d'un coup avec son statut : « 150 m », « 182 m GPS », « ≈ 150 m (moyenne) », rien si inconnue. */
  function moyennesSac() { var m = mesuresTout(), r = {}; Object.keys(m).forEach(function (id) { var v = moyenneClub(m, id); if (v) r[id] = v; }); return r; }
  function libDistanceCoup(c) {
    var D = distanceCoup(c, moyennesSac());
    return D.statut === "declaree" ? " · " + D.v + " m" : D.statut === "gps" ? " · " + D.v + " m GPS" : D.statut === "estimee" ? " · ≈ " + D.v + " m (moyenne)" : "";
  }
  function nomEffet(id) {
    return id === "droit" ? "Sans effet" : id.charAt(0).toUpperCase() + id.slice(1);
  }
  function resumeTrajectoire(c) {
    var cote = c.l != null ? libLat(c.l).toLowerCase() : c.cote === "centre" ? "dans l’axe" : c.cote ? "à " + c.cote : "";
    return (cote ? " · " + cote : "") + (c.effet ? " · " + nomEffet(c.effet) : "");
  }
  /* Vue depuis la balle. Les cinq choix restent accessibles quel que soit
     le côté final : un fade peut aussi revenir dans l'axe. */
  function choixTrajectoireHTML(C, rapide) {
    var cote = coteCoup(C), effets = EFFETS_COUP.slice();
    if (lateralite() === "G") effets.reverse();
    function choix(action, id, actif, contenu, lib) {
      return '<button type="button" data-a="' + action + '" data-v="' + id + '" aria-pressed="' + actif + '"' +
        (lib ? ' aria-label="' + at(lib) + '"' : '') + '>' + contenu + '</button>';
    }
    var h = '<div class="pv-traj">' + (rapide && C.l != null ? '<p class="aide">Écart mesuré · ' + t(libLat(C.l)) + '</p>' :
      '<p class="pv-etiq">Où finit la balle ?</p>' +
      '<div class="pv-cotes" role="group" aria-label="Arrivée par rapport à la cible">' +
      COTES_COUP.map(function (id, i) {
        return choix(rapide ? "gps-cote" : "pv-cote", id, cote === id, ["Gauche", "Dans l’axe", "Droite"][i]);
      }).join("") + '</div>') + '<p class="pv-etiq">Effet en vol <span>Facultatif</span></p>' +
      '<div class="pv-effets" role="group" aria-label="Effet en vol">' +
      effets.map(function (id, i) {
        var sens = i - 2, x = 20 + sens * 8, nom = nomEffet(id);
        var lib = sens ? nom + ", courbe " + (Math.abs(sens) === 2 ? "forte" : "légère") + " vers la " + (sens < 0 ? "gauche" : "droite") : nom;
        var svg = '<svg viewBox="0 0 40 34" width="40" height="34" aria-hidden="true" focusable="false">' +
          '<path d="M20 31 V2" stroke="currentColor" opacity=".35" stroke-dasharray="2 3"/>' +
          '<path d="M20 31 Q20 9 ' + x + ' 4" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" fill="none"/>' +
          '<circle cx="' + x + '" cy="4" r="3" fill="currentColor"/></svg>';
        return choix(rapide ? "gps-effet" : "pv-effet", id, C.effet === id, svg + '<span>' + nom + '</span>', lib);
      }).join("") + '</div></div>';
    return h;
  }
  function libCoup(c, n) { return n + " · " + (c.t ? nomType(c.t).toLowerCase() + " · " : "") + (c.p && c.p !== "dep" ? nomLie(c.p).toLowerCase() + " · " : "") + nomClub(c.c) + (c.a && c.a !== "plein" ? " " + AMPLITUDES.filter(function (x) { return x.id === c.a; })[0].nom : "") + libDistanceCoup(c) + resumeTrajectoire(c); }
  /* Le score inclut les putts. Les valeurs proposées ne sont pas cumulées. */
  function resumeTrou(p) {
    var x = trousValides(p)[p.i], par = x ? x[5] : trouCourant()[5];
    return "Trou " + numeroTrou(p, p.i) + " · par " + par + (x ? " · " + x[4] + " coups dont " + pluriel(x[2], "putt") : " · en cours");
  }
  function cumulPartie(p) {
    var tr = trousValides(p), s = statsTrous(tr), R = recusPartie(Object.assign({}, p, { trous: tr }));
    return s.T ? (s.N === s.T ? ecartLib(s.S - s.PAR) + (R && R.notes ? " · " + R.points + " pts" : "") : pluriel(s.P, "putt")) + " après " + pluriel(s.T, "trou") : "Trou en cours";
  }
  /* Coups reçus sur le trou en cours et points Stableford du score affiché. */
  function recusTrouHTML(p, v) {
    var R = recusPartie(p); if (!R) return "";
    var r = R.recus[p.i] || 0;
    return '<small class="pv-recus">' + t((r > 0 ? (r > 1 ? r + " coups reçus" : "1 coup reçu") : r < 0 ? "1 coup rendu" : "Pas de coup reçu") + " · " + pluriel(pointsStableford(v[4], v[5], r), "point")) + '</small>';
  }

  /* Mêmes champs et mêmes actions sur la carte et sur le pavé. */
  function infosTrouHTML(p, v) {
    var lg = longueurTrou(p, p.i);
    return '<button class="pv-info" type="button" data-a="pv-par" aria-label="' + at("Par " + v[5] + ". Toucher pour passer au par " + (v[5] === 5 ? 3 : v[5] + 1)) + '"><small>Par</small><b>' + v[5] + '</b></button>' +
      (ui.pvLong ? '<form class="pv-long" data-f="pv-long" novalidate><label class="vh" for="pv-long">Longueur du trou en mètres</label><input id="pv-long" type="text" inputmode="numeric" maxlength="3" autocomplete="off" value="' + (lg || "") + '" placeholder="m"><button class="btn" type="submit">OK</button></form>'
        : '<button class="pv-info" type="button" data-a="pv-long" aria-label="' + at(lg ? "Longueur : " + lg + " mètres. Toucher pour corriger" : "Longueur du trou inconnue. Toucher pour la noter") + '"><small>Longueur</small><b>' + (lg ? lg + '<i>m</i>' : '?') + '</b></button>');
  }
  function listeCoupsHTML(coups) {
    /* Coups : club et distance, qui nourrissent le sac */
    return '<div class="pv-coups"><div class="pv-coups-tete"><h3>Coups</h3><small>' + t(coups.length ? pluriel(coups.length, "coup") + " enregistré" + (coups.length > 1 ? "s" : "") : "Club, direction et effet") + '</small></div>' +
      (coups.length ? '<ol class="pv-coups-liste">' + coups.map(function (c, i) { return '<li><button class="puce neutre" type="button" data-a="pv-coup" data-v="' + i + '">' + '<span>' + t(libCoup(c, i + 1)) + '</span>' + icone("chevron") + '</button></li>'; }).join("") + '</ol>' : '') +
      '<button class="btn pv-coup-ajout" type="button" data-a="pv-coup" data-v="-1">' + '+ ' + t("Noter le coup " + (coups.length + 1)) + '</button></div>';

  }
  function detailsScoreHTML(p, v, niv) {
    var detail = etat.detail, expr = niv === 0;
    var h =
      /* Putting (P08), en Standard et en Expert : longueur du premier putt, puis second putt difficile. Facultatifs. */
      (!expr && v[2] ? '<div class="pv-putt1">' + sousChoix("Premier putt (facultatif)", 8, v.length >= 11 ? PUTT1B : PUTT1, v) +
        (v[2] >= 2 && v.length >= 11 ? sousChoix("Second putt difficile, laissé par le premier ?", 11, ["", "Oui"], v) : "") + '</div>' : '') +
      (!expr && v[5] >= 4 ? mejHTML(p, v) : '') +
      (!expr ? '<p class="aide pv-gir">' + t("Green en régulation : " + (v[1] ? "oui" : "non") + ", déduit du score et des putts.") + '</p>' : '');

    /* Erreurs évitables : la double approche se marque d'un toucher ; le trois-putts court se déduit du premier putt ou se marque. */
    var court = premierPuttMoins(v, 5), p3auto = v[2] >= 3 && court === true, p3 = p3auto || (v[2] >= 3 && (v[9] & EVIT_PUTT3));
    if (niv === 2) h += '<div class="pv-evit" role="group" aria-label="Erreurs évitables"><h3>Erreurs évitables</h3><div class="pv-evit-l">' +
      '<button type="button" class="pv-evit-b" data-a="pv-evit" data-v="' + EVIT_DOUBLE + '" aria-pressed="' + !!(v[9] & EVIT_DOUBLE) + '">Double approche<small>deux coups pour rejoindre le green</small></button>' +
      '<button type="button" class="pv-evit-b" data-a="pv-evit" data-v="' + EVIT_PUTT3 + '" aria-pressed="' + !!p3 + '"' + (v[2] < 3 || p3auto ? " disabled" : "") + '>3 putts à moins de 5 m<small>' + t(v[2] < 3 ? "avec 3 putts ou plus" : p3auto ? "déduit du premier putt" : "premier putt court") + '</small></button>' +
      (v[3] ? '<p class="pv-evit-pen">' + t(pluriel(v[3], "pénalité") + " comptée" + (v[3] > 1 ? "s" : "")) + '</p>' : '') + '</div></div>';

    /* Mode marqueur */
    if (p.joueurs && p.joueurs.length) {
      h += '<div class="pv-joueurs"><h3>Partenaires</h3>' + p.joueurs.map(function (j, n) {
        var s = j.s[p.i], val = s == null ? v[5] : s;
        return '<div class="pv-joueur" role="group" aria-label="' + at(j.nom) + '"><span>' + t(j.nom) + '</span>' +
          '<button class="pv-pm petit" type="button" data-a="pv-joueur" data-j="' + n + '" data-d="-1" aria-label="' + at(j.nom + " : un coup de moins") + '"' + (val <= 1 ? " disabled" : "") + '>−</button>' +
          '<button class="pv-j-val' + (s == null ? " vide" : "") + '" type="button" data-a="pv-joueur" data-j="' + n + '" data-d="0" aria-label="' + at(j.nom + (s == null ? " : score à noter, toucher pour noter le par" : " : " + s)) + '">' + val + '</button>' +
          '<button class="pv-pm petit" type="button" data-a="pv-joueur" data-j="' + n + '" data-d="1" aria-label="' + at(j.nom + " : un coup de plus") + '"' + (val >= 15 ? " disabled" : "") + '>+</button></div>';
      }).join("") + '</div>';
    }

    /* Détails facultatifs */
    if (niv === 2) h += '<details class="pv-plus"' + (detail ? " open" : "") + '><summary data-a="pt-detail">Plus de détails</summary>' +
      (v.length >= 11 ? sousChoix("Bunker près du green", 10, ["", "Sorti sur le green", "Resté à côté"], v) : "") + '</details>';
    return h;
  }

  /* ---------- Le pavé ---------- */
  function paveHTML() {
    if (ui.pvPanneau === "carte") return cartePanneauHTML();
    var p = etat.partie, v = trouCourant(), dernier = p.i === p.n - 1, pc = parcoursDe(p.pc);
    var h = '<section class="partie pave' + (etat.ecranClair ? " clair" : "") + '" role="dialog" aria-modal="true" aria-labelledby="pt-titre">' +
      '<div class="pv-haut"><header class="pv-barre"><button class="fermer" type="button" data-a="pt-fermer">Fermer</button>' +
      '<p class="pv-cumul" aria-live="polite">' + t((pc ? pc.nom + " · " : "") + cumulPartie(p)) + '</p>' +
      '<button class="pt-theme" type="button" data-a="pt-theme" aria-pressed="' + !!etat.ecranClair + '" aria-label="Écran clair, pour le plein soleil">' + icone(etat.ecranClair ? "lune" : "soleil") + '</button></header>' +
      '<div class="pv-trou"><h2 id="pt-titre">Trou <span class="main">' + numeroTrou(p, p.i) + '</span></h2>' +
      infosTrouHTML(p, v) +
      '</div>' + bandeHTML(p) + '</div>';

    var niv = niveauSaisie();
    h += '<div class="pv-corps">' + (niv === 2 ? listeCoupsHTML(coupsDuTrou(p, p.i)) : '') + emfLigneHTML() + (niv === 2 ? sjcLigneHTML() : '') + planDuTrou(p) +
      '<div class="pv-score" role="group" aria-label="Score du trou"><button class="pv-pm" type="button" data-a="pt-score" data-d="-1" aria-label="Un coup de moins"' + (v[4] <= scoreMini(v[2], v[3]) ? " disabled" : "") + '>−</button>' +
      '<p aria-live="polite"><span class="pv-score-lib">Score du trou</span><span class="main">' + v[4] + '</span><small>' + t(nomScore(v[4], v[5])) + '</small>' + recusTrouHTML(p, v) + '</p>' +
      '<button class="pv-pm" type="button" data-a="pt-score" data-d="1" aria-label="Un coup de plus"' + (v[4] >= 15 ? " disabled" : "") + '>+</button></div>' +
      '<div class="pv-duo"><div class="pv-putts" role="group" aria-label="Putts"><span>Putts</span>' +
      '<button class="pv-pm petit" type="button" data-a="pv-putts" data-d="-1" aria-label="Un putt de moins"' + (v[2] <= 0 ? " disabled" : "") + '>−</button>' +
      '<b class="main" aria-live="polite">' + (v[2] >= 4 ? "4+" : v[2]) + '</b>' +
      '<button class="pv-pm petit" type="button" data-a="pv-putts" data-d="1" aria-label="Un putt de plus"' + (v[2] >= 4 ? " disabled" : "") + '>+</button></div>' +
      '<div class="pv-penal-bloc"><button class="pv-penal" type="button" data-a="pv-penal" data-d="1"' + (v[3] >= 3 ? " disabled" : "") + ' aria-label="' + at("Pénalité ou drop : un coup de plus" + (v[3] ? ". " + v[3] + " déjà noté" + (v[3] > 1 ? "es" : "e") : "")) + '">' +
      '<span>Pénalités · ' + v[3] + '</span><b>+1</b></button>' +
      (v[3] ? '<button class="pv-penal-moins" type="button" data-a="pv-penal" data-d="-1" aria-label="Retirer une pénalité">−1</button>' : '') + '</div></div>' +
      detailsScoreHTML(p, v, niv);
    h += '<div class="ligne-liens"><button class="lien" type="button" data-a="pv-eveil" aria-pressed="' + (etat.ecranAllume !== false) + '">' + (etat.ecranAllume !== false ? "Écran toujours allumé" : "Garder l’écran allumé") + '</button>' +
      (dernier ? "" : '<button class="lien" type="button" data-a="pt-terminer">Terminer la partie ici</button>') + '</div>' +
      (nbSaisis(p) ? '' : '<p class="pt-cumul">Score et putts sont déjà proposés : un toucher pour corriger, un pour valider. Tu peux aussi glisser le doigt vers la gauche pour valider.</p>');
    h += '<p class="aide pv-etat-score">' + t(p.validation[p.i] === "confirme" ? "Score confirmé" : "Vérifie le score proposé avant de valider.") + '</p>';
    h += '<div class="pv-mode trois" role="group" aria-label="Niveau de saisie">' + MODES_SAISIE.map(function (x) {
      return '<button type="button" data-a="mode-saisie" data-v="' + x.id + '" aria-pressed="' + (modeSaisie() === x.id) + '">' + x.t + '</button>';
    }).join("") + '</div>' + (p.edition ? '<p class="aide">' + t("Tu complètes une partie déjà enregistrée : elle sera remplacée quand tu la termineras. « Fermer » garde l'originale telle quelle.") + '</p>' : '') + '</div>';

    h += '<footer class="pv-pied"><button class="btn" type="button" data-a="pt-prec"' + (p.i === 0 ? " disabled" : "") + ' aria-label="' + at(p.i === 0 ? "Trou précédent" : "Revenir au trou " + numeroTrou(p, p.i - 1)) + '">' + (p.i === 0 ? "‹" : "‹ " + numeroTrou(p, p.i - 1)) + '</button>' +
      '<button class="btn principal" type="button" data-a="pt-suiv" id="pt-suiv">' + (dernier ? "Terminer la partie" : t("Valider et passer au " + numeroTrou(p, p.i + 1))) + '</button></footer>';
    if (ui.pvCoup) h += coupPanneauHTML();
    else if (ui.pvPanneau === "sjc") h += sjcPanneauHTML();
    else if (ui.pvPanneau === "strat") h += stratPanneauHTML();
    return h + '</section>';
  }

  /* Club de départ des détails du trou (1 driver, 2 bois, 3 hybride, 4 fer ou wedge) d'après un club du sac. */
  function clubDepartDe(id) { return id === "dr" ? 1 : /^b/.test(id) ? 2 : /^h/.test(id) ? 3 : CLUB[id] ? 4 : 0; }
  /* Position de la balle d'après la carte GPS : bunker ou fairway, quand le départ du coup est marqué dedans. */
  function lieDepuisCarte(g) {
    var x = ctxCarte(); if (!g || g[0] == null || !x || !x.trou) return null;
    var q = projeter(x.carte.o, g[0], g[1]), dans = function (k) { return (x.trou[k] || []).some(function (f) { return pointDansPoly(q, dePlat(f)); }); };
    return dans("b") ? "bk" : dans("f") ? "fw" : null;
  }

  /* ---------- Panneau d'un coup ---------- */
  function coupPanneauHTML() {
    var p = etat.partie, C = ui.pvCoup, n = C.i < 0 ? coupsDuTrou(p, p.i).length + 1 : C.i + 1, club = CLUB[C.c], gps = gpsPossible();
    var h = '<div class="pv-voile" aria-hidden="true"></div><div class="pv-panneau coup" role="dialog" aria-modal="true" aria-labelledby="pv-coup-titre">' +
      '<div class="pv-coup-entete"><h3 id="pv-coup-titre">' + t("Coup " + n + " · trou " + numeroTrou(p, p.i)) + '</h3><button class="fermer" type="button" data-a="pv-coup-annuler" aria-label="Fermer la saisie du coup">Fermer</button></div>';
    var plusH = '<p class="pv-etiq">Balle</p><div class="pv-choix" role="group" aria-label="Position de la balle">' + LIES.map(function (x) {
        return '<button type="button" data-a="pv-lie" data-v="' + x.id + '" aria-pressed="' + (C.p === x.id) + '">' + t(x.nom) + '</button>';
      }).join("") + '</div>' +
      '<p class="pv-etiq">Coup</p><div class="pv-choix" role="group" aria-label="Type de coup">' + TYPES_COUP.map(function (x) {
        return '<button type="button" data-a="pv-type" data-v="' + x.id + '" aria-pressed="' + ((C.t || "") === x.id) + '"' + (x.aide ? ' title="' + at(x.aide) + '"' : '') + '>' + t(x.nom) + '</button>';
      }).join("") + '</div>' +
      (C.t || LIES_HORS_SAC.indexOf(C.p) >= 0 ? '<p class="aide">' + t("Ce coup ne compte pas dans les distances de ton sac.") + '</p>' : '');
    var sac = sacJeu(), autres = CLUBS.filter(function (c) { return sac.indexOf(c.id) < 0; }).map(function (c) { return c.id; });
    h += '<p class="pv-etiq">Club</p><div class="pv-clubs" role="group" aria-label="Club joué">' + sac.map(function (id) {
        var fo = fourchetteDe(id);
        return '<button type="button" data-a="pv-club" data-id="' + id + '" aria-pressed="' + (C.c === id) + '" aria-label="' + at(nomClub(id) + (fo ? ", " + libFourchette(fo) : "")) + '">' + t(courtSac(CLUB[id]).replace(/^(\d)$/, "Fer $1")) + (fo ? '<small>' + t(libFourchette(fo).replace(" m", "")) + '</small>' : '') + '</button>';
      }).join("") + '</div>';
    /* Les autres clubs restent accessibles, repliés : un club absent du sac s'y ajoute quand on le joue. */
    if (autres.length) h += '<details class="pv-autres"' + (C.autres || autres.indexOf(C.c) >= 0 ? " open" : "") + '><summary data-a="pv-autres">' + t(sacCompose() ? "Un club qui n'est pas dans ton sac" : "Autres clubs") + '</summary><div class="pv-clubs petit" role="group" aria-label="Autres clubs">' +
      autres.map(function (id) { return '<button type="button" data-a="pv-club" data-id="' + id + '" aria-pressed="' + (C.c === id) + '">' + t(courtSac(CLUB[id]).replace(/^(\d)$/, "Fer $1")) + '</button>'; }).join("") + '</div>' +
      (sacCompose() ? "" : '<p class="aide">' + t("La liste du haut : les clubs que tu as déjà mesurés. Compose ton sac dans « Mon sac » pour la fixer.") + '</p>') + '</details>';
    if (club) {
      var el = ellipseDe(C.c);
      h += choixTrajectoireHTML(C);
      h += '<details class="pv-ecart"' + (C.ecartOuvert ? " open" : "") + '><summary data-a="pv-ecart">' +
        t(C.l == null ? "Préciser l’écart en mètres" : "Écart · " + libLat(C.l)) + '</summary>' +
        poseurHTML({ ell: el, ctx: "coup", l: C.l, dd: C.d != null && el ? C.d - el.d : 0, titre: "Écart latéral à la cible" }) + '</details>';
    }
    var moyC = club && (C.a || "plein") === "plein" ? moyenneClub(mesuresTout(), C.c) : null;
    h += '<div class="pv-dist"><label for="pv-dist">Distance (m) · facultative</label><div class="pv-dist-reglage">' +
      [-5, -1].map(function (d) { return '<button class="pv-pm petit" type="button" data-a="pv-dist" data-d="' + d + '" aria-label="' + at(Math.abs(d) + " mètre" + (d < -1 ? "s" : "") + " de moins") + '">' + d + '</button>'; }).join("") +
      '<input id="pv-dist" type="text" inputmode="numeric" maxlength="3" autocomplete="off" data-i="pv-dist" value="' + (C.d || "") + '" placeholder="' + (moyC ? "moy. " + moyC : "m") + '" aria-describedby="pv-dist-aide">' +
      [1, 5].map(function (d) { return '<button class="pv-pm petit" type="button" data-a="pv-dist" data-d="' + d + '" aria-label="' + at(d + " mètre" + (d > 1 ? "s" : "") + " de plus") + '">+' + d + '</button>'; }).join("") + '</div></div>';
    h += '<p class="aide" id="pv-dist-aide">' + t(C.source === "gps" ? "Total GPS, roule comprise. Une saisie manuelle indique le vol seul." : moyC ? "À défaut, la moyenne du club sert uniquement d’estimation." : "Laisse vide si tu ne connais pas la distance.") + '</p>';
    if (club && club.fam === "w") {
      plusH += '<p class="pv-etiq">Amplitude</p><div class="pv-amplitudes" role="group" aria-label="Amplitude du swing">' + [{ id: "plein", nom: "Plein" }].concat(AMPLITUDES.slice().reverse()).map(function (am) {
        return '<button type="button" data-a="pv-amplitude" data-v="' + am.id + '" aria-pressed="' + ((C.a || "plein") === am.id) + '">' + t(am.nom) + '</button>';
      }).join("") + '</div>';
    }
    if (gps) {
      var g = C.g || [];
      plusH += '<div class="pv-gps"><button class="btn" type="button" data-a="pv-gps" data-v="a">' + (g[0] != null ? "Départ marqué " + TRAIT : "Marquer le départ") + '</button>' +
        '<button class="btn" type="button" data-a="pv-gps" data-v="b"' + (g[0] == null ? " disabled" : "") + '>' + (g[2] != null ? "Arrivée marquée " + TRAIT : "Marquer l’arrivée") + '</button></div>' +
        '<p class="aide" id="pv-gps-etat" aria-live="polite">' + t(C.gpsMsg || "Marque ta position à la balle, puis là où elle s'arrête : la distance se remplit seule.") + '</p>';
    } else if (GPS.refuse || navigator.geolocation) {
      plusH += '<p class="aide">' + t("La position GPS n'est pas accessible ici : saisis la distance au compteur ou à la carte du parcours.") + '</p>';
    }
    /* UX09 : club, direction et distance d'abord ; position, type de coup, amplitude et GPS repliés, avec leur valeur
       affichée dans le titre. Rien n'est choisi à la place du joueur : la position vient du départ ou de la carte GPS. */
    var lieNom = (LIES.filter(function (x) { return x.id === C.p; })[0] || {}).nom, typeNom = (TYPES_COUP.filter(function (x) { return x.id === (C.t || ""); })[0] || {}).nom;
    var resumePlus = [lieNom ? "Balle : " + lieNom.toLowerCase() : "Balle : non notée", typeNom && C.t ? typeNom.toLowerCase() : "", club && club.fam === "w" && C.a && C.a !== "plein" ? "amplitude notée" : "", gps && C.g && C.g[0] != null ? "GPS" : ""].filter(Boolean).join(" · ");
    var ouvrirPlus = C.plus || !!C.t || (C.a && C.a !== "plein") || (C.i >= 0 && C.p && C.p !== "dep");
    h += '<details class="pv-plus-coup"' + (ouvrirPlus ? " open" : "") + '><summary data-a="pv-plus-coup">' + t("Plus de détails") + '<small>' + t(resumePlus) + '</small></summary>' + plusH + '</details>';
    h += '<p class="erreur" id="pv-coup-err" role="alert" hidden></p><div class="pv-panneau-pied">' +
      '<button class="btn" type="button" data-a="pv-coup-annuler">Annuler</button>' +
      (C.i >= 0 ? '<button class="btn danger" type="button" data-a="pv-coup-suppr">Supprimer</button>' : '') +
      '<button class="btn principal" type="button" data-a="pv-coup-ok" id="pv-coup-ok">Enregistrer</button></div></div>';
    return h;
  }

  /* ---------- Actions du pavé ---------- */
  function rePave(sel) { sauver(); rendrePartie(); if (sel) focusPartie(sel); }
  ACTIONS["pv-putts"] = function (el) {
    var p = etat.partie; if (!p) return;
    var v = trouCourant().slice(), d = parseInt(el.getAttribute("data-d"), 10), np = Math.max(0, Math.min(4, v[2] + d));
    if (np === v[2]) return;
    /* Un putt de plus ou de moins change le score d'autant : le nombre de coups jusqu'au green ne bouge pas. */
    v[4] = Math.max(1 + np + v[3], Math.min(15, v[4] + (np - v[2]))); v[2] = np;
    if (np < 3 && v.length >= 11) v[9] &= ~EVIT_PUTT3;
    poserTrou(v); rePave('[data-a="pv-putts"][data-d="' + d + '"]:not([disabled]), [data-a="pv-putts"]:not([disabled])');
  };
  ACTIONS["pv-penal"] = function (el) {
    var p = etat.partie; if (!p) return;
    var v = trouCourant().slice(), d = parseInt(el.getAttribute("data-d"), 10), nx = Math.max(0, Math.min(3, v[3] + d));
    if (nx === v[3]) return;
    v[4] = Math.max(1 + v[2] + nx, Math.min(15, v[4] + (nx - v[3]))); v[3] = nx;
    poserTrou(v); rePave(d > 0 ? '[data-a="pv-penal"][data-d="1"]' : '[data-a="pv-penal"]');
  };
  /* Mise en jeu : un second appui sur le choix enfoncé la remet à « non renseignée ». */
  ACTIONS["pv-mej"] = function (el) {
    var p = etat.partie; if (!p) return;
    var choix = el.getAttribute("data-v"), v = trouCourant().slice(), connu = renseigneTrou(p.renseigne, p.i, RENS_MEJ);
    var deja = connu && (choix === "j" ? !!v[0] : !v[0]);
    if (deja) { v[0] = 1; v[6] = 0; marquerRenseigne(RENS_MEJ, false); }
    else { v[0] = choix === "j" ? 1 : 0; if (v[0]) v[6] = 0; marquerRenseigne(RENS_MEJ, true); }
    poserTrou(v); rePave('[data-a="pv-mej"][data-v="' + choix + '"]');
  };
  /* Le par passe de 3 à 4 à 5 ; le score garde le même écart au par. */
  ACTIONS["pv-par"] = function () {
    var p = etat.partie; if (!p) return;
    var v = trouCourant().slice(), np = v[5] === 5 ? 3 : v[5] + 1;
    v[4] = Math.max(1 + v[2] + v[3], Math.min(15, v[4] + (np - v[5]))); v[5] = np;
    if (np === 3) { v[7] = 0; v[0] = 1; v[6] = 0; }
    poserTrou(v); memoriserPar(p, p.i); rePave('[data-a="pv-par"]');
  };
  ACTIONS["pv-long"] = function () { if (!etat.partie) return; ui.pvLong = true; rendrePartie(); var i = document.getElementById("pv-long"); if (i) { i.focus(); i.select(); } };
  FORMULAIRES["pv-long"] = function (form) {
    var p = etat.partie, pc = p && parcoursDe(p.pc); ui.pvLong = false;
    var brut = form.querySelector("#pv-long").value.trim(), v = /^\d{2,3}$/.test(brut) ? parseInt(brut, 10) : 0;
    if (pc) {
      if (!pc.longueurs) pc.longueurs = pc.pars.map(function () { return 0; });
      pc.longueurs[trouPhysique(p, p.i)] = v >= 40 && v <= 700 ? v : 0;
    }
    rePave('[data-a="pv-long"]');
  };
  ACTIONS["pv-evit"] = function (el) {
    var p = etat.partie; if (!p) return;
    var b = parseInt(el.getAttribute("data-v"), 10), v = trouOnze(trouCourant().slice());
    if (b !== EVIT_DOUBLE && b !== EVIT_PUTT3) return;
    v[9] ^= b; poserTrou(v); rePave('[data-a="pv-evit"][data-v="' + b + '"]');
  };
  ACTIONS["pv-joueur"] = function (el) {
    var p = etat.partie; if (!p || !p.joueurs) return;
    var j = p.joueurs[parseInt(el.getAttribute("data-j"), 10)], d = parseInt(el.getAttribute("data-d"), 10); if (!j) return;
    var par = trouCourant()[5], s = j.s[p.i];
    j.s[p.i] = d === 0 ? (s == null ? par : s) : Math.max(1, Math.min(15, (s == null ? par : s) + d));
    rePave('[data-a="pv-joueur"][data-j="' + el.getAttribute("data-j") + '"][data-d="' + d + '"]:not([disabled])');
  };
  ACTIONS["pv-eveil"] = function () {
    etat.ecranAllume = etat.ecranAllume === false;
    garderEcran(etat.ecranAllume !== false);
    rePave('[data-a="pv-eveil"]');
  };

  /* ---------- Actions du panneau d'un coup ---------- */
  function ouvrirCoupCarte(id, mesure) { ouvrirCoup(-1, id, mesure); }
  ACTIONS["pv-coup"] = function (el) { ouvrirCoup(parseInt(el.getAttribute("data-v"), 10)); };
  function ouvrirCoup(i, id, mesure) {
    var p = etat.partie; if (!p) return;
    var l = coupsDuTrou(p, p.i), c = i >= 0 ? l[i] : null;
    if (i < 0 && l.length >= 15) { message("15 coups déjà notés."); return; }
    if (ui.pvPanneau === "carte" && ui.carteVolet !== "score-complet") ui.carteVolet = null;
    if (i >= 0 && !c) return;
    var prec = i < 0 ? l[l.length - 1] : l[i - 1];
    /* Le départ d'un coup reprend l'arrivée du coup précédent, quand elle a été marquée. */
    var reprise = prec && prec.g && prec.g[2] != null && prec.precGPS && prec.precGPS[1] <= GPS_PRECISION_COUP;
    var g = c && c.g ? c.g.slice() : (reprise ? [prec.g[2], prec.g[3], null, null] : null);
    var precDepart = c && c.g ? c.precGPS && c.precGPS[0] : reprise ? prec.precGPS[1] : null;
    ui.pvCoup = c ? { i: i, c: c.c, d: c.dm ? null : c.d, a: c.a, g: g, l: c.l != null ? c.l : null, cote: c.cote, effet: c.effet, p: c.p || null, t: c.t || "",
        precGPS:c.precGPS, butGPS:c.butGPS, precDepart:precDepart, source: c.source || "inconnu", distanceType: c.distanceType || "inconnu", mesureLe: c.mesureLe || null }
      : { i: -1, c: null, d: null, a: "plein", g: g, precDepart:precDepart, l: null, p: l.length ? lieDepuisCarte(g) : "dep", t: "",
        source: "inconnu", distanceType: "inconnu", mesureLe: null };
    if (id && CLUB[id]) ui.pvCoup.c = id;
    if (mesure) {
      Object.assign(ui.pvCoup, mesure, { precDepart: mesure.precGPS[0], source: "gps", distanceType: "total", mesureLe: Date.now() });
      if (l.length) ui.pvCoup.p = lieDepuisCarte(mesure.g);
      if (mesure.rapide) { ACTIONS["pv-coup-ok"](); return; }
    }
    ui.pvRetour = i >= 0 ? '[data-a="pv-coup"][data-v="' + i + '"]' : '[data-a="pv-coup"][data-v="-1"]';
    rendrePartie();
    focusPartie(ui.pvCoup.c ? '[data-a="pv-club"][aria-pressed="true"]' : '[data-a="pv-club"]');
  };
  function fermerCoup() {
    var sel = ui.pvRetour || "#pt-suiv"; ui.pvCoup = null; ui.pvRetour = null;
    rendrePartie(); focusPartie(sel + ", #pt-suiv");
  }
  ACTIONS["pv-coup-annuler"] = fermerCoup;
  ACTIONS["pv-lie"] = function (el) {
    var C = ui.pvCoup, v = el.getAttribute("data-v"); if (!C) return;
    C.p = C.p === v ? null : v;
    rendrePartie(); focusPartie('[data-a="pv-lie"][data-v="' + v + '"]');
  };
  ACTIONS["pv-type"] = function (el) {
    var C = ui.pvCoup, v = el.getAttribute("data-v") || ""; if (!C) return;
    C.t = v;
    rendrePartie(); focusPartie('[data-a="pv-type"][data-v="' + v + '"]');
  };
  ACTIONS["pv-autres"] = function () { var C = ui.pvCoup; if (C) C.autres = !C.autres; };
  ACTIONS["pv-plus-coup"] = function () { var C = ui.pvCoup; if (C) C.plus = !C.plus; };
  ACTIONS["pv-club"] = function (el) {
    var C = ui.pvCoup, id = el.getAttribute("data-id"); if (!C || !CLUB[id]) return;
    var avant = C.c; C.c = id;
    if (CLUB[id].fam !== "w") C.a = "plein";
    /* Pas de distance pré-remplie : la moyenne du sac est un repère affiché en grisé, jamais une mesure. */
    if (avant !== id) { rendrePartie(); focusPartie('[data-a="pv-club"][data-id="' + id + '"]'); }
  };
  ACTIONS["pv-ecart"] = function (el) {
    if (ui.pvCoup) ui.pvCoup.ecartOuvert = !el.parentNode.open;
  };
  ACTIONS["pv-cote"] = function (el) {
    var C = ui.pvCoup, id = el.getAttribute("data-v");
    if (!C || COTES_COUP.indexOf(id) < 0) return;
    C.cote = coteCoup(C) === id ? null : id;
    C.l = null;
    rendrePartie(); focusPartie('[data-a="pv-cote"][data-v="' + id + '"]');
  };
  ACTIONS["pv-effet"] = function (el) {
    var C = ui.pvCoup, id = el.getAttribute("data-v");
    if (!C || EFFETS_COUP.indexOf(id) < 0) return;
    C.effet = C.effet === id ? null : id;
    rendrePartie(); focusPartie('[data-a="pv-effet"][data-v="' + id + '"]');
  };
  ACTIONS["pv-amplitude"] = function (el) {
    var C = ui.pvCoup; if (!C) return;
    C.a = el.getAttribute("data-v");
    rendrePartie(); focusPartie('[data-a="pv-amplitude"][data-v="' + C.a + '"]');
  };
  SAISIES["pv-dist"] = function (el) {
    var C = ui.pvCoup; if (!C) return;
    var v = el.value.trim(); C.d = /^\d{1,3}$/.test(v) ? parseInt(v, 10) : null;
    C.demande = null; C.gpsMsg = ""; C.g = null; C.precDepart = C.precGPS = C.butGPS = null;
    C.source = C.d != null ? "manuel" : "inconnu";
    C.distanceType = C.d != null ? "carry" : "inconnu"; C.mesureLe = C.d != null ? Date.now() : null;
  };
  ACTIONS["pv-dist"] = function (el) {
    var C = ui.pvCoup; if (!C) return;
    C.d = Math.max(1, Math.min(400, (C.d || moyenneClub(mesuresTout(), C.c) || 100) + parseInt(el.getAttribute("data-d"), 10)));
    C.demande = null; C.gpsMsg = ""; C.g = null; C.precDepart = C.precGPS = C.butGPS = null; C.source = "manuel"; C.distanceType = "carry"; C.mesureLe = Date.now();
    var i = document.getElementById("pv-dist"); if (i) i.value = C.d;
  };
  ACTIONS["pv-gps"] = function (el) {
    var C = ui.pvCoup, k = el.getAttribute("data-v"); if (!C || (k === "b" && (!C.g || C.g[0] == null))) return;
    C.gpsMsg = "Mesure en cours. Reste immobile quelques secondes…"; var e = document.getElementById("pv-gps-etat"); if (e) e.textContent = C.gpsMsg;
    var demande = C.demande = {};
    positionFraiche(function (pos, prec, err) {
      if (ui.pvCoup !== C || C.demande !== demande) return;
      if (!pos) { C.gpsMsg = GPS.refuse ? "Position refusée. Saisis la distance." : "Position instable. Reste immobile et réessaie à découvert."; rendrePartie(); focusPartie('[data-a="pv-gps"][data-v="' + k + '"], #pv-dist'); return; }
      if (prec > GPS_PRECISION_COUP) { C.gpsMsg = "GPS trop imprécis. Réessaie à découvert."; rendrePartie(); return; }
      var g = C.g ? C.g.slice() : [null, null, null, null];
      if (k === "a") {
        if (C.source === "gps") { C.d = null; C.source = "inconnu"; C.distanceType = "inconnu"; C.mesureLe = null; }
        C.butGPS = null; C.precGPS = null; C.precDepart = prec; g[0] = pos[0]; g[1] = pos[1]; g[2] = null; g[3] = null; C.gpsMsg = "Départ marqué. Marque l'arrivée quand tu es à la balle."; }
      else {
        g[2] = pos[0]; g[3] = pos[1];
        var d = distanceGPS([g[0], g[1]], [g[2], g[3]]);
        if (!C.precDepart || C.precDepart > GPS_PRECISION_COUP) {
          C.gpsMsg = "Marque un nouveau départ précis avant de mesurer l’arrivée."; rendrePartie(); return;
        }
        if (d <= C.precDepart + prec) {
          g[2] = null; g[3] = null; C.gpsMsg = "Coup trop court pour la précision du GPS."; rendrePartie(); return;
        }
        if (d >= 1 && d <= 400) { C.precGPS = [C.precDepart,prec]; C.d = d; C.source = "gps"; C.distanceType = "total"; C.mesureLe = Date.now(); }
        else { C.gpsMsg = "Distance hors limites. Vérifie les deux positions."; rendrePartie(); return; }
        C.gpsMsg = "Distance totale mesurée de " + d + " m, roule comprise.";
      }
      C.g = g; rendrePartie(); focusPartie(k === "a" ? '[data-a="pv-gps"][data-v="b"]' : "#pv-coup-ok");
    }, { stable: true, age: 2000, n: 3, prMax: GPS_PRECISION_COUP, attente: 9000 });
  };
  ACTIONS["pv-coup-ok"] = function () {
    var p = etat.partie, C = ui.pvCoup; if (!p || !C) return;
    var err = document.getElementById("pv-coup-err");
    if (!C.c) { if (err) { err.textContent = "Choisis le club joué."; err.hidden = false; } focusPartie('[data-a="pv-club"]'); return; }
    if (C.d != null && !(C.d >= 1 && C.d <= 400)) { if (err) { err.textContent = "Distance entre 1 et 400 m, ou laisse vide."; err.hidden = false; } focusPartie("#pv-dist"); return; }
    var coup = { c: C.c, d: C.d || null, a: C.a || "plein", g: C.g && C.g[0] != null && C.g[2] != null ? C.g.slice() : null,
      source: C.d != null ? (C.source || "inconnu") : "inconnu",
      distanceType: C.d != null ? (C.distanceType || "inconnu") : "inconnu",
      mesureLe: C.d != null ? (C.mesureLe || null) : null };
    if (coup.g && coup.source === "gps") {
      if (C.precGPS) coup.precGPS = C.precGPS.slice();
      if (C.butGPS) coup.butGPS = C.butGPS.slice();
    }
    if (C.l != null) coup.l = C.l;
    else if (C.cote) coup.cote = C.cote;
    if (C.effet) coup.effet = C.effet;
    if (C.p) coup.p = C.p;
    if (C.t) coup.t = C.t;
    /* Identifiant stable : celui du coup modifié, sinon un nouveau. */
    var ancien = C.i >= 0 && p.coups && p.coups[p.i] ? p.coups[p.i][C.i] : null;
    if (ancien && ancien.x) coup.x = 1;
    if (ancien && ancien.ok && ancien.d === coup.d && ancien.c === coup.c) coup.ok = 1;
    coup.id = ancien && idValide(ancien.id, "c") ? ancien.id : nouvelId("c");
    /* Un club joué qui n'est pas dans le sac composé y entre (dans la limite de la règle). */
    var ajoute = sacCompose() && sacActuel().indexOf(C.c) < 0 && sacActuel().length < 13;
    if (ajoute) fixerSac(sacActuel().concat([C.c]));
    if (!p.coups) p.coups = [];
    var l = (p.coups[p.i] || []).slice();
    if (C.i >= 0) l[C.i] = coup; else l.push(coup);
    p.coups[p.i] = l.slice(0, 15);
    var n = C.i >= 0 ? C.i + 1 : l.length;
    if (n === 1 && coup.g) apprendreDepart([coup.g[0], coup.g[1]]);
    /* Le club choisi explicitement sur le trou reste prioritaire. */
    if (n === 1) synchroniserClubDepart(p, coup);
    if (p.trous[p.i] && p.trous[p.i][4] < minimumCoups(p, p.i, p.trous[p.i])) p.validation[p.i] = "suggere";
    if (C.i < 0) {
      if (C.suivant) p.departGPS = C.suivant;
      else delete p.departGPS;
      reprendreDepart(ctxCarte());
      if (ui.carteVolet !== "score-complet") { ui.carteMesure = null; ui.carteClub = null; }
    }
    ui.pvCoup = null; ui.pvRetour = null;
    sauver(); rendrePartie(); focusPartie('[data-a="pv-coup"][data-v="-1"]');
    if (C.rapide) messageEnregistre(nomClub(coup.c) + " · " + coup.d + " m enregistrés" + (C.suivant ? " · Suivi " + nomClub(C.suivant.club) : ""));
    else if (ajoute) message(nomClub(coup.c) + " ajouté à ton sac.");
    else if (!coup.d) message("Coup noté, distance inconnue.");
    else if (coup.d && coupPlein(coup) && coup.distanceType !== "total") message(nomClub(coup.c) + " : " + coup.d + " m notés. Ton sac est à jour.");
    else if (coup.d && coup.distanceType === "total") message("Distance totale GPS enregistrée : elle ne remplace pas ta distance de vol.");
    else if (coup.d) message("Coup noté. Il ne compte pas dans les distances du sac.");
  };
  function synchroniserClubDepart(p, coup) {
    var v = trouCourant().slice(), i = p.i;
    if (!p.clubAuto) p.clubAuto = [];
    if (!p.clubAuto[i] && (renseigneTrou(p.renseigne, i, RENS_CLUB) && v[7])) return;
    var fam = coup && (!coup.p || coup.p === "dep") && v[5] >= 4 ? clubDepartDe(coup.c) : 0;
    if (!fam && !p.clubAuto[i]) return;
    p.clubAuto[i] = !!fam; v[7] = fam; marquerRenseigne(RENS_CLUB, !!fam); poserTrou(v);
  }
  ACTIONS["pv-coup-suppr"] = function () {
    var p = etat.partie, C = ui.pvCoup; if (!p || !C || C.i < 0) return;
    var l = (p.coups[p.i] || []).slice(); l.splice(C.i, 1); p.coups[p.i] = l;
    if (C.i === 0 && p.clubAuto && p.clubAuto[p.i]) synchroniserClubDepart(p, null);
    ui.pvCoup = null; ui.pvRetour = null;
    sauver(); rendrePartie(); focusPartie('[data-a="pv-coup"][data-v="-1"]');
  };

  /* ---------- Bandeau du trou en cours, en haut de toutes les pages ---------- */
  function bandeauPartieHTML() {
    var p = etat.partie; if (!p) return "";
    var s = statsTrous(trousValides(p)), tot = s.T && s.N === s.T ? ecartLib(s.S - s.PAR) : "";
    return '<button class="bandeau-partie" type="button" data-a="pt-reprendre" aria-label="' + at("Partie en cours. " + resumeTrou(p) + (tot ? ". Total " + tot : "") + ". Reprendre la saisie") + '">' +
      icone("partie") + '<span class="bp-txt">' + t(resumeTrou(p)) + '</span>' + (tot ? '<span class="bp-total main">' + tot + '</span>' : '') + icone("chevron") + '</button>';
  }

  /* ---------- Départ : partenaires du mode marqueur ---------- */
  function joueursDepartHTML() {
    var d = ui.depart, l = d.joueurs || [];
    return '<fieldset class="champ dp-joueurs"><legend>Mode marqueur <small>facultatif</small></legend>' +
      '<p class="aide">Note aussi le score de tes partenaires, jusqu’à trois.</p>' +
      (l.length ? '<ul class="releves">' + l.map(function (n, i) { return '<li><button class="puce neutre" type="button" data-a="dp-joueur-suppr" data-v="' + i + '" aria-label="' + at("Retirer " + n) + '">' + t(n) + ' <span aria-hidden="true">×</span></button></li>'; }).join("") + '</ul>' : '') +
      (l.length < 3 ? '<div class="duo"><input id="dp-joueur" type="text" maxlength="20" autocomplete="off" aria-label="Prénom du partenaire" placeholder="Prénom"><button class="btn" type="button" data-a="dp-joueur-ajout">Ajouter</button></div>' : '') + '</fieldset>';
  }
  ACTIONS["dp-joueur-ajout"] = function () {
    var d = ui.depart, i = document.getElementById("dp-joueur"); if (!d || !i) return;
    var nom = texteCourt(i.value, 20); if (!nom) { i.focus(); return; }
    d.joueurs = (d.joueurs || []).concat([nom]).slice(0, 3);
    rendre(); var n = document.getElementById("dp-joueur") || app.querySelector('[data-a="pt-nouvelle"]'); if (n) n.focus({ preventScroll: true });
  };
  ACTIONS["dp-joueur-suppr"] = function (el) {
    var d = ui.depart, i = parseInt(el.getAttribute("data-v"), 10); if (!d || !d.joueurs) return;
    d.joueurs.splice(i, 1); rendre(); var n = document.getElementById("dp-joueur"); if (n) n.focus({ preventScroll: true });
  };
