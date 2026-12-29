import { bindings, defineConfig } from 'cf/config';

// L'identifiant de la base (hébergée en Europe) n'est pas un secret.
export default defineConfig({
  worker: {
    name: 'discord-plan-ttrpg',
    entrypoint: './server/index.js',
    compatibilityDate: '2026-12-17',
    env: {
      DB: bindings.d1({ name: 'discord-plan-ttrpg', id: '22a06cd1-ffec-4a2a-921d-ad84c1e632c7' }),
      DISCORD_CLE_PUBLIQUE: bindings.secret(),
      DISCORD_JETON: bindings.secret(),
      DISCORD_SERVEUR: bindings.secret(),
      GOOGLE_ROBOT: bindings.secret(),
      GOOGLE_AGENDA: bindings.secret(),
    },
    observability: { logs: { enabled: true, invocationLogs: false }, traces: { enabled: false } },
    workersDev: true,
    previewUrls: false,
  },
});
