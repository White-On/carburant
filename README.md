# Carburant

Application web mobile : prix des carburants autour de soi ou d'une adresse, sur une carte (10 km par défaut).

```bash
npm run dev
```

Puis ouvrir http://localhost:5180.

## Tester sur un téléphone

`npm run phone` sert l'application en https sur le réseau local et affiche l'adresse à ouvrir (même Wi-Fi).
Le certificat est auto-signé (`.certs/`, hors git) : le navigateur affiche un avertissement à accepter une fois.

## Données

L'application lit uniquement `public/data/stations.json`, un extrait du jeu
[flux instantané v2](https://data.economie.gouv.fr/explore/dataset/prix-des-carburants-en-france-flux-instantane-v2/) ;
elle n'appelle jamais data.economie.gouv.fr. `npm run extract` ne fait rien si l'extrait existe déjà ;
`npm run extract -- --force` le rafraîchit avec une seule requête.

- Les prix de plus de 30 jours (par rapport à la date de l'extrait) sont datés, placés en fin de liste et exclus des moyennes.
- Le jeu de données ne contient pas l'enseigne des stations : elles sont identifiées par ville et adresse.
- Il ne contient pas non plus d'historique : la page station compare les carburants, pas les jours.

## Mise en ligne

`.github/workflows/publier.yml` extrait les prix et publie `public/` sur GitHub Pages à chaque push et toutes les 2 heures
(une requête à l'API par passage). Si l'extraction échoue, la version précédente reste en ligne.
Les données ne sont pas versionnées : après un clone, lancer `npm run extract`.
GitHub suspend les tâches planifiées après 60 jours sans activité sur le dépôt ; elles se réactivent dans l'onglet Actions.

## Services appelés par le navigateur

- Adresses : géocodeur de la Géoplateforme (`data.geopf.fr`), qui reçoit le texte saisi.
- Fond de carte : OpenFreeMap (données OpenStreetMap), qui reçoit la zone affichée.

## Fichiers

- `public/app.js` : recherche alignée, liste, page station, navigation
- `public/map.js` : style de carte et étiquettes de prix
- `public/data-model.js` : champs et format de l'extrait, partagés avec `scripts/extract.mjs`
- `scripts/vendor.mjs` : recopie MapLibre et la police dans `public/vendor` après une mise à jour npm

`public/` est autonome et peut être déployé tel quel. La localisation exige https (ou localhost).
