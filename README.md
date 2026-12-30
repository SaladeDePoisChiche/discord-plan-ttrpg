# Bot de sessions JDR

Un bot Discord qui trouve la date de la prochaine session et l'ajoute à l'agenda Google du groupe.

## Dans Discord
- `/session` : propose 8 dates sur les 6 prochaines semaines. Chacun répond oui, peut-être ou non. Quand 5 personnes ont dit oui ou peut-être à une date, sans aucun non, un bouton « Valider » apparaît.
- Bouton « Je ne suis pas dispo » : on choisit la semaine (ou « Toutes les semaines », ou « Tous les mois » pour « le premier samedi du mois »), les jours, puis le moment, sans rien écrire. Il est sous chaque vote, et dans le message que `/bouton-indispo` affiche (à lancer une fois, dans un petit salon à part ou à épingler).
- `/indispo chaque-semaine` : un jour qui revient (« le mardi soir »), avec une fin si besoin.
- `/indispo dates` : un jour précis ou une période.
- `/list-indispo` : les indispos de tout le monde ; chacun peut y retirer les siennes.

## Essayer sur l'ordi
Il faut Node 22.19 ou plus récent.
- `npm install`, puis `npm start` : ouvre un faux Discord sur http://localhost:4320, avec des joueurs et un agenda inventés. Tout est oublié à l'arrêt.
- `npm test` : vérifie le bot.

## Régler
Dans `config.json` : nombre de joueurs, de semaines et de dates, dates par semaine (`maxParSemaine`), horaires.

## Où est quoi
- `server/dates.js` : le choix des dates. `app.js` : les commandes et les boutons. `messages.js` : les textes.
- `server/google-agenda.js` et `discord.js` : les échanges avec Google et Discord.
- `simulateur/` : le faux Discord, jamais mis en ligne.
- `migrations/` : les tables de la base.

## Changer les commandes
Le bot les déclare quand Discord vérifie son adresse. Après une modification de `server/commandes.js` et une mise en ligne, change la fin de l'**Interactions Endpoint URL** sur le site de Discord (par exemple `/?v=2`), puis enregistre.

## Secrets
Aucune clé ici : ce dossier est copié dans iCloud. Elles iront directement dans Cloudflare.

## Plus tard (V2)
- `/decaler` : déplacer une session.
- Relancer les gens qui n'ont pas répondu.
- Un rappel la veille, avec deux boutons : « Je suis indispo » (prévient tout le monde et propose de décaler) et « Ça m'arrange si on le fait pas » (prévient le groupe, sans rien annuler).
