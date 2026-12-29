// Calcul des dates. Aucune lecture de base ni de réseau ici.
const JOUR_MS = 86_400_000;
export const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

const jourUTC = (date) => Date.parse(`${date}T00:00:00Z`);
export const ajouterJours = (date, n) => new Date(jourUTC(date) + n * JOUR_MS).toISOString().slice(0, 10);
export const numeroJour = (date) => new Date(jourUTC(date)).getUTCDay();

function horlogeLocale(instant, fuseau) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: fuseau, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    }).formatToParts(instant).map(({ type, value }) => [type, value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, ms: Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) };
}
export const dateLocale = (instant, fuseau) => horlogeLocale(instant, fuseau).date;

// « 2027-01-15 » + « 19:00 » à Paris -> instant exact, été comme hiver.
export function versInstant(date, heure, fuseau) {
  const voulu = Date.parse(`${date}T${heure}:00Z`);
  let instant = voulu;
  for (let i = 0; i < 2; i++) instant += voulu - horlogeLocale(new Date(instant), fuseau).ms;
  return new Date(instant);
}

export function jourEnClair(date, avecAnnee = false) {
  const [annee, mois, jour] = date.split('-').map(Number);
  return `${jour === 1 ? '1er' : jour} ${MOIS[mois - 1]}${avecAnnee ? ` ${annee}` : ''}`;
}
const heure = (h) => h.replace(/^0/, '').replace(':00', 'h').replace(':', 'h');
export const creneauEnClair = (c) => `${JOURS[numeroJour(c.date)]} ${jourEnClair(c.date)}, ${heure(c.debut)}-${heure(c.fin)}`;

const sansAccents = (x) => x.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * « 10/01 », « 10/01/2027 », « 10 janvier » ou « 2027-01-10 » -> « 2027-01-10 ». null si illisible.
 * Sans année, c'est la première date qui n'est pas avant « depuis ».
 */
export function lireDate(texte, depuis) {
  const t = sansAccents(texte.trim());
  let jour, mois, annee, m;
  if ((m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) [, annee, mois, jour] = m.map(Number);
  else if ((m = t.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}|\d{2}))?$/))) [, jour, mois, annee] = m.map(Number);
  else if ((m = t.match(/^(\d{1,2})(?:er)? ([a-z]+)(?: (\d{4}))?$/))) {
    jour = Number(m[1]);
    mois = MOIS.findIndex((x) => sansAccents(x) === m[2]) + 1;
    annee = m[3] && Number(m[3]);
  } else return null;
  if (annee < 100) annee += 2000;
  const former = (a) => {
    const d = new Date(Date.UTC(a, mois - 1, jour));
    return d.getUTCMonth() === mois - 1 && d.getUTCDate() === jour ? d.toISOString().slice(0, 10) : null;
  };
  if (!(mois >= 1 && mois <= 12 && jour >= 1)) return null;
  if (annee) return former(annee);
  const debut = Number(depuis.slice(0, 4));
  for (let a = debut; a <= debut + 8; a++) { // 8 ans : de quoi retrouver un 29 février
    const d = former(a);
    if (d && d >= depuis) return d;
  }
  return null;
}

export const seChevauchent = (a, b) => a.debut < b.fin && b.debut < a.fin;

export function gene(indispo, creneau) {
  if (creneau.date < indispo.du || (indispo.au && creneau.date > indispo.au)) return false;
  if (indispo.jour !== null && indispo.jour !== numeroJour(creneau.date)) return false;
  return indispo.moment === 'journee' || indispo.moment === creneau.moment;
}

export const instants = (c, fuseau) => ({ debut: versInstant(c.date, c.debut, fuseau), fin: versInstant(c.date, c.fin, fuseau) });

/** La période regardée : de demain à la fin de la dernière semaine. */
export function periode(config, maintenant) {
  const aujourdhui = dateLocale(maintenant, config.fuseau);
  return { du: ajouterJours(aujourdhui, 1), au: ajouterJours(aujourdhui, config.semaines * 7) };
}

/**
 * Choisit les dates à proposer, rangées dans l'ordre.
 * occupes : [{ debut, fin }] de l'agenda ; dejaVues : créneaux à ne pas reproposer.
 * D'abord les dates qui ne gênent personne, puis, s'il en manque, celles qui gênent le moins de monde.
 * On les étale sur les semaines en variant les jours.
 */
export function proposer({ config, maintenant, occupes, indispos, dejaVues = [] }) {
  const { du, au } = periode(config, maintenant);
  const vues = new Set(dejaVues.map((c) => `${c.date} ${c.moment}`));
  const candidats = [];
  for (let date = du; date <= au; date = ajouterJours(date, 1)) {
    const jour = numeroJour(date);
    const weekend = jour === 0 || jour === 6;
    const semaine = ajouterJours(date, -((jour + 6) % 7)); // son lundi
    for (const h of config.horaires[weekend ? 'weekend' : 'semaine']) {
      const c = { date, ...h };
      if (vues.has(`${date} ${h.moment}`)) continue;
      const quand = instants(c, config.fuseau);
      if (occupes.some((o) => seChevauchent(o, quand))) continue;
      const genes = new Set(indispos.filter((i) => gene(i, c)).map((i) => i.personne)).size;
      candidats.push({ ...c, genes, jour, weekend, semaine });
    }
  }

  const choisis = [];
  const compter = (test) => choisis.filter(test).length;
  const note = (c) => [
    compter((x) => x.date === c.date),
    compter((x) => x.semaine === c.semaine && x.weekend === c.weekend),
    compter((x) => x.jour === c.jour),
    compter((x) => x.weekend === c.weekend && x.moment === c.moment),
  ];
  const comparer = (a, b) => {
    const [na, nb] = [note(a), note(b)];
    const i = na.findIndex((x, k) => x !== nb[k]);
    return i < 0 ? 0 : na[i] - nb[i]; // à égalité, le tri garde l'ordre des dates
  };
  for (const genes of [...new Set(candidats.map((c) => c.genes))].sort((a, b) => a - b)) {
    const reste = new Set(candidats.filter((c) => c.genes === genes));
    for (let plafond = config.maxParSemaine; reste.size && choisis.length < config.nombreDates; plafond++) {
      for (const semaine of new Set([...reste].map((c) => c.semaine))) {
        while (choisis.length < config.nombreDates && compter((x) => x.semaine === semaine) < plafond) {
          const [meilleur] = [...reste].filter((c) => c.semaine === semaine).sort(comparer);
          if (!meilleur) break;
          reste.delete(meilleur);
          choisis.push(meilleur);
        }
      }
    }
  }
  return choisis
    .sort((a, b) => `${a.date} ${a.debut}`.localeCompare(`${b.date} ${b.debut}`))
    .map(({ date, moment, debut, fin, genes }) => ({ date, moment, debut, fin, genes }));
}
