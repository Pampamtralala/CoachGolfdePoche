/* Test du JS assemblé (node build.js puis node test-terrain.js).
   Horloge, géolocalisation et stockage en mémoire, sans navigateur. */
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const C = require('./src/engine-carte.js'), D = require('./carte-essai.js');
const page = fs.readFileSync(__dirname + '/docs/index.html', 'utf8');
const code = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function demarrer(repris)'));
const inert = () => null;
const init = `
  rendrePartie = focusPartie = majCartePanneau = majCarteDirect = message = persisterIndexe = planifierEnvoi = majStatut = function () {};
  etat = assainir(etat);
  ui.partie = "saisie";
  initialiserCarte(true);
  globalThis.appTest = { etat, ui, POS, ACTIONS, majSuivi, ctxCarte, fixPourCoup, positionJoueur, barreGPS, panneauGPS,
    emfLigneHTML, coupPanneauHTML, ficheClubPageHTML, relectureGPS, poserPoint, assainirCoups, positionFraiche };
  majSuivi();`;
const source = new vm.Script(code.replace('  demarrer((chaud && chaud.data) || {});', init));

function essai(main) {
  let now = Date.now(), veille, ponctuel, nb = 0, id = 0;
  const timers = new Map(), mem = new Map();
  function avancer(ms) {
    const fin = now + ms;
    while (true) {
      const t = Array.from(timers.values()).sort((a,b)=>a.t-b.t)[0];
      if (!t || t.t > fin) break;
      timers.delete(t.id); now = t.t; t.f();
    }
    now = fin;
  }
  const geo = {
    watchPosition(fn, err, opts) { assert(opts.enableHighAccuracy); veille = fn; return 0; },
    clearWatch() { veille = null; },
    getCurrentPosition(fn, err, opts) {
      assert.equal(opts.maximumAge,0); assert(opts.enableHighAccuracy); nb++; ponctuel = fn;
    }
  };
  const doc = { visibilityState:'visible', getElementById:inert, addEventListener:inert, querySelector:inert };
  function charger() {
    timers.clear(); veille = ponctuel = null;
    const ctx = { setInterval:inert, window:{addEventListener:inert}, document:doc, navigator:{geolocation:geo},
      localStorage:{ getItem:k=>mem.get(k), setItem:(k,v)=>mem.set(k,v) },
      Date:class extends Date { static now() { return now; } },
      setTimeout:(f,ms)=>{ id++;timers.set(id,{id,f,t:now+ms});return id; },
      clearTimeout:k=>timers.delete(k) };
    source.runInNewContext(ctx);
    return ctx.appTest;
  }
  const carte = C.carteVide(...D.O);
  C.poserReleve(carte, 1, [0,320], [0,340]);
  mem.set('coachgolf.geo.v1', JSON.stringify({v:1,pcs:{p1:carte}}));
  const e = { v:1, profil:{lateralite:main,sansIndex:true}, modeSaisie:'detail',
    carnet:{sac:['dr','f7','pw']}, parcours:[{id:'p1',nom:'Essai',pars:Array(9).fill(4)}],
    partie:{d:new Date(now).toISOString(),n:9,i:0,pc:'p1',o:0,trous:Array(9).fill(null),coups:[]} };
  mem.set('coachgolf.v1', JSON.stringify(e));
  let a = charger();
  const act = (nom,v) => a.ACTIONS[nom]({getAttribute:()=>v});
  const fix = (m,pr,vitesse=0,age=0) => {
    const [latitude,longitude] = C.deprojeter(D.O,0,m);
    return { coords:{latitude,longitude,accuracy:pr,speed:vitesse},timestamp:now-age };
  };
  function signal(m,pr,vitesse=0) {
    const p = fix(m,pr,vitesse);
    veille(p);
    if (ponctuel) { const fn=ponctuel;ponctuel=null;fn(p); }
  }
  const stable = () => a.fixPourCoup(a.ctxCarte());
  const barre = () => a.barreGPS(a.ctxCarte(),a.positionJoueur(a.ctxCarte()));
  const liste = () => a.etat.partie.coups[0];
  assert.equal(nb,1);
  signal(0,12); avancer(1100);
  assert.equal(nb,2,'relance sur la carte en cas de silence');
  assert.match(a.emfLigneHTML(),/GPS faible/);
  assert.doesNotMatch(a.emfLigneHTML(),/±/);
  act('gps-depart'); assert(!a.ui.carteSuivi);
  avancer(1400); assert.equal(nb,2,'pas de requête concurrente');
  signal(0,5); avancer(800); signal(0,5);
  assert(!stable()); avancer(800);signal(0,5);assert(stable());
  a.ui.carteClub='dr';act('gps-depart');
  assert.equal(a.etat.partie.departGPS.club,'dr');
  avancer(1000);signal(3,4,1.3);
  assert(!stable());assert.match(a.emfLigneHTML(),/data-emf="m">327</);
  avancer(1000);signal(200,12);assert(!stable());
  assert.match(barre(),/gps-manuel/);
  act('gps-manuel');assert.equal(a.ui.pvCoup.c,'dr');assert.equal(a.ui.pvCoup.d,null);
  act('pv-coup-annuler');assert(a.etat.partie.departGPS);
  for (let i=0;i<3;i++) { avancer(800);signal(200,4); }
  assert(stable());assert.match(barre(),/gps-arrivee/);
  act('gps-arrivee');assert.equal(a.ui.pvCoup.d,200);
  act('pv-cote','droite');act('pv-effet','slice');
  const html = a.coupPanneauHTML();
  assert.match(html,/data-v="slice" aria-pressed="true"/);
  assert.match(html,main==='D'? /Slice, courbe forte vers la droite/:/Slice, courbe forte vers la gauche/);
  assert.doesNotMatch(html,/±/);
  act('pv-coup-ok');
  const c = liste()[0];
  assert.deepEqual([c.c,c.cote,c.effet,c.l,c.d,c.source,...c.precGPS],['dr','droite','slice',undefined,200,'gps',5,4]);
  a=charger();a.ui.carteVolet='coup';
  assert.match(a.panneauGPS(a.ctxCarte(),null),/à droite · Slice/);
  assert.match(a.relectureGPS(a.etat.partie,0,1,false),/à droite · Slice/);
  act('pv-coup','0');act('pv-effet','fade');act('pv-coup-ok');
  assert.equal(liste().length,1);
  assert.deepEqual([liste()[0].id,liste()[0].effet,liste()[0].cote,...liste()[0].g],[c.id,'fade','droite',...c.g]);
  act('gps-manuel');act('pv-club','f7');
  assert(!a.ui.pvCoup.effet);assert(!a.ui.pvCoup.cote);
  act('pv-cote','gauche');act('pv-effet','draw');act('pv-effet','draw');
  act('pv-coup-ok');
  assert.deepEqual([liste()[1].cote,liste()[1].effet,liste()[1].l,liste()[1].d],['gauche',undefined,undefined,null]);
  act('pv-coup','1');act('pv-effet','hook');a.poserPoint('coup',-11,4,140);act('pv-coup-ok');
  assert.deepEqual([liste()[1].l,liste()[1].d,liste()[1].cote,liste()[1].effet],[-11,null,undefined,'hook']);
  const anciens=a.assainirCoups([{c:'dr',l:14,effet:'autre',cote:'test'},{c:'dr',source:'gps',precGPS:[12,12],g:c.g}]);
  assert(!anciens[0].effet && !anciens[0].cote && anciens[0].l===14);
  assert.equal(anciens[1].precGPS[0],12);
  a.etat.parties.push(a.etat.partie);
  assert.match(a.ficheClubPageHTML('dr'),/Fade 1/);
  doc.visibilityState='hidden'; a.majSuivi();const avant=nb;
  avancer(10000); assert.equal(nb,avant);assert(!veille);assert(!stable());
  doc.visibilityState='visible';a.majSuivi();assert(veille);
  veille(fix(200,4,0,6000));assert(!a.POS.ll);
  console.log('OK · GPS simulé, saisie, sauvegarde, reprise, correction, statistiques · '+main);
}
essai('D');essai('G');
