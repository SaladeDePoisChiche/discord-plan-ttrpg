// Un faux Discord et un faux agenda, en mémoire, pour essayer le bot sans rien mettre en ligne.
import { readdirSync, readFileSync } from 'node:fs';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { creerApp } from '../server/app.js';
import { ouvrirBase } from '../server/base.js';
import { instants, seChevauchent } from '../server/dates.js';

const lire = (chemin) => readFileSync(new URL(chemin, import.meta.url), 'utf8');
export const config = JSON.parse(lire('../config.json'));
const hexa = (octets) => Buffer.from(octets).toString('hex');

/** Une vraie base D1 locale, vide, en mémoire. */
export async function baseLocale() {
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: true, script: 'export default {}', d1Databases: ['DB'], compatibilityDate: '2026-12-17',
  }));
  const db = await mf.getD1Database('DB');
  const fichiers = readdirSync(new URL('../migrations/', import.meta.url)).filter((f) => f.endsWith('.sql')).sort();
  const sql = fichiers.map((f) => lire(`../migrations/${f}`)).join('\n').replace(/--.*$/gm, '');
  await db.batch(sql.split(';').filter((x) => x.trim()).map((x) => db.prepare(x)));
  return { db, fermer: () => mf.dispose() };
}

/** evenements : [{ titre, date, debut, fin }] */
export function fauxAgenda(evenements = []) {
  return {
    evenements,
    async occupes(debut, fin) {
      return evenements.map((e) => instants(e, config.fuseau)).filter((x) => seChevauchent(x, { debut, fin }));
    },
    async ajouter(e) { if (!evenements.some((x) => x.id && x.id === e.id)) evenements.push(e); },
  };
}

export async function fauxDiscord({ db, agenda, maintenant, surcharge = {}, journal }) {
  const SERVEUR = 'serveur-test', SALON = 'salon-test';
  const { publicKey, privateKey } = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
  const salon = []; // messages visibles par tout le monde
  const prives = []; // messages visibles par une seule personne
  let numero = 0;
  const nouveau = (liste, extra, message) => {
    const m = { id: String(++numero), ...extra, ...message };
    liste.push(m);
    return m;
  };
  const parJeton = new Map(); // ce que « @original » désigne pour chaque clic
  const declarees = [];
  const discord = {
    declarer: async (...x) => { declarees.push(x); },
    publier: async (_, message) => nouveau(salon, {}, message),
    modifier: async (_, id, creer) => Object.assign(salon.find((m) => m.id === id), await creer()),
    completer: async (i, message) => Object.assign(parJeton.get(i.token), message, { attente: false }),
    chuchoter: async (i, message) => nouveau(prives, { pour: i.member.user.id }, message),
    ...surcharge,
  };
  const app = creerApp({
    config, base: ouvrirBase(db), agenda, discord, maintenant, journal,
    clePublique: hexa(await crypto.subtle.exportKey('raw', publicKey)), serveur: SERVEUR,
  });

  async function brut(interaction, { signature, horodatage = String(Math.floor(Date.now() / 1000)) } = {}) {
    const corps = JSON.stringify(interaction);
    signature ??= hexa(await crypto.subtle.sign('Ed25519', privateKey, new TextEncoder().encode(horodatage + corps)));
    const travaux = [];
    const r = await app(new Request('http://bot.test/', {
      method: 'POST', body: corps, headers: { 'X-Signature-Ed25519': signature, 'X-Signature-Timestamp': horodatage },
    }), { waitUntil: (p) => travaux.push(p) });
    return { r, fini: () => Promise.all(travaux) };
  }

  async function envoyer(personne, contenu, message) {
    const token = crypto.randomUUID();
    const { r, fini } = await brut({
      application_id: 'bot', token, guild_id: SERVEUR, channel_id: SALON, message,
      member: { nick: null, user: { id: personne.id, username: personne.nom, global_name: personne.nom } }, ...contenu,
    });
    const { type, data } = await r.json();
    let affiche = message;
    if (type === 4) affiche = data.flags === 64 ? nouveau(prives, { pour: personne.id }, data) : nouveau(salon, {}, data);
    if (type === 5) affiche = nouveau(prives, { pour: personne.id }, { content: 'Le bot réfléchit…', attente: true });
    if (type === 7) Object.assign(message, data);
    parJeton.set(token, affiche);
    await fini();
    return affiche;
  }

  return {
    salon, prives, declarees, brut,
    commande: (personne, name, options = []) => envoyer(personne, { type: 2, data: { name, options } }),
    clic: (personne, message, custom_id, values) => envoyer(personne, { type: 3, data: { custom_id, values } }, message),
  };
}
