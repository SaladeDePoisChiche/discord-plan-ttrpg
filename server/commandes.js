// Les commandes, telles que Discord les affiche.
import { JOURS } from './dates.js';

const MOMENTS = [
  { name: 'le soir', value: 'soir' },
  { name: "l'après-midi", value: 'aprem' },
  { name: 'toute la journée', value: 'journee' },
];
const texte = (name, description, required = false) => ({ type: 3, name, description, required, max_length: 30 });

export const COMMANDES = [
  { name: 'session', description: 'Propose des dates pour la prochaine session', contexts: [0] },
  {
    name: 'indispo', description: 'Note quand tu n’es pas dispo', contexts: [0],
    options: [
      {
        type: 1, name: 'chaque-semaine', description: 'Un jour qui revient toutes les semaines',
        options: [
          { type: 4, name: 'jour', description: 'Quel jour ?', required: true, choices: [1, 2, 3, 4, 5, 6, 0].map((n) => ({ name: JOURS[n], value: n })) },
          { ...texte('moment', 'Quand dans la journée ?', true), max_length: undefined, choices: MOMENTS },
          texte('jusqu-au', 'Dernier jour, par exemple 30/06 (vide = sans fin)'),
        ],
      },
      {
        type: 1, name: 'dates', description: 'Un jour précis, ou une période',
        options: [
          texte('du', 'Premier jour, par exemple 10/01', true),
          texte('au', 'Dernier jour compris, par exemple 17/01 (vide = un seul jour)'),
          { ...texte('moment', 'Quand ? (vide = toute la journée)'), max_length: undefined, choices: MOMENTS },
        ],
      },
    ],
  },
  { name: 'bouton-indispo', description: 'Affiche dans ce salon le bouton pour noter ses indispos', contexts: [0] },
  { name: 'list-indispo', description: 'Montre les indispos de tout le monde, et retire les tiennes', contexts: [0] },
];
