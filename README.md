# Chez Tantie Adjoua

Site de restaurant avec un menu modifiable depuis un espace administrateur.

- Pages : accueil, menu, notre histoire, infos pratiques.
- Administration : ajouter, modifier, masquer ou supprimer des plats (nom, catégorie, description, prix, photo, « à la une »), réordonner les plats, changer les photos de l’accueil et de « Notre histoire ».
- Technique : Node.js (Express), base PostgreSQL. Les photos sont stockées dans la base. Aucune autre dépendance.

## Déployer sur Render

1. Créez un dépôt GitHub et mettez-y le contenu de ce dossier (sans `node_modules`).
2. Sur [render.com](https://render.com) : **New > Blueprint**, puis choisissez ce dépôt. Render lit `render.yaml` et crée le site web et la base PostgreSQL.
3. Render demande la valeur de `ADMIN_PASSWORD` : choisissez un mot de passe long (10 caractères minimum). C’est celui de l’espace administrateur.
4. Lancez le déploiement. Au premier démarrage, la base se remplit avec un menu d’exemple.
5. Ouvrez l’adresse du site, cliquez sur **Administration** en bas de page et connectez-vous.

Pour changer le mot de passe plus tard : Render > votre service > **Environment** > `ADMIN_PASSWORD`, puis redéployez.

### Plans gratuits

- Le site gratuit se met en veille après 15 minutes sans visite et met environ une minute à se réveiller.
- La base PostgreSQL gratuite de Render a une durée limitée (vérifiez les conditions actuelles sur Render). Pour un restaurant réel, passez la base et le site sur un plan payant : changez `plan: free` dans `render.yaml`, ou le plan dans le tableau de bord.

## Tester sur votre ordinateur

Il faut Node.js 18 ou plus et un PostgreSQL.

```bash
npm install
export DATABASE_URL="postgres://utilisateur:motdepasse@localhost:5432/tantie"
export ADMIN_PASSWORD="un-mot-de-passe-long"
npm start
```

Puis ouvrez http://localhost:3000.

## Personnaliser

- Textes, horaires, adresse, numéro de téléphone et histoire : `public/index.html` (cherchez « Riviera Palmeraie », `HOURS` et `+225`).
- Menu d’exemple chargé au premier démarrage : `seed.js`. Il n’est chargé qu’une fois : ensuite, tout se gère depuis l’administration.

## Sécurité

- Seul le mot de passe `ADMIN_PASSWORD` donne accès à l’écriture. Les visiteurs lisent seulement le menu.
- Session par cookie signé (7 jours), 8 essais de connexion par 10 minutes et par adresse.
- Les photos sont limitées à 8 Mo et vérifiées (JPG, PNG, WebP ou GIF).
