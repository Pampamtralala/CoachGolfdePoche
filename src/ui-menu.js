  /* ============================================================
     NAVIGATION : cinq rubriques dans une barre (en bas sur téléphone, à gauche sur grand écran),
     et une recherche qui mène à chaque fonction de l'appli.
     ============================================================ */
  /* V4-05 : Accueil (synthèse) · Performance (analyse) · Jouer (collecte) · Sac (clubs) · Activité (historique).
     Les identifiants internes des pages ne changent pas (bilan, parcours, journal…) : seuls les noms et les adresses
     publiques changent. Le coaching (programme, exercices, défis, badges) est rangé dans le profil (en-tête). */
  var RUBRIQUES = [
    { id: "accueil", nom: "Accueil", ico: "accueil", pages: ["accueil"] },
    { id: "bilan", nom: "Performance", ico: "stats", pages: ["bilan"] },
    { id: "parcours", nom: "Jouer", ico: "drapeau", pages: ["parcours"], principal: true },
    { id: "sac", nom: "Sac", ico: "sac", pages: ["sac"] },
    { id: "journal", nom: "Activité", ico: "carnet", pages: ["journal"] }
  ];
  /* Pages rangées sous le profil (bouton de l'en-tête) : aucune entrée de la barre n'est marquée. */
  var PAGES_PROFIL = ["profil", "practice", "exercices"];
  function rubriqueDe(page) { var r = RUBRIQUES.filter(function (x) { return x.pages.indexOf(page) >= 0; })[0]; return r ? r.id : null; }
  /* Sous-navigation de Performance : statistiques et questions sur ses données. */
  function sousNavAnalysesHTML(actif) {
    if (actif === "practice" || actif === "exercices") return sousNavCoachingHTML(actif);
    var l = [{ v: "bilan", lib: "Statistiques" }, { a: "ens-ouvrir", lib: "Enseignements" }, { a: "an-ouvrir", lib: "Comprendre mon jeu" }];
    return '<nav class="filtres sous-nav" aria-label="Performance">' + l.map(function (x) {
      var on = x.v === actif;
      return '<button class="puce neutre" type="button" data-a="' + (x.a || "onglet") + '"' + (x.v ? ' data-v="' + x.v + '"' : '') + (on ? ' aria-pressed="true" aria-current="page"' : '') + '>' + t(x.lib) + '</button>';
    }).join("") + '</nav>';
  }
  /* Sous-navigation du coaching, rangé dans le profil : retour au profil, programme, exercices et défis. */
  function sousNavCoachingHTML(actif) {
    var l = [{ v: "practice", lib: "Programme" }, { v: "exercices", lib: "Exercices et défis" }];
    return '<nav class="filtres sous-nav" aria-label="Coaching"><button class="puce neutre" type="button" data-a="onglet" data-v="profil">' + icone("retour") + t("Profil") + '</button>' + l.map(function (x) {
      var on = x.v === actif;
      return '<button class="puce neutre" type="button" data-a="onglet" data-v="' + x.v + '"' + (on ? ' aria-pressed="true" aria-current="page"' : '') + '>' + t(x.lib) + '</button>';
    }).join("") + '</nav>';
  }
  /* rendre() appelle toujours rendreMenu : c'est désormais la barre de navigation. */
  function rendreMenu(visible) {
    var b = document.getElementById("barre");
    if (!b) return;
    document.body.classList.toggle("avec-barre", !!visible);
    if (!visible) { b.hidden = true; b.innerHTML = ""; return; }
    b.hidden = false;
    var r = rubriqueDe(ui.onglet);
    b.innerHTML = '<span class="barre-marque" aria-hidden="true">' + logoGolfHTML() + 'Coach de poche</span><ul>' + RUBRIQUES.map(function (x) {
      return '<li><button class="barre-item' + (x.principal ? ' principal' : '') + '" type="button" data-a="onglet" data-v="' + x.id + '"' + (r === x.id ? ' aria-current="page"' : '') + '>' +
        icone(x.ico) + '<span>' + t(x.nom) + '</span></button></li>';
    }).join("") + '</ul>';
  }

  /* ---------- Toutes les fonctions, avec une recherche ---------- */
  function fonctions() {
    var pt = etat.partie, pc = etat.parcours.length, ids = clubsNavigables();
    var fiches = ids.map(function (id) {
      return { a: "sac-fiche-club", id: id, t: id === "putter" ? "Putter" : nomClub(id), k: id + " fiche distance dispersion" };
    });
    return [
      { g: "Accueil", l: [
        pt ? { a: "partie-rapide", t: "Reprendre au trou " + numeroTrou(pt, pt.i), k: "gps coup carte geolocalisation obstacles strategie effet" } : null,
        { p: "accueil", t: "Accueil : tendances et dernière partie", k: "accueil tableau de bord resume chiffres cles" }] },
      { g: "Performance", l: [
        { p: "bilan", t: "Tableau de bord des statistiques", k: "stats chiffres cles tendances index estime" },
        { p: "bilan", s: "rb-putting", t: "Putting et trois putts", k: "putter statistiques green premier putt" },
        { p: "bilan", s: "rb-trous", t: "Mes trous difficiles", k: "trous noirs parcours" },
        { a: "effets-recherche", t: "Effets et trajectoires par club", k: "effet slice fade hook draw direction droite gauche vol dispersion" },
        { a: "ens-ouvrir", t: "Enseignements : ce que disent mes données", k: "enseignements insights constats points forts vigilance erreurs records progression" },
        { a: "an-ouvrir", t: "Comprendre mon jeu : poser une question", k: "question comprendre analyse pourquoi mieux trois putts driver gauche droite club regulier trou difficile parcours forme" },
        { a: "md-ouvrir", t: "Mes données : vérifier, corriger, sauvegarder", k: "donnees qualite provenance exclure corriger correction sauvegarde export restaurer" },
        { p: "bilan", s: "notes", t: "Ton jeu sur 100", k: "notes jauges priorite semaine" },
        { p: "bilan", s: "sg", t: "Objectif d’index et estimation des coups gagnés", k: "strokes gained coups gagnés perdus estimation cible" },
        { p: "bilan", s: "evitables", t: "Erreurs évitables", k: "penalites double approche trois putts" },
        { p: "bilan", s: "releves", t: "Relevés détaillés", k: "constats premier putt" },
        { p: "bilan", s: "defauts", t: "Tes défauts", k: "slice hook diagnostic" },
        { p: "bilan", s: "carte", t: "Ta carte de jeu", k: "domaines palier" }] },
      { g: "Profil · Coaching", l: [
        { p: "practice", t: "Programme et séance du jour", k: "progresser plan cycle semaine entrainement calendrier" },
        { p: "exercices", t: "Bibliothèque d’exercices", k: "progresser exercices drills" },
        { p: "exercices", s: "defis", t: "Défis", k: "challenge chrono putting record" },
        { p: "practice", s: "badges", t: "Badges de progression", k: "recompenses succes" },
        { a: "fin-cycle", t: "Faire le bilan du cycle", k: "fin cycle nouveau plan" }] },
      { g: "Jouer", l: [
        pt ? null : { a: "recherche-ancienne", t: "Saisir une ancienne partie", k: "historique ajouter date score" },
        { p: "parcours", s: "niveau-saisie", t: "Niveau de saisie", k: "mode expert express standard noter coups strategie choix club cible" },
        { p: "parcours", s: pc ? "c-parcours" : "c-carte", t: "Parcours, repères et cartes GPS", k: "slope sss stableford handicap traces hors ligne photos aeriennes obstacles geolocalisation" },
        pt ? null : { a: "partie-rapide", t: "Lancer une partie", k: "nouvelle partie carte score express detaillee partenaires marqueur" },
        etat.parcours.length ? { p: "parcours", s: "c-parcours", t: "Mes parcours", k: "golf trous meilleurs pires dangers" } : null,
        { a: "carte-nouveau", t: "Carte GPS : ajouter mon golf", k: "gps green distance entree milieu fond openstreetmap carte parcours" },
        { a: "cond-ouvrir", t: "Conditions du jour", k: "vent temperature meteo" }] },
      { g: "Sac", l: [
        { p: "sac", t: "Sac et distances", k: "clubs fourchette dispersion ecarts trous" },
        { p: "sac", s: "st-clubs", t: "Statistiques et comparaison des clubs", k: "profil club comparer direction arrivees departs comparateur" },
        { a: "sac-composer", t: "Configuration du sac : composition et lofts", k: "composer configuration clubs wedges loft reglages" },
        { p: "sac", s: "c-wedges", t: "Matrice de wedges", k: "amplitudes petit jeu" },
        etat.carnet.series.length ? { p: "sac", s: "c-historique", t: "Séries de practice archivées", k: "series balles practice archive" } : null
      ].concat(fiches) },
      { g: "Activité", l: [
        etat.parties.length ? { p: "journal", s: "c-parties", t: "Tableau de mes parties", k: "score correction modifier historique" } : null,
        { a: "voir-traces", t: "Revoir mes coups GPS", k: "traces historique trajectoires replay" },
        { p: "journal", t: "Chronologie et mes parties", k: "historique cartes scores image partage" },
        { a: "j-ouvrir", t: "Bilans, notes et rapports", k: "journal bilan mois trimestre saison rapport export import csv notes forme meteo" }] },
      { g: "Profil", l: [
        { a: "ac-profil", t: "Mon index, ma main et mon prénom", k: "index declare actuel profil officiel" },
        { p: "profil", t: "Profil et objectif d’index", k: "moi index prenom lieux" },
        { p: "profil", s: "donnees", t: "Sauvegarde et données", k: "moi export import code synchronisation" },
        { a: "modifier", t: "Modifier mes réponses", k: "moi questionnaire profil" }] }
    ].map(function (g) { g.l = g.l.filter(Boolean); return g; });
  }
  function sansAccent(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); }
  function rechercheHTML() {
    return '<div class="feuille recherche" role="dialog" aria-modal="true" aria-labelledby="f-titre" id="feuille">' +
      '<header class="feuille-tete"><div><p class="surtitre">Coach de poche</p><h2 id="f-titre">Toutes les fonctions</h2></div><button class="fermer" type="button" data-a="fermer-feuille" id="f-fermer">Fermer</button></header>' +
      '<label class="recherche-champ"><span class="vh">Rechercher une fonction</span>' + icone("loupe") +
      '<input id="recherche-q" type="search" data-i="recherche" autocomplete="off" placeholder="Putting, slice, fer 7, carte…"></label>' +
      '<div id="recherche-l">' + fonctions().map(function (g) {
        return '<section class="recherche-groupe"><h3>' + t(g.g) + '</h3><ul>' + g.l.map(function (x) {
          return '<li data-k="' + at(sansAccent(g.g + " " + x.t + " " + (x.k || ""))) + '"><button type="button" class="recherche-item" data-a="fonction"' +
            (x.id ? ' data-id="' + at(x.id) + '"' : '') + (x.a ? ' data-v="' + x.a + '"' : ' data-p="' + x.p + '"' + (x.s ? ' data-s="' + x.s + '"' : '')) + '><span>' + t(x.t) + '</span>' + icone("chevron") + '</button></li>';
        }).join("") + '</ul></section>';
      }).join("") + '<p class="vide-recherche" hidden>Aucune fonction ne correspond. Essaie un autre mot.</p></div></div>';
  }
  ACTIONS.recherche = function () { ui.feuille = { recherche: true }; ui.feuilleVue = false; ui.retourFocus = document.activeElement; rendreFeuille(); var q = document.getElementById("recherche-q"); if (q) q.focus({ preventScroll: true }); };
  ACTIONS.menu = ACTIONS.recherche;
  SAISIES.recherche = function (el) {
    var q = sansAccent(el.value).trim().split(/\s+/).filter(Boolean), n = 0;
    document.querySelectorAll("#recherche-l li[data-k]").forEach(function (li) {
      var ok = q.every(function (m) { return li.getAttribute("data-k").indexOf(m) >= 0; }); li.hidden = !ok; if (ok) n++;
    });
    document.querySelectorAll("#recherche-l .recherche-groupe").forEach(function (g) { g.hidden = !g.querySelector("li:not([hidden])"); });
    var v = document.querySelector("#recherche-l .vide-recherche"); if (v) v.hidden = n > 0;
  };
  ACTIONS.fonction = function (el) {
    var act = el.getAttribute("data-v"), page = el.getAttribute("data-p"), sec = el.getAttribute("data-s");
    var q = document.getElementById("recherche-q");
    if (act === "effets-recherche" && q) {
      var effet = EFFETS_COUP.find(function (id) { return id !== "droit" && sansAccent(q.value).indexOf(id) >= 0; });
      if (effet) el.setAttribute("data-effet", effet);
    }
    ui.feuille = null; ui.feuilleVue = false; rendreFeuille();
    if (act === "an-ouvrir") { ouvrirComprendre("#rb-questions"); return; }
    if (act) { if (ACTIONS[act]) ACTIONS[act](el); return; }
    allerA(page, sec);
  };
  ACTIONS["recherche-ancienne"] = function (el) {
    allerOnglet("parcours", true); ACTIONS["dp-ancienne"](el);
  };
  ACTIONS["effets-recherche"] = function (bouton) {
    var l = partiesFiltrees(), F = filtresStats(), demande = bouton.getAttribute("data-effet");
    var effets = l.flatMap(function (p) { return (p.coups || []).flat(); }).reverse()
      .filter(function (c) { return c && c.effet && CLUB[c.c]; });
    var trouve = effets.find(function (c) { return !demande || c.effet === demande; });
    if (trouve || effets.length) F.club = (trouve || effets[0]).c;
    F.club2 = "";
    allerA("sac", "st-clubs");
    var el = document.querySelector("#st-clubs .club-effets");
    if (el) {
      el.open = true; el.scrollIntoView({ block: "center" });
      if (demande && !trouve) message("Aucun " + demande + " dans la sélection. Voici les autres effets enregistrés.");
    } else message("Pour noter un effet, ouvre le détail du coup après le choix du club.");
  };
  ACTIONS["voir-traces"] = function () {
    allerOnglet("journal", true);
    for (var i = etat.parties.length - 1; i >= 0; i--) {
      if (!listeReplay(etat.parties[i]).length) continue;
      ui.feuille = { partie: i }; rendreFeuille();
      var a = document.querySelector("#feuille .replay-archive");
      if (a) { a.open = true; a.scrollIntoView({ block: "start" }); }
      return;
    }
    message("Aucune trace enregistrée. Sur la carte, marque le départ GPS puis l’arrivée à la balle.");
  };
  /* Va à une page, et à une de ses sections (ouverte si elle se replie). */
  function allerA(page, sec) {
    if (page === "journal") ui.journalTableau = sec === "c-parties";
    if (page === "exercices" && sec === "defis") ui.filtre.d = "tous";
    if (sec === "c-parcours" && !etat.parcours.length) sec = "c-carte";
    if (sec) ui.plis[sec] = true;
    /* V4-S05 : les statistiques par club ont quitté Performance pour Sac ; les anciens liens y mènent. */
    if (page === "bilan" && sec === "st-clubs") page = "sac";
    /* V4-09 : la qualité des données est dans le profil (Mes données). */
    if (page === "bilan" && sec === "qualite-donnees") { page = "profil"; ui.plis["qualite-donnees"] = true; }
    /* UX06 : une section d'Analyses vit dans une rubrique ; on ouvre la bonne. */
    if (page === "bilan" && sec && rubriqueDeSection(sec) && ui.rubrique !== rubriqueDeSection(sec)) { ui.rubrique = rubriqueDeSection(sec); if (ui.onglet === "bilan") rendre(); }
    /* V4-S02 : une section de Sac vit dans un onglet ; on ouvre le bon. */
    if (page === "sac" && sec && ongletSacDeSection(sec) && ongletSac() !== ongletSacDeSection(sec)) { ui.sacOnglet = ongletSacDeSection(sec); if (ui.onglet === "sac") rendre(); }
    allerOnglet(page, !sec);
    if (sec) allerSection(sec);
    var cible = sec && document.getElementById(sec);
    if (cible && sec === "c-historique") cible.querySelector("details").open = true;
    var f = cible ? cible.querySelector("h2 button, h2, button") : app.querySelector("h1");
    if (f) { if (!f.hasAttribute("tabindex") && f.tagName !== "BUTTON") f.setAttribute("tabindex", "-1"); f.focus({ preventScroll: true }); }
  }
  ACTIONS["aller-a"] = function (el) { allerA(el.getAttribute("data-v"), el.getAttribute("data-s")); };
  /* Anciennes commandes du menu, gardées pour les liens existants. */
  ACTIONS["menu-aller"] = ACTIONS["aller-a"];
  ACTIONS["menu-action"] = function (el) { var f = ACTIONS[el.getAttribute("data-v")]; if (f) f(el); };
  function ouvrirMenu() { ACTIONS.recherche(); }
  function fermerMenu() { ui.menu = false; }
