/* Régressions P0 à P4 sur la page assemblée. Uniquement des carnets fictifs. */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const url = pathToFileURL(__dirname + '/docs/index.html').href;
const cle = 'coachgolf.v1';
const pars = [4,4,3,5,4,4,3,5,4];
function carte(i) {
  return {
    id: 'p_audit' + (1000+i), d: new Date(Date.UTC(2024,0,2+i*7,12)).toISOString(),
    o: 0, pc: i < 4 ? 'p2' : 'p1',
    trous: pars.map((p,k) => {
      const pt = (k===2 || k===5 && i%2) ? 3 : 2;
      return [1,0,pt,0,p+pt-2+(i<5 ? 2 : 1),p,0,0,0,0,0];
    }),
    coups: pars.map((_,k) => k ? [] : [
      { c:'dr', d:207-i, cote:i<8?'droite':'centre', effet:i<8?'slice':'fade', source:'manuel', distanceType:'vol' },
      { c:'f7', d:130+i, cote:'centre', effet:'droit', source:'manuel', distanceType:'vol' }
    ]),
    validation: pars.map(()=>'confirme'), renseigne: pars.map(()=>7)
  };
}
async function verifier(browser) {
  const page = await browser.newPage({ viewport:{width:360,height:770}, isMobile:true, hasTouch:true, reducedMotion:'reduce' });
  page.setDefaultTimeout(4500);
  const erreurs = [];
  page.on('pageerror', e => { erreurs.push(e.message); console.error(e); });
  await page.route(/^https?:/, r=>r.abort());
  const lire = () => page.evaluate(k=>JSON.parse(localStorage[k]),cle);
  const texte = async sel => (await page.locator(sel).first().innerText()).replace(/\s+/g, ' ');
  const clic = sel => page.locator(sel).first().click();
  const act = (a,v) => clic('[data-a="'+a+'"]'+(v==null?'':'[data-v="'+v+'"]'));
  const nav = k => clic('#barre [data-v="'+k+'"]');
  async function chercher(q) {
    await clic('.tete [data-a=recherche]');
    await page.fill('#recherche-q',q);
    await clic('#recherche-l .recherche-item:visible');
  }
  async function deplier(id) {
    if (await page.locator('#'+id+' .pli-tete[aria-expanded=false]').count()) await act('pli',id);
  }
  async function visible(sel) {
    await page.evaluate(()=>document.fonts.ready);
    const b = await page.locator(sel).first().boundingBox();
    assert(b && b.width && b.x>=-1 && b.x+b.width<=361 && b.y>=0 && b.y+b.height<=770, sel+' hors écran '+JSON.stringify(b));
  }
  await page.goto(url);
  await act('ac-sans-index');
  await clic('.carnet-form button[type=submit]');
  await page.waitForSelector('.tete');
  const base = await lire();
  async function charger(n, modifier) {
    const e = { ...base, parties:Array.from({length:n},(_,i)=>carte(i)), maj:Date.now()+1000 };
    if (n) e.parcours = [{id:'p1',nom:'Golf des Pins',pars},{id:'p2',nom:'Golf du Lac',pars}];
    if (modifier) modifier(e);
    await page.evaluate(([k,e])=>localStorage[k]=JSON.stringify(e),[cle,e]);
    await page.reload();
    await page.waitForSelector('.tete');
  }
  async function coup(club) {
    await act('pv-coup',-1);
    await clic('[data-a=pv-club][data-id='+club+']');
    await act('pv-coup-ok');
  }
  async function jeu() {
    await nav('parcours');
    await act('dp-ouvrir');
    await act('mode-saisie','detail');
    if (await page.locator('#dp-nom').count()) await page.fill('#dp-nom','Parcours inédit');
    await act('pt-nouvelle');
  }
  try {
    await act('ac-profil');
    await page.fill('#d-index','24');
    await act('ac-profil-ok');
    assert.equal((await lire()).profil.index,24);
    await charger(12,e=>{
      const derniere = e.parties.at(-1);
      derniere.joueurs = [{nom:'Camille',s:pars.slice()}];
      derniere.trous[1] = [1,0,2,0,5,4,0,0,3]; // Ancienne échelle du premier putt.
    });
    await nav('journal');
    await clic('.chrono-liste button[data-a=pt-carte]');
    await act('j-note');
    await page.fill('#n-texte','Approches courtes');
    await page.selectOption('#n-forme','2');
    await act('j-note-ok');
    const avant = (await lire()).parties.at(-1);
    assert.equal(avant.note.texte,'Approches courtes');
    await act('pt-editer');
    await clic('[data-a=pt-score][data-d="1"]');
    await act('pt-terminer');
    await act('pt-bilan-fermer');
    await page.reload();
    const apres = (await lire()).parties;
    assert.equal(apres.length,12);
    assert.deepEqual(apres.at(-1).note,avant.note);
    assert.equal(apres.at(-1).id,avant.id);
    assert.deepEqual(apres.at(-1).joueurs,avant.joueurs);
    assert.deepEqual(apres.at(-1).coups,avant.coups);
    assert.deepEqual(apres.at(-1).trous.slice(1),avant.trous.slice(1));
    assert.equal(apres.at(-1).trous[0][4],avant.trous[0][4]+1);
    await chercher('ancienne partie');
    await page.fill('#dp-date','2023-03-05');
    await act('pt-nouvelle');
    for(let i=0;i<9;i++) await act('pt-suiv');
    const historique = (await lire()).parties;
    assert.equal(historique.length,13);
    assert.match(historique[0].d,/^2023-03-05/);
    assert.deepEqual(historique.slice(-5).map(p=>p.id),apres.slice(-5).map(p=>p.id));
    await act('pt-voir-sg');
    await page.waitForSelector('#sg');
    console.log('Index, note, correction et chronologie OK');

    await charger(0);
    await jeu();
    for(let i=0;i<8;i++) await act('pt-suiv');
    await coup('dr');
    await act('pt-terminer');
    assert.match(await texte('#d-titre'),/Trou 9 à confirmer/);
    assert.equal((await lire()).parties.length,0);
    await act('pt-pause');
    await page.reload();
    const pause = (await lire()).partie;
    assert.equal(pause.validation.filter(v=>v==='confirme').length,8);
    assert.equal(pause.coups[8][0].c,'dr');
    await charger(12);
    await jeu();
    await coup('dr');
    assert((await lire()).partie.trous[0][7]);
    await act('pv-coup',0);
    await act('pv-coup-suppr');
    assert.equal((await lire()).partie.trous[0][7],0);
    for(const c of ['dr','f7','pw','sw','sw']) await coup(c);
    await act('pt-suiv');
    await act('pt-minimum');
    assert.equal((await lire()).partie.trous[0][4],7);
    console.log('Pause à huit trous, club déduit et score minimum OK');

    await charger(12);
    await chercher('putting');
    await page.waitForSelector('#rb-putting');
    await chercher('slice');
    await page.waitForSelector('#st-clubs .club-effets[open]');
    assert.match(await texte('#st-clubs .club-effets'),/Slice/);
    await nav('bilan');
    await act('st-derniers',5);
    await act('famille','erreurs');
    await act('rubrique','sg');
    assert.match(await texte('.stats-echantillon'),/5 parties .45 trous/);
    await deplier('sg');
    assert.match(await texte('#sg'),/Estimation sur 45 trous/);
    await nav('sac');
    await act('sac-onglet','distances');
    await clic('#c-synthese [data-id=dr]');
    assert.match(await texte('.club-effets summary'),/\(5\)/);
    await act('club-comparer');
    assert.match(await texte('#vue'),/Sur 5 parties/);
    await nav('bilan');
    await act('famille','erreurs');
    await act('rubrique','sg');
    await clic('.plus-filtres summary');
    await act('st-format',18);
    assert.doesNotMatch(await texte('#vue'),/Estimation sur \d+ trous/);
    await act('st-tout');
    await deplier('sg');
    assert.match(await texte('#sg'),/Estimation sur 90 trous/);
    await charger(1,e=>e.parties[0].trous.forEach((v,i)=>{
      v[8]=i<3?4:2; v[2]=i<3?3:2; v[4]=v[5]+v[2]-1;
    }));
    await chercher('putting');
    await deplier('releves');
    assert.match(await texte('#releves'),/5 à 10 m/);
    assert.match(await texte('#releves'),/1 à 2 m/);
    console.log('Recherche, comparaison du sac, filtres, estimation et putting OK');

    // Après rechargement depuis le bas du putting, l’accueil doit s’ouvrir en haut.
    await charger(35);
    await page.waitForFunction(()=>window.scrollY===0);
    await visible('.tete .profil-mobile');
    await nav('bilan');
    await act('famille','secteurs');
    await visible('.titre-performance .lien');
    for(const b of await page.locator('.rubriques .puce').all()) {
      const box = await b.boundingBox();
      assert(box.x>=0 && box.x+box.width<=361);
    }
    await nav('journal');
    await visible('.journal-actions [data-a=j-ouvrir]');
    await visible('.journal-actions [data-s=donnees]');
    await nav('parcours');
    await act('dp-ouvrir');
    await visible('[data-a=pt-nouvelle]');
    assert.equal(await page.locator('.prepa-mode .mode').count(),3);
    assert(await page.locator('.prepa-mode .mode').evaluateAll(l=>l.every(b=>b.scrollWidth<=b.clientWidth+1)));
    await act('dp-annuler');
    const outils = {we_matrice:'c-wedges',we_horloge:'c-wedges',st_bilan:'c-partie',
      st_putts_compte:'c-partie',st_carte:'c-parcours',fe_distances:'c-distances'};
    for(const [id,dest] of Object.entries(outils)) {
      await clic('.tete .ident');
      await clic('#profil-coaching [data-v=exercices]');
      const exo = '[data-a=exo][data-id='+id+']';
      if(!await page.locator(exo).count()) await act('filtre-palier');
      await clic(exo);
      await clic('#feuille .outil button');
      await page.waitForSelector('#'+dest);
    }
    assert.deepEqual(erreurs,[]);
    console.log('Accès mobile avec 35 parties et six exercices OK');
  } catch(e) {
    console.error((await texte('body')).slice(-500));
    throw e;
  } finally { await page.close(); }
}
(async()=>{
  const browser = await chromium.launch({executablePath:process.env.CHROME_BIN || undefined});
  try { await verifier(browser); } finally { await browser.close(); }
})().catch(e=>{ console.error(e); process.exitCode=1; });
