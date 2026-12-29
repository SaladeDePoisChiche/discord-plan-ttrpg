import test from 'node:test';
import assert from 'node:assert/strict';
import { lea, tom, sam, max, TOUS, boutons, trouver, lancer } from './outils/partie.js';

test('changer un oui en non retire « Valider », même pour un vieux clic', async () => {
  const t = await lancer();
  await t.commande(lea, 'session');
  const [vote] = t.salon;
  let prive;
  for (const qui of TOUS) prive = await t.voter(qui, vote, () => 'oui');
  assert.equal(boutons(vote).filter((b) => b.custom_id.startsWith('ok:')).length, 8);
  const ancien = trouver(vote, 'ok:').custom_id;
  await t.cliquer(max, prive, 'date:', [ancien.split(':')[1]]);
  await t.clic(max, prive, trouver(prive, 'vote:').custom_id.replace(/oui$/, 'non'));
  assert.equal(boutons(vote).filter((b) => b.custom_id.startsWith('ok:')).length, 7);
  await t.clic(tom, vote, ancien);
  assert.equal(t.agenda.evenements.length, 0);
  assert.match(t.prives.at(-1).content, /ne peut pas être validée/);
});

test('deux clics sur Valider en même temps : un seul événement', async () => {
  const t = await lancer();
  await t.commande(lea, 'session');
  const [vote] = t.salon;
  for (const qui of TOUS) await t.voter(qui, vote, () => 'oui');
  const [a, b] = boutons(vote).filter((x) => x.custom_id.startsWith('ok:'));
  await Promise.all([t.clic(tom, { ...vote }, a.custom_id), t.clic(sam, { ...vote }, b.custom_id)]);
  assert.equal(t.agenda.evenements.length, 1);
});
