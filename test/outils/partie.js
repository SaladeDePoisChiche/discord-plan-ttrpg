// De quoi jouer une partie complète avec le faux Discord.
import { after } from 'node:test';
import { baseLocale, fauxAgenda, fauxDiscord } from '../../simulateur/faux-discord.js';

const bases = [];
after(() => Promise.all(bases.map((b) => b.fermer())));
export const [lea, tom, sam, ana, max] = ['Léa', 'Tom', 'Sam', 'Ana', 'Max'].map((nom, i) => ({ id: `p${i}`, nom }));
export const TOUS = [lea, tom, sam, ana, max];
export const boutons = (m) => (m.components ?? []).flatMap((l) => l.components);
export const trouver = (m, debut) => boutons(m).find((b) => b.custom_id.startsWith(debut));

export async function lancer(options = {}) {
  const base = await baseLocale(); // une base neuve par test
  bases.push(base);
  let heure = new Date('2026-12-29T10:00:00Z');
  const agenda = options.agenda ?? fauxAgenda();
  const erreurs = [];
  const d = await fauxDiscord({ db: base.db, maintenant: () => heure, journal: (e) => erreurs.push(e), ...options, agenda });
  const cliquer = (qui, m, debut, values) => d.clic(qui, m, trouver(m, debut).custom_id, values);
  /** choix : la réponse à chaque date, dans l'ordre. */
  async function voter(qui, vote, choix) {
    const prive = await cliquer(qui, vote, 'rep:');
    for (let n = 0; trouver(prive, 'vote:'); n++) await d.clic(qui, prive, trouver(prive, 'vote:').custom_id.replace(/oui$/, choix(n)));
    return prive;
  }
  return { ...d, agenda, erreurs, cliquer, voter, avancer: (x) => { heure = new Date(x); } };
}
