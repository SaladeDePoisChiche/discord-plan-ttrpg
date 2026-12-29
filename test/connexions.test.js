import test from 'node:test';
import assert from 'node:assert/strict';
import { COMMANDES } from '../server/commandes.js';
import { clientDiscord } from '../server/discord.js';
import { googleAgenda } from '../server/google-agenda.js';

const { privateKey } = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const pem = Buffer.from(await crypto.subtle.exportKey('pkcs8', privateKey)).toString('base64');
const robot = { client_email: 'robot@test', private_key: `-----BEGIN PRIVATE KEY-----\n${pem}\n-----END PRIVATE KEY-----\n` };

function google(repondre) {
  const appels = [];
  const agenda = googleAgenda({
    fuseau: 'Europe/Paris', robot, agenda: 'groupe@test',
    requete: async (url, o) => {
      if (String(url).includes('oauth2')) return Response.json({ access_token: 'jeton' });
      appels.push({ url: String(url), ...o });
      return repondre(appels.length);
    },
  });
  return { agenda, appels };
}

test('Google : lit toutes les pages, sans les titres', async () => {
  const { agenda, appels } = google((n) => Response.json(n === 1
    ? { nextPageToken: 'suite', items: [{ start: { dateTime: '2027-01-08T19:00:00+01:00' }, end: { dateTime: '2027-01-08T22:00:00+01:00' } }] }
    : { items: [{ start: { date: '2027-01-10' }, end: { date: '2027-01-11' } }, { transparency: 'transparent', start: { date: '2027-01-12' }, end: { date: '2027-01-13' } }] }));
  const pris = await agenda.occupes(new Date('2027-01-01'), new Date('2027-02-01'));
  assert.deepEqual(pris.map((x) => x.debut.toISOString()), ['2027-01-08T18:00:00.000Z', '2027-01-09T23:00:00.000Z']);
  assert.equal(appels.length, 2);
  assert.doesNotMatch(appels[0].url, /summary/);
});

test('Google : ajoute l’événement ; déjà ajouté n’est pas une erreur, le reste si', async () => {
  const e = { id: 'abc12', titre: 'Session JDR', date: '2027-01-08', debut: '19:00', fin: '23:00' };
  const { agenda, appels } = google(() => Response.json({}));
  await agenda.ajouter(e);
  assert.deepEqual(JSON.parse(appels[0].body).start, { dateTime: '2027-01-08T19:00:00', timeZone: 'Europe/Paris' });
  await google(() => Response.json({}, { status: 409 })).agenda.ajouter(e);
  await assert.rejects(google(() => Response.json({}, { status: 403 })).agenda.ajouter(e), /403/);
});

test('Discord : attend quand il le demande, et renvoie l’état le plus récent', async () => {
  const envois = [], attentes = [];
  const discord = clientDiscord({
    jeton: 'x', attendre: async (ms) => attentes.push(ms),
    requete: async (_, o) => { envois.push(o.body); return envois.length === 1 ? Response.json({ retry_after: 0.3 }, { status: 429 }) : Response.json({ id: '1' }); },
  });
  let n = 0;
  await discord.modifier('s', 'm', async () => ({ content: String(++n) }));
  assert.deepEqual(envois, ['{"content":"1"}', '{"content":"2"}']);
  assert.deepEqual(attentes, [300]);
});

test('les commandes respectent les règles de Discord', () => {
  const verifier = (x) => {
    assert.match(x.name, /^[-_\p{Ll}\p{N}]{1,32}$/u);
    assert.ok(x.description.length <= 100, x.description);
    const o = x.options ?? [];
    assert.deepEqual(o.map((y) => !y.required), o.map((y) => !y.required).sort(), 'les options obligatoires d’abord');
    o.forEach(verifier);
  };
  COMMANDES.forEach(verifier);
});
