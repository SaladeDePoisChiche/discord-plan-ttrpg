import test from 'node:test';
import assert from 'node:assert/strict';
import { creneauEnClair, gene, instants, lireDate, numeroJour, proposer } from '../server/dates.js';
import { config } from '../simulateur/faux-discord.js';

const maintenant = new Date('2026-12-29T10:00:00Z'); // un mardi
const lancer = (x = {}) => proposer({ config, maintenant, occupes: [], indispos: [], ...x });

test('8 dates différentes, dans l’ordre, étalées, sur 6 semaines au plus', () => {
  const dates = lancer();
  assert.equal(dates.length, 8);
  assert.deepEqual(dates.map((c) => c.date), [...new Set(dates.map((c) => c.date))].sort());
  assert.ok(dates[0].date > '2026-12-29' && dates.at(-1).date <= '2027-02-09');
  assert.ok(new Set(dates.map((c) => numeroJour(c.date))).size >= 5, 'les jours varient');
});

test('évite l’agenda, les indispos et les dates déjà vues', () => {
  const premieres = lancer();
  const occupe = instants(premieres[0], config.fuseau);
  const indispos = [{ personne: 'a', jour: 6, moment: 'journee', du: '2026-01-01', au: null }];
  const dates = lancer({ occupes: [occupe], indispos, dejaVues: premieres.slice(1) });
  assert.equal(dates.length, 8);
  assert.ok(dates.every((c) => numeroJour(c.date) !== 6 && c.genes === 0));
  for (const p of premieres) assert.ok(!dates.some((c) => c.date === p.date && c.moment === p.moment));
});

test('un événement qui finit pile au début ne gêne pas', () => {
  const [c] = lancer();
  const { debut } = instants(c, config.fuseau);
  assert.deepEqual(lancer({ occupes: [{ debut: new Date(debut - 3_600_000), fin: debut }] })[0], c);
});

test('complète avec les dates qui gênent le moins de monde', () => {
  const tousLesJours = (personne, sauf) => [0, 1, 2, 3, 4, 5, 6].filter((j) => !sauf.includes(j))
    .map((jour) => ({ personne, jour, moment: 'journee', du: '2026-01-01', au: null }));
  // a n'est libre que le lundi ; b ne l'est que lundi et mardi.
  const dates = lancer({ indispos: [...tousLesJours('a', [1]), ...tousLesJours('b', [1, 2])] });
  assert.equal(dates.length, 8);
  assert.equal(dates.filter((c) => numeroJour(c.date) === 1 && c.genes === 0).length, 6);
  assert.equal(dates.filter((c) => numeroJour(c.date) === 2 && c.genes === 1).length, 2);
});

test('indispos : périodes, moments et fin', () => {
  const c = { date: '2027-01-12', moment: 'soir' }; // un mardi
  const i = { jour: null, moment: 'journee', du: '2027-01-10', au: '2027-01-12' };
  assert.ok(gene(i, c));
  assert.ok(!gene({ ...i, au: '2027-01-11' }, c));
  assert.ok(!gene({ ...i, moment: 'aprem' }, c));
  assert.ok(gene({ jour: 2, moment: 'soir', du: '2026-12-29', au: null }, c));
  assert.ok(!gene({ jour: 3, moment: 'soir', du: '2026-12-29', au: null }, c));
});

test('lire une date écrite à la main', () => {
  const lire = (x) => lireDate(x, '2026-12-29');
  assert.equal(lire('10/01'), '2027-01-10');
  assert.equal(lire('30/12'), '2026-12-30');
  assert.equal(lire(' 10/1/27 '), '2027-01-10');
  assert.equal(lire('1er Février'), '2027-02-01');
  assert.equal(lire('10 aout 2027'), '2027-08-10');
  assert.equal(lire('2027-01-10'), '2027-01-10');
  assert.equal(lire('29/02'), '2028-02-29');
  for (const x of ['31/02', '29/02/2027', '12/13', '0/1', 'mardi', '10 truc', '']) assert.equal(lire(x), null, x);
});

test('été comme hiver, 19h reste 19h à Paris', () => {
  const debut = (date) => instants({ date, debut: '19:00', fin: '23:00' }, 'Europe/Paris').debut.toISOString();
  assert.equal(debut('2027-01-15'), '2027-01-15T18:00:00.000Z');
  assert.equal(debut('2027-07-15'), '2027-07-15T17:00:00.000Z');
  assert.equal(creneauEnClair({ date: '2027-02-01', debut: '19:00', fin: '23:00' }), 'lundi 1er février, 19h-23h');
});

test('indispos mensuelles : premier, quatrième, dernier', () => {
  const touches = (rang, jour, mois, nb) => Array.from({ length: nb }, (_, i) => `${mois}-${String(i + 1).padStart(2, '0')}`)
    .filter((date) => gene({ jour, rang, moment: 'journee', du: '2026-12-29', au: null }, { date, moment: 'soir' }))
    .map((d) => Number(d.slice(8)));
  assert.deepEqual(touches(1, 6, '2027-01', 31), [2]);
  assert.deepEqual(touches(1, 5, '2027-01', 31), [1], 'le mois commence ce jour-là');
  // Cinq samedis en janvier 2027 : le quatrième n'est pas le dernier. Quatre en février : c'est le même.
  assert.deepEqual(touches(4, 6, '2027-01', 31), [23]);
  assert.deepEqual(touches(5, 6, '2027-01', 31), [30]);
  assert.deepEqual(touches(4, 6, '2027-02', 28), [27]);
  assert.deepEqual(touches(5, 6, '2027-02', 28), [27]);
  assert.deepEqual(touches(5, 0, '2027-12', 31), [26], 'en fin d’année');
  const dates = lancer({ indispos: [{ personne: 'lea', jour: 6, rang: 1, moment: 'journee', du: '2026-12-29', au: null }] });
  assert.ok(dates.every((c) => !['2027-01-02', '2027-02-06'].includes(c.date) && c.genes === 0));
});
