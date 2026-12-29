import test from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../simulateur/faux-discord.js';
import { lea, tom, TOUS, boutons, trouver, lancer } from './outils/partie.js';

test('/indispo et /list-indispo', async () => {
  const t = await lancer();
  const option = (name, value) => ({ name, value });
  const semaine = (...o) => [{ name: 'chaque-semaine', options: o }];
  const dates = (...o) => [{ name: 'dates', options: o }];
  assert.match((await t.commande(lea, 'indispo', semaine(option('jour', 2), option('moment', 'soir')))).content, /tous les mardis soir\*\*/);
  assert.match((await t.commande(tom, 'indispo', dates(option('du', '10/01'), option('au', '17/01')))).content, /du 10 janvier 2027 au 17 janvier 2027/);
  assert.match((await t.commande(tom, 'indispo', dates(option('du', 'bientôt')))).content, /pas à lire/);
  assert.match((await t.commande(tom, 'indispo', dates(option('du', '10/01/2027'), option('au', '09/01/2027')))).content, /avant le début/);

  await t.commande(lea, 'session');
  const texte = t.salon[0].embeds[0].description;
  assert.doesNotMatch(texte, /Mardi|1[0-7] janvier/);

  const liste = await t.commande(lea, 'list-indispo');
  assert.match(liste.embeds[0].description, /Léa[^]*mardis soir[^]*Tom[^]*10 janvier/);
  const choix = trouver(liste, 'retirer').options;
  assert.equal(choix.length, 1, 'seulement les siennes');
  await t.clic(tom, liste, 'retirer', [choix[0].value]);
  assert.match(liste.embeds[0].description, /mardis soir/, 'Tom ne peut pas retirer celle de Léa');
  await t.clic(lea, liste, 'retirer', [choix[0].value]);
  assert.doesNotMatch(liste.embeds[0].description, /mardis soir/);
  t.avancer('2027-01-18T10:00:00Z');
  assert.match((await t.commande(lea, 'list-indispo')).content, /Personne/);
});

test('un pseudo ne peut pas casser l’affichage, et tout tient dans Discord', async () => {
  const t = await lancer();
  const gens = TOUS.map((p, i) => ({ ...p, nom: i ? 'X'.repeat(32) : '**@everyone**' }));
  await t.commande(gens[0], 'session');
  for (const qui of gens) await t.voter(qui, t.salon[0], () => 'peut');
  const { description } = t.salon[0].embeds[0];
  assert.ok(description.includes('\\*\\*\\@everyone\\*\\*'));
  assert.ok(description.length < 4096);
  assert.ok(boutons(t.salon[0]).every((b) => b.label.length <= 80));
  assert.equal(config.nombreDates, 8);
});
