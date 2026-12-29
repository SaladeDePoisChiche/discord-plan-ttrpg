import config from '../config.json';
import { creerApp } from './app.js';
import { ouvrirBase } from './base.js';
import { clientDiscord } from './discord.js';
import { googleAgenda } from './google-agenda.js';

const CLES = ['DISCORD_CLE_PUBLIQUE', 'DISCORD_JETON', 'DISCORD_SERVEUR', 'GOOGLE_ROBOT', 'GOOGLE_AGENDA'];

export default {
  fetch(request, env, ctx) {
    if (CLES.some((cle) => !env[cle])) return new Response('Le bot attend ses clés.', { status: 503 });
    const recevoir = creerApp({
      config,
      base: ouvrirBase(env.DB),
      agenda: googleAgenda({ fuseau: config.fuseau, robot: JSON.parse(atob(env.GOOGLE_ROBOT)), agenda: env.GOOGLE_AGENDA }),
      discord: clientDiscord({ jeton: env.DISCORD_JETON }),
      clePublique: env.DISCORD_CLE_PUBLIQUE,
      serveur: env.DISCORD_SERVEUR,
    });
    return recevoir(request, ctx);
  },
};
