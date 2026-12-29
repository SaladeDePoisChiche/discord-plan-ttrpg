// Lance une page qui imite Discord, avec cinq joueurs et un agenda inventés. Rien ne sort de l'ordinateur.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { ajouterJours, dateLocale, numeroJour } from '../server/dates.js';
import { baseLocale, config, fauxAgenda, fauxDiscord } from './faux-discord.js';

const PORT = 4320;
const JOUEURS = ['Léa', 'Tom', 'Sam', 'Ana', 'Max'].map((nom, i) => ({ id: `joueur-${i + 1}`, nom }));
const { db } = await baseLocale();

const aujourdhui = dateLocale(new Date(), config.fuseau);
const prochain = (jour, semaines) => {
  let date = ajouterJours(aujourdhui, 1 + semaines * 7);
  while (numeroJour(date) !== jour) date = ajouterJours(date, 1);
  return date;
};
const agenda = fauxAgenda([
  { titre: 'Anniversaire', date: prochain(6, 0), debut: '14:00', fin: '23:30' },
  { titre: 'Ciné', date: prochain(5, 1), debut: '20:00', fin: '22:30' },
]);
const d = await fauxDiscord({ db, agenda });

const tous = (m) => (m.components ?? []).flatMap((l) => l.components);
async function autresDisentOui(moi) {
  const vote = d.salon.findLast((m) => tous(m).some((b) => b.custom_id.startsWith('rep:')));
  if (!vote) return;
  for (const joueur of JOUEURS.filter((j) => j.id !== moi.id)) {
    const prive = await d.clic(joueur, vote, tous(vote).find((b) => b.custom_id.startsWith('rep:')).custom_id);
    let oui;
    while ((oui = tous(prive).find((b) => b.custom_id.endsWith(':oui')))) await d.clic(joueur, prive, oui.custom_id);
  }
}

const etat = (moi) => ({
  joueurs: JOUEURS,
  messages: [...d.salon, ...d.prives.filter((m) => m.pour === moi.id)].sort((a, b) => a.id - b.id),
  agenda: agenda.evenements.toSorted((a, b) => `${a.date}${a.debut}`.localeCompare(`${b.date}${b.debut}`)),
});

createServer(async (req, res) => {
  try {
    if (req.method === 'GET') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.end(readFileSync(new URL('page.html', import.meta.url)));
    }
    if (!req.headers['content-type']?.startsWith('application/json')) return res.writeHead(415).end();
    const x = JSON.parse(Buffer.concat(await Array.fromAsync(req)).toString());
    const moi = JOUEURS.find((j) => j.id === x.joueur) ?? JOUEURS[0];
    if (x.commande) await d.commande(moi, x.commande, x.options);
    if (x.bouton) await d.clic(moi, [...d.salon, ...d.prives].find((m) => m.id === x.message), x.bouton, x.valeurs);
    if (x.autres) await autresDisentOui(moi);
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(etat(moi)));
  } catch (e) {
    console.error(e);
    res.writeHead(500).end();
  }
}).listen(PORT, '127.0.0.1', () => console.log(`\nLe faux Discord : http://localhost:${PORT}\n`));
