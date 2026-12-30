import test from 'node:test';
import assert from 'node:assert/strict';
import { fauxAgenda } from '../simulateur/faux-discord.js';
import { lea, tom, TOUS, lancer } from './outils/partie.js';

test('l’agenda tombe en panne ou se remplit : rien n’est perdu', async () => {
  const agenda = fauxAgenda();
  const t = await lancer({ agenda });
  await t.commande(lea, 'session');
  const [vote] = t.salon;
  for (const qui of TOUS) await t.voter(qui, vote, () => 'oui');
  const { ajouter } = agenda;
  agenda.ajouter = async () => { throw new Error('panne'); };
  await t.cliquer(tom, vote, 'ok:');
  assert.match(t.prives.at(-1).content, /Oups/);
  agenda.ajouter = ajouter;
  agenda.occupes = async (debut, fin) => [{ debut, fin }];
  await t.cliquer(tom, vote, 'ok:');
  assert.match(t.prives.at(-1).content, /autre chose dans l’agenda/);
  agenda.occupes = async () => [];
  await t.cliquer(tom, vote, 'ok:');
  assert.equal(agenda.evenements.length, 1);
});

test('Discord refuse le message : le vote ne reste pas bloqué', async () => {
  const t = await lancer({ surcharge: { publier: async () => { throw new Error('interdit'); } } });
  assert.match((await t.commande(lea, 'session')).content, /Oups/);
  assert.match((await t.commande(lea, 'session')).content, /Oups/, 'et pas « déjà en cours »');
});

test('sécurité : signature, vieux messages, autre serveur', async () => {
  const t = await lancer();
  assert.equal((await t.brut({ type: 1 })).r.status, 200);
  assert.equal((await t.brut({ type: 1 }, { signature: '00'.repeat(64) })).r.status, 401);
  assert.equal((await t.brut({ type: 1 }, { signature: 'zz' })).r.status, 401);
  assert.equal((await t.brut({ type: 1 }, { horodatage: '1700000000' })).r.status, 401);
  const { r } = await t.brut({ type: 2, guild_id: 'ailleurs', member: { user: lea }, data: { name: 'session' } });
  assert.match((await r.json()).data.content, /que sur le serveur/);
  assert.equal(t.salon.length, 0);
});

test('la vérification de Discord déclare les commandes, et échoue si c’est impossible', async () => {
  const t = await lancer();
  await t.brut({ type: 1, application_id: 'bot' });
  const [[application, serveur, commandes]] = t.declarees;
  assert.deepEqual([application, serveur], ['bot', 'serveur-test']);
  assert.deepEqual(commandes.map((c) => c.name), ['session', 'indispo', 'bouton-indispo', 'list-indispo']);
  await t.brut({ type: 1 }, { signature: '00'.repeat(64) });
  assert.equal(t.declarees.length, 1, 'rien sans une vraie signature');
  const panne = await lancer({ surcharge: { declarer: async () => { throw new Error('refusé'); } } });
  assert.equal((await panne.brut({ type: 1 })).r.status, 500);
});
