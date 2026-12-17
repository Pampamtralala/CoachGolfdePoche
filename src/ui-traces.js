  /* Les coups GPS décrivent l'arrêt de la balle. Ils ne servent jamais
     à annoncer qu'un obstacle peut être franchi en vol. */
  var cacheTotaux = {};
  function totauxGPS() {
    var p = etat.partie, hist = partiesAnalyse();
    if (cacheTotaux.hist === hist && cacheTotaux.p === p && cacheTotaux.maj === etat.maj) return cacheTotaux.clubs;
    var clubs = {};
    (p && !p.edition ? hist.concat([p]) : hist).forEach(function (pt) {
      (pt.coups || []).forEach(function (cs) {
        (cs || []).forEach(function (c) {
          if (!c || !coupPlein(c) || (c.a && c.a !== "plein")) return;
          var point = pointTotalGPS(c);
          if (point) (clubs[c.c] || (clubs[c.c] = [])).push(point);
        });
      });
    });
    Object.keys(clubs).forEach(function (id) {
      var pts = clubs[id].slice(-60), ds = pts.map(function (p) { return p.d; });
      clubs[id] = { ds:ds, f:fourchette(ds), pts:pts.filter(function (p) { return p.l != null; }) };
    });
    cacheTotaux = { hist:hist, p:p, maj:etat.maj, clubs:clubs };
    return clubs;
  }
  var cacheModele = {};
  function modeleCarte() {
    var c = cacheModele;
    if (c.etat === etat && c.maj === etat.maj && c.p === etat.partie && c.mode === ui.modeDistanceGPS) return c.val;
    var val = calculerModeleCarte();
    cacheModele = {etat:etat,maj:etat.maj,p:etat.partie,mode:ui.modeDistanceGPS,val:val};
    return val;
  }
  function calculerModeleCarte() {
    var D = decisionDistances(), gps = totauxGPS(), sac = sacActuel();
    var disponibles = sac.some(function (id) { return gps[id] && gps[id].f && gps[id].f.n >= 3; });
    var total = disponibles && (ui.modeDistanceGPS === "total" || (!ui.modeDistanceGPS &&
      !sac.some(function(id) { return D.provenance[id] && D.provenance[id].source === "observée" && D.provenance[id].n >= 3; })));
    return { total:total, disponibles:disponibles, clubs:sac.map(function (id) {
      var mesures = total ? (gps[id] ? gps[id].ds : []) : D.clubs[id] || [];
      var f = total ? gps[id] && gps[id].f : fourchette(mesures);
      var source = D.provenance[id];
      return { id:id, total:total, f:total && f && f.n<3 ? null : f, mesures:mesures,
        origine:total ? "GPS · roule comprise" : source && source.source === "référence" ? "Référence" :
          source && source.source === "héritée" ? "Ancienne mesure" : "Vol renseigné" };
    }) };
  }
  function clubCarte(id) {
    return modeleCarte().clubs.find(function (k) { return k.id === id; });
  }
  function ellipseCarte(k) {
    var pts = k.total ? totauxGPS()[k.id].pts : pointsClub(k.id,true);
    return ellipseClub(k.mesures, pts.map(function (c) { return c.l; }), indexNiveau(etat.profil));
  }
  function switchDistancesGPS() {
    var m = modeleCarte();
    return '<div class="cg-modes" role="group" aria-label="Type de distance">' +
      boutonGPS("gps-mode-dist","Vol / référence","",'data-v="vol" aria-pressed="' + !m.total + '"') +
      boutonGPS("gps-mode-dist","Total GPS","",'data-v="total" aria-pressed="' + m.total + '"' + (m.disponibles ? "" : " disabled")) + '</div>' +
      '<p class="cg-note">' + (m.total ? "Distance jusqu’à l’arrêt, roule comprise. Le GPS ne mesure pas le survol d’un obstacle." :
      m.disponibles ? "Distances de vol ou références du sac." : "Total GPS disponible dès 3 pleins coups GPS avec le même club.") + '</p>';
  }
  ACTIONS["gps-mode-dist"] = function (el) {
    ui.modeDistanceGPS = el.getAttribute("data-v");
    var k = clubCarte(ui.carteClub);
    if (!k || !k.f) ui.carteClub = null;
    majCartePanneau();
    focusPartie('[data-a="gps-mode-dist"][data-v="'+ui.modeDistanceGPS+'"]');
  };
  function obstaclesAxeHTML(x,pos) {
    if (!pos || !x.trou) return "";
    var but = ui.carteMesure ? ui.carteMesure.q : centrePoly(dePlat(x.trou.g));
    var zones = traverseesGPS(pos.q,but,x.trou).filter(function(z){ return z.debut <= dist2(pos.q,but)+15; });
    if (!zones.length) return "";
    return '<div class="cg-axe"><b>Sur la ligne de visée</b>' + zones.slice(0,4).map(function(z){
      return '<div><span>' + z.nom + (z.surCible ? " · cible dedans" : "") + '</span><b>' + z.debut + ' – ' + z.fin + ' m</b></div>';
    }).join("") + '<small>Bords cartographiés, sans marge de sécurité.</small></div>';
  }

  /* Les segments relient deux relevés, jamais une trajectoire de vol mesurée. */
  var cacheTraces = {};
  function historiqueGPS(x) {
    var hist = partiesAnalyse();
    if (cacheTraces.hist === hist && cacheTraces.trou === x.trou && cacheTraces.p === x.p && cacheTraces.h === x.h) return cacheTraces;
    var l = [], dernier;
    hist.forEach(function (p) {
      if (p.pc !== x.p.pc || (p.id && p.id === x.p.id)) return;
      (p.coups || []).forEach(function(cs,i) {
        if (trouPhysique(p,i) !== x.h) return;
        var segments = tracesGolf(cs,x.carte.o,x.trou);
        if (!segments.length) return;
        if (!dernier || p.d >= dernier.p.d) dernier = {p:p,i:i};
        l = l.concat(segments);
      });
    });
    cacheTraces = { hist:hist, trou:x.trou, h:x.h, p:x.p, l:l.slice(-60), dernier:dernier };
    return cacheTraces;
  }
  function tracesActives(x) {
    var l = tracesGolf(coupsDuTrou(x.p,x.p.i),x.carte.o,x.trou);
    if (ui.traceFiltre === "ici") return { live:l, passe:[] };
    return { live:l, passe:historiqueGPS(x).l.filter(function(s) { return ui.traceFiltre === "*" || ui.traceFiltre === s.club; }) };
  }
  function traitsGPS(l,S,passe,actif) {
    return l.slice().sort(function(a,b){return Number(a.numero===actif)-Number(b.numero===actif);}).map(function(s) {
      var a = S(s.dep), b = S(s.fin), sel = actif === s.numero, gris = actif && !sel;
      var col = passe ? "#82f6ff" : gris ? "#f5fff7" : "#caff52";
      var h = '<g class="trace-gps" opacity="'+(gris ? 0.62 : 1)+'">';
      if (sel && s.but) {
        var q = S(s.but);
        h += '<path stroke="white" stroke-width="1.5" stroke-dasharray="4 4" d="M'+a.join(" ")+'L'+q.join(" ")+'"/><circle cx="'+q[0]+'" cy="'+q[1]+'" r="14" stroke="white" fill="none" stroke-width="2"/>';
      }
      h += '<path d="M'+a.join(" ")+'L'+b.join(" ")+'" fill="none" stroke="'+col+'" '+(passe ? 'stroke-dasharray="5 6" opacity=".58" stroke-width="1.5"' : 'stroke-width="3"')+'/>' +
        '<circle cx="'+a[0]+'" cy="'+a[1]+'" r="3" fill="'+col+'"/>' +
        '<circle cx="'+b[0]+'" cy="'+b[1]+'" r="'+(passe ? 4 : 10)+'" stroke="#092822" stroke-width="1.4" fill="'+col+'"/>';
      if (!passe) h += '<text x="'+b[0]+'" y="'+(b[1]+4)+'" text-anchor="middle" fill="#062921" font-weight="800" font-size="12">'+s.numero+'</text>';
      return h+'</g>';
    }).join("");
  }
  function optionsTraces(x) {
    var hist = historiqueGPS(x), live = tracesGolf(coupsDuTrou(x.p,x.p.i),x.carte.o,x.trou), clubs = {};
    function choix(v,nom,cl) {
      return boutonGPS("gps-traces",nom,cl,'data-v="'+at(v)+'" aria-pressed="'+(v===ui.traceFiltre)+'"');
    }
    var h = ui.traceFiltre ? boutonGPS("gps-traces","Masquer les traces","large",'data-v=""') : "";
    if (live.length) h += choix("ici","Cette partie · " + pluriel(live.length,"coup"),"large");
    if (hist.l.length) {
      hist.l.forEach(function(s) { clubs[s.club]=(clubs[s.club] || 0)+1; });
      h += '<p class="cg-note">En bleu, tes anciens coups sur ce trou. Les coups du jour sont numérotés en vert.</p>' +
        choix("*","Tout afficher · "+pluriel(hist.l.length,"coup"),"large") +
        '<div class="cg-grille">'+Object.keys(clubs).map(function(id){return choix(id,t(nomClub(id))+'<small>'+pluriel(clubs[id],"coup")+'</small>',"");}).join("") + '</div>' +
        voletGPS("relecture","Revoir le dernier passage","large");
    }
    return h || '<p>Aucun coup GPS sur ce trou. Marque ton départ, puis confirme l’arrivée à la balle pour retrouver ton premier tracé ici.</p>';
  }
  ACTIONS["gps-traces"] = function(el) {
    ui.traceFiltre = el.getAttribute("data-v") || null;
    ui.carteZoom = ui.traceFiltre ? "trou" : "auto";
    ACTIONS["gps-retour"]();
  };
  function listeReplay(p) {
    var carte = carteDe(p.pc), trous = [];
    (p.coups || []).forEach(function(cs,i){
      var premier = (cs || []).find(function(c){return c && c.g && segmentGolf(c,c.g.slice(0,2));});
      if (!premier) return;
      var tr = carte && trouCarte(carte,trouPhysique(p,i));
      var l = tracesGolf(cs,tr ? carte.o : premier.g.slice(0,2),tr);
      if (l.length) trous.push({i:i,l:l,tr:tr});
    });
    return trous;
  }
  function relectureGPS(p,i,num,enJeu) {
    var trous = listeReplay(p);
    if (!trous.length) return "";
    var trou = trous.find(function(t){return t.i === i;}) || trous[0], tr = trou.tr, l = trou.l;
    var s = l.find(function(a){return a.numero === num;}) || l[0];
    var rep = tr && repereTrou(tr,l[0].dep);
    function V(q){return rep ? versVue(rep,q) : q;}
    var pts = tr ? dePlat(tr.g).map(V) : [];
    l.forEach(function(a){pts.push(V(a.dep),V(a.fin)); if (a.but) pts.push(V(a.but));});
    var c = cadreGPS(pts,348,280);
    function S(q){var v = V(q); return [174+(v[0]-c.x)*c.k,140-(v[1]-c.y)*c.k];}
    var h = '<div class="cg-replay">';
    if (!enJeu && trous.length>1) h += '<div class="replay-trous">'+trous.map(function(a){
      return boutonGPS("gps-replay","T"+numeroTrou(p,a.i),"",'data-v="'+a.i+'" aria-pressed="'+(trou===a)+'"');
    }).join("")+'</div>';
    h += '<svg viewBox="0 0 348 280" role="img" aria-label="Tracé GPS du trou '+numeroTrou(p,trou.i)+'">';
    if (tr) [["f","#326947"],["e","#146689"],["b","#ddc992"],["d","#699654"],["g","#83ad56"]].forEach(function(k){
      (k[0]==="g"?[tr.g]:(tr[k[0]] || [])).forEach(function(poly){
        h += '<path d="'+chemin(dePlat(poly).map(S))+'" fill="'+k[1]+'"/>';
      });
    });
    h += traitsGPS(l,S,false,s.numero)+'</svg><div class="replay-choix">'+l.map(function(a){
      return boutonGPS("gps-replay",a.numero+" · "+t(nomClub(a.club))+" · "+a.d+" m","",'data-v="'+trou.i+'-'+a.numero+'" aria-pressed="'+(a===s)+'"');
    }).join("")+'</div><p class="cg-note">Trou '+numeroTrou(p,trou.i)+' · Départ et arrivée GPS'+
      (s.prec ? ' à ± '+s.prec[0]+' et ± '+s.prec[1]+' m' : '')+'.'+(s.but ? ' Le cercle blanc indique ta cible.' : '')+(tr ? '' : ' Plan indisponible, nord en haut.')+'</p></div>';
    return h;
  }
  function archiveGPS(pt) {
    var h = relectureGPS(pt);
    return h ? '<details class="replay-archive"><summary>Revoir mes coups GPS</summary><div id="gps-archive">'+h+'</div></details>' : "";
  }
  ACTIONS["gps-replay"] = function(el){
    var v = el.getAttribute("data-v").split("-").map(Number);
    if (ui.carteVolet === "relecture" && document.getElementById("carte-plan")) {
      ui.relectureNumero = v[1]; majCartePanneau();
    } else {
      var zone = document.getElementById("gps-archive"), p = ui.feuille && etat.parties[ui.feuille.partie];
      if (!zone || !p) return;
      zone.innerHTML = relectureGPS(p,v[0],v[1]);
    }
    focusPartie('[data-a="gps-replay"][data-v="'+el.getAttribute("data-v")+'"]');
  };
