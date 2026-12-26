# Coach de golf de poche

Une appli de golf qui tient dans le téléphone : parties notées à une main, carte GPS des greens (distances à l'entrée,
au milieu et au fond, sur photo aérienne), coups reçus et Stableford selon l'index, sac et distances par club, stratégie,
programme d'entraînement, défis et statistiques.

**L'appli en ligne :** https://pampamtralala.github.io/CoachGolfdePoche/
Sur téléphone, ouvre cette adresse dans Chrome (Android) ou Safari (iPhone), puis « Ajouter à l'écran d'accueil » :
elle s'installe comme une appli et s'ouvre ensuite sans réseau.

## Comment c'est rangé

| Dossier ou fichier | Rôle |
|---|---|
| `src/` | Le code de l'appli. `engine*.js` et `data*.js` : calculs et données (fonctions pures, testées). `ui*.js` : l'interface. `*.css` : le style. |
| `pwa/` | Ce qui rend l'appli installable : manifeste, icônes, service worker (ouverture sans réseau). |
| `docs/` | **Le site publié.** Fabriqué par le build, servi par GitHub Pages. Ne pas modifier à la main. |
| `build.js` | Assemble `src/` en une seule page : `dist/index.html` (version claude.ai) et `docs/` (version installable). |
| `test*.js` | Tests des calculs : `npm test`. |
| `essai*.js` | Parcours de test dans un navigateur piloté (Playwright), avec GPS et réseau simulés. |

## Fabriquer et publier

```
node build.js     # fabrique dist/ et docs/
npm test          # vérifie les calculs
```

GitHub Pages sert le dossier `docs/` de la branche `app` (Settings → Pages → Deploy from a branch → `app` → `/docs`).
Chaque envoi sur cette branche met le site à jour en une minute environ ; le téléphone prend la nouvelle version au
lancement suivant. La date de la version s'affiche en bas du profil.

## Données et licences

- Les données du joueur (parties, sac, cartes) restent dans le navigateur du téléphone : rien n'est envoyé à un serveur.
- Cartes des parcours : © les contributeurs d'[OpenStreetMap](https://www.openstreetmap.org/copyright), licence ODbL,
  téléchargées par l'appli via l'API Overpass.
- [Chart.js](https://www.chartjs.org/) (MIT) et les médias de [NoSleep.js](https://github.com/richtr/NoSleep.js) (MIT) sont inclus dans `src/`.

## Données extérieures

Carte des parcours : © les contributeurs d'OpenStreetMap (ODbL), recherche par Nominatim.
Photos aériennes : © IGN, Géoplateforme (Licence ouverte Etalab 2.0), en France seulement.

## Évolution du carnet — branche feat/carnet-donnees-fiables

Cette branche conserve les formats historiques v1 et enrichit le modèle (schéma de données 2) sans effacer les anciennes observations.

- Historique des parties, séries de practice, index et mesures brutes conservé sans plafonds arbitraires précédents.
- Double sauvegarde locale (localStorage + IndexedDB), export JSON et restauration après confirmation. La synchronisation externe reste conditionnée à la plateforme d'exécution.
- Coups avec source, date et type de distance lorsque disponibles ; les données historiques sans origine déclarée restent « inconnues ».
- Scores proposés puis confirmés au passage d'un trou ; l'absence d'indication sur les anciennes parties n'est pas interprétée comme une validation.
- Accueil « Mon jeu », tendances personnelles et rubrique de qualité des observations.

### Validation et publication

Exécuter `npm test`, puis `node build.js` et vérifier les modifications générées dans `docs/` avant de fusionner sur `app`. **Ne pas fusionner cette branche sans mettre à jour `docs/`** : GitHub Pages sert les fichiers de `docs/`, pas les sources `src/` directement.

Pour les anciennes sauvegardes : faire un export dans le profil avant une mise à jour majeure. Les anciens scores ont une confirmation « inconnue » et les anciennes distances sans métadonnées n'ont pas de provenance reconstituée artificiellement.

### GPS et trajectoire des coups

Sur la carte, le suivi demande une nouvelle position si le téléphone tarde à en envoyer une. Pour marquer le départ ou l’arrivée, reste à côté de la balle. La validation exige trois relevés récents et concordants, avec une précision annoncée de 5 m ou mieux par point. La précision réelle dépend du téléphone et des conditions. Si le signal reste faible, utilise « Sans GPS ». Les mesures GPS comprennent la roule.

Dans « Noter le coup », choisis où finit la balle et, si tu l’as observée, la courbure du vol. Un second appui efface un choix. Le bouton « Sans effet » signifie que la balle a volé sans effet latéral, même si elle termine à droite ou à gauche. Le dessin des courbes suit la latéralité du profil. « Préciser l’écart en mètres » donne accès au graphique. Les choix rapides alimentent les statistiques par club sans créer de mesure fictive. Dans le sac, ouvre « Effets en vol » sur la fiche du club pour voir les arrivées par effet.

Après `node build.js`, `node test-terrain.js` vérifie le parcours de saisie avec des positions et une horloge simulées. Les essais navigateur `essai34.js` et `essai43.js` utilisent Playwright.

## Suivi du dernier coup et filtres

Après avoir enchaîné deux clubs sur la carte GPS, touche la ligne du dernier coup pour préciser la direction et l’effet. Chaque choix est enregistré immédiatement. Le point de départ du nouveau club reste en place.

Performance et Sac conservent les mêmes filtres de période, de parcours et de format. Les distances d’étalonnage reposent sur tout le carnet. L’estimation des coups gagnés retient les parties les plus récentes de la sélection, dans la limite de 90 trous.

## Vérification des parcours mobiles

Avec Playwright et Chromium disponibles, lancer les commandes suivantes à la racine du dépôt. La variable facultative `CHROME_BIN` indique le chemin du navigateur.

```sh
node build.js
npm test
node test-terrain.js
node essai43.js
node essai44.js
```

L’essai 43 simule le GPS, la saisie et la correction du dernier coup. L’essai 44 utilise des carnets fictifs de zéro à 35 parties pour vérifier les scores, les corrections, les filtres et les raccourcis sur un écran de 360 px.
