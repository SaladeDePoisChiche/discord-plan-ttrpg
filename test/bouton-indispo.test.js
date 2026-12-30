import test from 'node:test';
import assert from 'node:assert/strict';
import { lea, tom, boutons, trouver, lancer } from './outils/partie.js';

// On est le mardi 29 décembre 2026.
test('noter une indispo sans rien écrire, depuis le message à part', async () => {
  const t = await lancer();
  await t.commande(lea, 'bouton-indispo');
  assert.equal(t.salon.length, 1, 'visible par tout le monde');
  const noter = async (qui, semaine, jours, moment) => {
    const m = await t.cliquer(qui, t.salon[0], 'indispo');
    assert.equal(m.pour, qui.id, 'la suite est privée');
    await t.cliquer(qui, m, 'semaine', [semaine]);
    await t.cliquer(qui, m, 'jours:', jours);
    await t.clic(qui, m, boutons(m).find((b) => b.custom_id.endsWith(`:${moment}`)).custom_id);
    return m;
  };

  const m = await t.cliquer(tom, t.salon[0], 'indispo');
  assert.deepEqual(trouver(m, 'semaine').options.map((o) => o.value),
    ['2026-12-28', '2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25', '2027-02-01', '2027-02-08', 'toutes', 'mois']);
  await t.cliquer(tom, m, 'semaine', ['2026-12-28']);
  assert.equal(trouver(m, 'jours:').options[1].label, 'Mardi 29 décembre', 'pas les jours passés');

  // Mardi, mercredi et samedi : une période de deux jours, et un jour seul.
  const fait = await noter(tom, '2027-01-04', ['6', '2', '3'], 'soir');
  assert.match(fait.content, /du 5 janvier 2027 au 6 janvier 2027, le soir\n• le 9 janvier 2027, le soir/);
  assert.doesNotMatch(fait.content, /vote/);
  assert.match((await noter(tom, '2027-01-11', ['tout', '3'], 'journee')).content, /du 11 janvier 2027 au 17 janvier 2027$/);
  assert.match((await noter(lea, 'toutes', ['2', '0'], 'journee')).content, /tous les mardis\n• tous les dimanches$/);

  await t.commande(lea, 'session');
  assert.doesNotMatch(t.salon[1].embeds[0].description, /Mardi|Dimanche|1[1-7] janvier|⚠️/);

  // Annuler n'efface que ce qu'on vient d'ajouter ; une indispo déjà notée n'est pas doublée.
  const encore = await noter(lea, 'toutes', ['2', '4'], 'journee');
  await t.cliquer(lea, encore, 'annuler:');
  assert.match(encore.content, /annulé/);
  await t.cliquer(lea, encore, 'liste');
  assert.equal(trouver(encore, 'retirer').options.length, 2);
  assert.equal(trouver(await noter(lea, 'toutes', ['2'], 'journee'), 'annuler:'), undefined);
  assert.deepEqual(t.erreurs, []);
});

test('le bouton sous le vote rappelle de voter, sauf si c’est fait', async () => {
  const t = await lancer();
  await t.commande(lea, 'session');
  const noter = async () => {
    const m = await t.cliquer(tom, t.salon[0], 'indispo');
    await t.cliquer(tom, m, 'semaine', ['toutes']);
    await t.cliquer(tom, m, 'jours:', ['1']);
    return t.cliquer(tom, m, 'quand:');
  };
  assert.match((await noter()).content, /pense à y répondre/);
  await t.voter(tom, t.salon[0], () => 'oui');
  assert.doesNotMatch((await noter()).content, /pense à y répondre/);
});

test('un vieux message ne note pas des jours passés', async () => {
  const t = await lancer();
  await t.commande(lea, 'bouton-indispo');
  const m = await t.cliquer(lea, t.salon[0], 'indispo');
  await t.cliquer(lea, m, 'semaine', ['2026-12-28']);
  await t.cliquer(lea, m, 'jours:', ['2']);
  t.avancer('2027-01-20T10:00:00Z');
  await t.cliquer(lea, m, 'quand:');
  assert.match(m.content, /passés/);
  await t.cliquer(lea, m, 'semaine', ['2026-12-28']);
  assert.match(m.content, /passés/);
  await t.cliquer(lea, m, 'liste');
  assert.match(m.content, /Personne/);
});

test('« le premier samedi du mois », « le dernier dimanche du mois »', async () => {
  const t = await lancer();
  await t.commande(lea, 'bouton-indispo');
  const noter = async (rang, jours, moment) => {
    const m = await t.cliquer(lea, t.salon[0], 'indispo');
    await t.cliquer(lea, m, 'semaine', ['mois']);
    assert.equal(trouver(m, 'semaine').options.at(-1).label, 'Le dernier du mois');
    await t.cliquer(lea, m, 'semaine', [rang]);
    assert.equal(trouver(m, 'jours:').options.length, 7, 'pas de « Toute la semaine »');
    await t.cliquer(lea, m, 'jours:', jours);
    return t.clic(lea, m, boutons(m).find((b) => b.custom_id.endsWith(`:${moment}`)).custom_id);
  };
  assert.match((await noter('mois1', ['6'], 'journee')).content, /le premier samedi du mois$/);
  const fait = await noter('mois5', ['0'], 'soir');
  assert.match(fait.content, /le dernier dimanche du mois, le soir$/);
  assert.equal(trouver(await noter('mois5', ['0'], 'soir'), 'annuler:'), undefined, 'pas de doublon');

  const liste = await t.commande(lea, 'list-indispo');
  assert.match(liste.embeds[0].description, /premier samedi[^]*dernier dimanche/);
  await t.cliquer(lea, fait, 'annuler:');
  const reste = await t.commande(lea, 'list-indispo');
  assert.match(reste.embeds[0].description, /premier samedi/);
  assert.doesNotMatch(reste.embeds[0].description, /dernier dimanche/);
  assert.deepEqual(t.erreurs, []);
});
