import test from 'node:test';
import assert from 'node:assert/strict';
import { lea, tom, sam, ana, max, boutons, trouver, lancer } from './outils/partie.js';

test('du /session à l’agenda', async () => {
  const t = await lancer();
  await t.commande(lea, 'session');
  const [vote] = t.salon;
  assert.deepEqual(vote.allowed_mentions, { parse: ['everyone'] });
  assert.equal(vote.embeds[0].description.match(/\*\*\d\. /g).length, 8);

  for (const qui of [lea, tom, sam, ana]) await t.voter(qui, vote, (n) => (n === 2 ? 'peut' : 'non'));
  assert.equal(trouver(vote, 'ok:'), undefined, 'à 4, pas encore de bouton Valider');
  const recap = await t.voter(max, vote, (n) => (n === 2 ? 'oui' : 'non'));
  assert.match(recap.content, /C’est noté/);
  assert.equal(boutons(vote).filter((b) => b.custom_id.startsWith('ok:')).length, 1);

  await t.cliquer(tom, vote, 'ok:');
  assert.equal(t.agenda.evenements.length, 1);
  assert.equal(t.agenda.evenements[0].titre, 'Session JDR');
  assert.match(t.agenda.evenements[0].id, /^[a-v0-9]{5,1024}$/, 'id accepté par Google');
  assert.match(vote.content, /Vote terminé/);
  assert.equal(boutons(vote).length, 0);
  assert.match(t.salon[1].content, /@everyone.*On joue/);
  await t.commande(lea, 'session'); // un nouveau vote redevient possible
  assert.equal(t.salon.length, 3);
  assert.deepEqual(t.erreurs, []);
});

test('aucune date ne va : autres dates, une seule fois, jamais les mêmes', async () => {
  const t = await lancer();
  await t.commande(lea, 'session');
  const [vote] = t.salon;
  const avant = vote.embeds[0].description.match(/(?<=\*\*\d\. ).*?(?=\*\*)/g);
  assert.equal(trouver(vote, 'autres:'), undefined);
  await t.voter(ana, vote, () => 'non');
  const { custom_id } = trouver(vote, 'autres:');
  await Promise.all([t.clic(lea, vote, custom_id), t.clic(tom, vote, custom_id)]);
  assert.equal(t.salon.length, 2);
  assert.match(vote.content, /nouvelles sont proposées/);
  const apres = t.salon[1].embeds[0].description.match(/(?<=\*\*\d\. ).*?(?=\*\*)/g);
  assert.equal(apres.length, 8);
  assert.ok(apres.every((x) => !avant.includes(x)));
  await t.voter(ana, t.salon[1], () => 'oui');
  assert.match(t.salon[1].embeds[0].description, /✅ Ana/);
});

test('un seul vote à la fois, qu’on peut arrêter', async () => {
  const t = await lancer();
  await Promise.all([t.commande(lea, 'session'), t.commande(tom, 'session')]);
  assert.equal(t.salon.length, 1);
  const refus = await t.commande(sam, 'session');
  assert.match(refus.content, /déjà en cours/);
  await t.cliquer(sam, refus, 'stop:');
  assert.match(refus.content, /Vote arrêté/);
  assert.match(t.salon[0].content, /arrêté/);
  await t.commande(sam, 'session');
  assert.equal(t.salon.length, 2);
});
