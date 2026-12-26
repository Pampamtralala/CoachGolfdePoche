/* Partie sur un téléphone simulé. Après node build.js, lancer avec Playwright
   et éventuellement CHROME_BIN=/chemin/vers/chromium. Aucune position réelle. */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const C = require('./src/engine-carte.js'), D = require('./carte-essai.js');
const cle = 'coachgolf.v1';
async function partie(browser, main, width) {
  const page = await browser.newPage({ viewport: { width, height: 780 }, hasTouch: true, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', e => { errors.push(e); console.error(e); });
  page.setDefaultTimeout(4500);
  await page.route(/^https?:/, route => route.abort());
  await page.addInitScript(() => {
    window.testGeo = { nb: 0, veille: null, lecture: null };
    Object.defineProperty(navigator, 'geolocation', { value: {
      watchPosition(fn) { testGeo.veille = fn; return 1; },
      clearWatch() { testGeo.veille = null; },
      getCurrentPosition(fn, err, opts) {
        if (!opts.enableHighAccuracy || opts.maximumAge !== 0) throw new Error('position en cache');
        testGeo.nb++;
        testGeo.lecture = fn;
      }
    } });
  });
  const lire = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)), cle);
  const clic = (a,v) => page.locator('[data-a="' + a + '"]' + (v != null ? '[data-v="' + v + '"]' : '')).first().click();
  const etat = () => page.innerText('#cg-signal');
  const signal = async (x, pr, age = 0, vitesse = 0) => {
    const ll = C.deprojeter(D.O, 0, x);
    await page.evaluate(([ll, pr, age, vitesse]) => {
      const p = { coords: {latitude: ll[0], longitude: ll[1], accuracy: pr, speed: vitesse}, timestamp: Date.now() - age };
      const lecture = testGeo.lecture;
      testGeo.lecture = null;
      testGeo.veille(p);
      if (lecture) lecture(p);
    }, [ll, pr, age, vitesse]);
  };
  const serie = async (x, pr) => { for (const age of [1600, 800, 0]) await signal(x, pr, age); };
  const attendre = ms => page.waitForTimeout(ms);
  try {
    await page.goto('file://' + __dirname + '/docs/index.html');
    await clic('ac-lat', main);
    await clic('ac-sans-index');
    await page.click('.carnet-form button[type="submit"]');
    await page.waitForSelector('.tete');
    const e = await lire();
    e.carnet.sac = ['dr','b3','h4','f5','f6','f7','f8','f9','pw','sw'];
    e.parcours = [{ id: 'p1', nom: 'Golf test', pars: Array(9).fill(4) }];
    e.modeSaisie = 'detail'; e.maj = Date.now() + 1;
    const carte = C.carteVide(...D.O);
    C.poserReleve(carte, 1, [0,320], [0,340]);
    await page.evaluate(([k, e, c]) => {
      localStorage.setItem(k, JSON.stringify(e));
      localStorage.setItem('coachgolf.geo.v1', JSON.stringify({v:1, pcs:{p1:c}}));
    }, [cle, e, carte]);
    await page.reload(); await page.waitForSelector('.tete');
    await page.click('#vue [data-a="partie-rapide"]');
    await clic('pt-nouvelle');
    await page.waitForSelector('#cg-signal');
    await signal(0,12,3000);
    assert.match(await etat(), /faible/);
    await clic('gps-volet', 'coup');
    assert(await page.isDisabled('.cg-tiroir [data-a="gps-depart"]'));
    assert(!/±/.test(await page.innerText('.cg-gps')));
    await page.click('.cg-entete [data-a="gps-retour"]');
    await clic('gps-volet','clubs'); await clic('gps-choix','dr');
    await serie(0,5);
    assert.match(await etat(), /stable/);
    await clic('gps-depart');
    assert.equal((await lire()).partie.departGPS.club, 'dr');
    await signal(3, 5, 0, 1.4);
    assert(!/stable/.test(await etat()));
    assert.equal(await page.innerText('[data-emf="m"]'), '327');
    await signal(200, 12);
    await clic('gps-manuel');
    assert.equal(await page.inputValue('#pv-dist'), '');
    assert.equal(await page.getAttribute('.pv-clubs [aria-pressed=true]', 'data-id'), 'dr');
    await clic('pv-coup-annuler');
    assert((await lire()).partie.departGPS);
    await attendre(1750);
    await serie(200,4);
    assert.match(await etat(), /stable/);
    if (main === 'D') {
      // Enchaîner puis préciser le coup précédent sans altérer la nouvelle position.
      await clic('gps-volet', 'suite');
      await clic('gps-suite', 'f7');
      const avant = (await lire()).partie;
      assert.equal(avant.departGPS.club, 'f7');
      assert.equal(avant.coups[0][0].d, 200);
      if (process.env.SHOTS) await page.screenshot({path: process.env.SHOTS + '/suite.png'});
      await clic('gps-volet', 'dernier');
      await clic('gps-cote', 'droite');
      await clic('gps-effet', 'slice');
      const apres = (await lire()).partie;
      assert.deepEqual(apres.departGPS, avant.departGPS);
      assert.deepEqual(apres.coups[0], [{...avant.coups[0][0], cote:'droite', effet:'slice'}]);
      if (process.env.SHOTS) await page.screenshot({path: process.env.SHOTS + '/dernier.png'});
      await page.reload();
      await clic('gps-volet', 'dernier');
      assert.equal(await page.getAttribute('[data-a="gps-effet"][data-v="slice"]','aria-pressed'),'true');
      await clic('gps-effet', 'fade');
      assert.deepEqual((await lire()).partie.departGPS, avant.departGPS);
      await page.click('.cg-entete [data-a="gps-retour"]');
      await clic('gps-annuler');
      await clic('gps-volet', 'coup');
      await clic('pv-coup','0');
      await clic('pv-cote','droite');
    } else await clic('gps-arrivee');
    assert.equal(await page.inputValue('#pv-dist'), '200');
    await clic('pv-cote','droite'); await clic('pv-effet','slice');
    assert.match(await page.getAttribute('[data-a="pv-effet"][data-v="slice"]','aria-label'), main === 'D' ? /droite/ : /gauche/);
    assert.equal(await page.inputValue('#pv-dist'), '200');
    assert(await page.locator('.pv-panneau').evaluate(x=> x.scrollWidth <= x.clientWidth));
    if (process.env.SHOTS) await page.screenshot({path: process.env.SHOTS + '/coup-' + main + '.png'});
    await clic('pv-coup-ok');
    let coup = (await lire()).partie.coups[0][0];
    assert.deepEqual([coup.c, coup.d, coup.cote, coup.effet, coup.l, coup.precGPS], ['dr', 200, 'droite', 'slice', undefined, [5,4]]);
    await page.reload(); await clic('gps-volet','coup');
    assert.match(await page.innerText('.cg-tiroir'), /à droite · Slice/);
    await clic('pv-coup', '0');
    await clic('pv-effet','fade'); await clic('pv-coup-ok');
    let l = (await lire()).partie.coups[0];
    assert.equal(l.length,1);
    assert.deepEqual([l[0].id,l[0].effet,l[0].cote,l[0].g], [coup.id,'fade','droite',coup.g]);
    await clic('gps-volet','coup'); await clic('gps-manuel');
    await page.click('[data-a="pv-club"][data-id="f7"]');
    assert.equal(await page.locator('.pv-traj [aria-pressed=true]').count(),0);
    await clic('pv-effet','draw'); await clic('pv-effet','draw');
    await clic('pv-cote','centre'); await clic('pv-coup-ok');
    l = (await lire()).partie.coups[0];
    assert.deepEqual([l[1].cote,l[1].effet,l[1].l,l[1].d], ['centre',undefined,undefined,null]);
    assert.deepEqual(errors,[]);
    console.log('GPS, saisie, sauvegarde et correction OK', main, width);
  } catch (e) {
    console.error((await page.locator('body').innerText()).slice(-800));
    if (process.env.SHOTS) await page.screenshot({path: process.env.SHOTS + '/erreur.png'});
    throw e;
  } finally { await page.close(); }
}
(async () => {
  const b = await chromium.launch({executablePath:process.env.CHROME_BIN || undefined, args:['--no-sandbox']});
  try { await partie(b,'D',390); await partie(b,'G',360); } finally { await b.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
