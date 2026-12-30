// Les textes et les boutons affichés dans Discord.
import { creneauEnClair, jourEnClair, JOURS, numeroJour } from './dates.js';

const VERT = 3, BLEU = 1, GRIS = 2, ROUGE = 4;
const PERSONNE = { parse: [] }; // ne notifie personne
const TOUS = { parse: ['everyone'] };
const bouton = (custom_id, label, style = GRIS, emoji) => ({ type: 2, custom_id, label, style, ...(emoji && { emoji: { name: emoji } }) });
const ligne = (...components) => ({ type: 1, components });
const rangees = (boutons) => Array.from({ length: Math.ceil(boutons.length / 5) }, (_, i) => ligne(...boutons.slice(i * 5, i * 5 + 5)));
const pluriel = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;
const nomSur = (nom) => nom.slice(0, 32).replace(/[\\*_~`|<>[\]()#@]/g, '\\$&');
const MARQUES = { oui: '✅', peut: '❔', non: '❌' };
const MOTS = { oui: 'oui', peut: 'peut-être', non: 'non' };
const boutonIndispo = () => bouton('indispo', 'Je ne suis pas dispo', GRIS, '🚫');
const majuscule = (x) => x[0].toUpperCase() + x.slice(1);

export const texteSimple = (content) => ({ content, embeds: [], components: [], allowed_mentions: PERSONNE });

export const convient = (c, joueurs) => c.reponses.length >= joueurs && c.reponses.every((r) => r.reponse !== 'non');
export const refusee = (c) => c.reponses.some((r) => r.reponse === 'non');

/** Le message du vote. creneaux : ceux du tour en cours. */
export function messageVote({ session, creneaux, joueurs, prevenir = false }) {
  const lignes = creneaux.map((c, i) => {
    const noms = (sorte) => c.reponses.filter((r) => r.reponse === sorte).map((r) => nomSur(r.nom)).join(', ');
    const votes = Object.keys(MARQUES).filter(noms).map((s) => `${MARQUES[s]} ${noms(s)}`).join(' · ');
    return `**${i + 1}. ${majuscule(creneauEnClair(c))}**${convient(c, joueurs) ? ' 🎉' : ''}`
      + (c.genes ? `\n⚠️ ${pluriel(c.genes, 'personne a noté', 'personnes ont noté')} une indispo` : '')
      + (votes ? `\n${votes}` : '');
  });
  const fini = [...Map.groupBy(creneaux.flatMap((c) => c.reponses), (r) => r.personne).values()].filter((r) => r.length === creneaux.length).length;
  const toutRefuse = creneaux.every(refusee);
  return {
    content: '@everyone On cale la prochaine session !',
    embeds: [{
      title: '🎲 Quand est-ce qu’on joue ?',
      description: lignes.join('\n\n') + (toutRefuse ? '\n\n**Aucune date ne va à tout le monde.** Demandez-en d’autres 👇' : ''),
      footer: { text: `${pluriel(fini, 'personne a', 'personnes ont')} répondu à tout, sur ${joueurs}` },
      color: 0x5865f2,
    }],
    components: [
      ligne(
        bouton(`rep:${session.id}`, 'Répondre', BLEU, '🗳️'),
        boutonIndispo(),
        ...(toutRefuse ? [bouton(`autres:${session.id}:${session.tour}`, 'Autres dates', GRIS, '🔄')] : []),
      ),
      ...rangees(creneaux.flatMap((c, i) => (convient(c, joueurs)
        ? [bouton(`ok:${c.id}`, `Valider ${i + 1} : ${JOURS[numeroJour(c.date)]} ${jourEnClair(c.date)}`, VERT)] : []))),
    ],
    allowed_mentions: prevenir ? TOUS : PERSONNE,
  };
}

export const messageValide = (c) => texteSimple(`✅ Vote terminé : on joue **${creneauEnClair(c)}**.`);
export const messageAnnonce = (c, nom) => ({
  content: `@everyone 🎲 **On joue ${creneauEnClair(c)} !**\nValidé par ${nomSur(nom)}, et ajouté à l’agenda.`,
  allowed_mentions: TOUS,
});

/** Une date à la fois : trois gros boutons, lisibles sur téléphone. */
export const question = (c, rang, total) => ({
  ...texteSimple(`**Date ${rang} sur ${total}**\n📅 ${majuscule(creneauEnClair(c))}`),
  components: [ligne(
    bouton(`vote:${c.id}:oui`, 'Oui', VERT),
    bouton(`vote:${c.id}:peut`, 'Peut-être', GRIS),
    bouton(`vote:${c.id}:non`, 'Non', ROUGE),
  )],
});

export function recapitulatif(session, creneaux, personne) {
  const mienne = (c) => c.reponses.find((r) => r.personne === personne).reponse;
  return {
    ...texteSimple(`**C’est noté, merci !** Tes réponses :\n${creneaux.map((c) => `${MARQUES[mienne(c)]} ${creneauEnClair(c)}`).join('\n')}`),
    components: [ligne({
      type: 3, custom_id: `date:${session.id}`, placeholder: 'Changer une réponse',
      options: creneaux.map((c) => ({ label: majuscule(creneauEnClair(c)), value: String(c.id), description: `Ta réponse : ${MOTS[mienne(c)]}` })),
    })],
  };
}

export const dejaUnVote = (session, serveur) => ({
  ...texteSimple(session.message
    ? `Un vote est déjà en cours : https://discord.com/channels/${serveur}/${session.salon}/${session.message}`
    : 'Un vote est déjà en cours.'),
  components: [ligne(bouton(`stop:${session.id}`, 'Arrêter ce vote', ROUGE))],
});

/** Le message à épingler, ou à laisser seul dans un petit salon. */
export const messageBouton = () => ({
  content: '',
  embeds: [{
    title: '🚫 Pas dispo un jour ?',
    description: 'Touche le bouton et choisis tes jours, il n’y a rien à écrire. Le bot évitera ces dates.',
    color: 0x5865f2,
  }],
  components: [ligne(boutonIndispo())],
  allowed_mentions: PERSONNE,
});

// Noter une indispo en trois choix : la semaine (ou le rang dans le mois), les jours, le moment.
const RANGS = { 1: 'premier', 2: 'deuxième', 3: 'troisième', 4: 'quatrième', 5: 'dernier' };
const RECOMMENCER = bouton('ajouter', 'Recommencer', GRIS, '↩️');
export const choixSemaine = (lundis, avant = '') => ({
  ...texteSimple(`${avant}**Quelle semaine n’es-tu pas dispo ?**`),
  components: [
    ligne({
      type: 3, custom_id: 'semaine', placeholder: 'Choisir une semaine',
      options: [
        ...lundis.map((l, i) => ({ label: i ? `Semaine du lundi ${jourEnClair(l)}` : 'Cette semaine', value: l })),
        { label: 'Toutes les semaines', value: 'toutes', description: 'Par exemple tous les mardis' },
        { label: 'Tous les mois', value: 'mois', description: 'Par exemple le premier samedi du mois' },
      ],
    }),
    ligne(bouton('liste', 'Voir ou retirer mes indispos', GRIS, '📋')),
  ],
});

/** Même menu que la semaine : la réponse prend sa place. */
export const choixRang = () => ({
  ...texteSimple('**Lequel dans le mois ?** Tu choisis le jour juste après.'),
  components: [
    ligne({
      type: 3, custom_id: 'semaine', placeholder: 'Le premier, le dernier…',
      options: Object.entries(RANGS).map(([n, nom]) => ({ label: `Le ${nom} du mois`, value: `mois${n}` })),
    }),
    ligne(RECOMMENCER),
  ],
});

const chaque = (jour, rang) => (rang ? `le ${RANGS[rang]} ${JOURS[jour]} du mois` : `tous les ${JOURS[jour]}s`);
const nomDuJour = ({ jour, date, rang }) => (date ? `${JOURS[jour]} ${jourEnClair(date)}` : chaque(jour, rang));
export function choixJours(semaine, jours) {
  const options = jours.map((j) => ({ label: majuscule(nomDuJour(j)), value: String(j.jour) }));
  if (jours[0].date && jours.length > 1) options.unshift({ label: 'Toute la semaine', value: 'tout' });
  return {
    ...texteSimple('**Quels jours ?** Tu peux en cocher plusieurs.'),
    components: [
      ligne({ type: 3, custom_id: `jours:${semaine}`, placeholder: 'Cocher un ou plusieurs jours', min_values: 1, max_values: options.length, options }),
      ligne(RECOMMENCER),
    ],
  };
}

export function choixMoment(semaine, jours) {
  const debut = `quand:${semaine}:${jours.map((j) => j.jour).join('')}`;
  return {
    ...texteSimple(`**Pas dispo quand ?**\n${jours.map((j) => `• ${majuscule(nomDuJour(j))}`).join('\n')}`),
    components: [
      ligne(bouton(`${debut}:soir`, 'Le soir', BLEU), bouton(`${debut}:aprem`, 'L’après-midi', BLEU), bouton(`${debut}:journee`, 'Toute la journée', BLEU)),
      ligne(RECOMMENCER),
    ],
  };
}

/** ajoutees : les numéros à effacer si on annule. voteAFaire : la personne n'a pas fini de répondre au vote. */
export const indisposNotees = (liste, ajoutees, aujourdhui, voteAFaire) => ({
  ...texteSimple(`**C’est noté, merci !** Tu n’es pas dispo :\n${liste.map((x) => `• ${indispoEnClair(x, aujourdhui)}`).join('\n')}`
    + (voteAFaire ? '\n\n🗳️ Un vote est en cours : pense à y répondre aussi, avec le bouton « Répondre ».' : '')),
  components: [ligne(
    bouton('ajouter', 'En ajouter une autre', BLEU),
    ...(ajoutees.length ? [bouton(`annuler:${ajoutees.join('-')}`, 'Annuler', ROUGE)] : []),
  )],
});

export function indispoEnClair({ jour, rang, moment, du, au }, aujourdhui) {
  const quand = { soir: ', le soir', aprem: ', l’après-midi', journee: '' }[moment];
  if (rang) return chaque(jour, rang) + quand;
  if (jour !== null) return `${chaque(jour)}${{ soir: ' soir', aprem: ' après-midi', journee: '' }[moment]}${au ? `, jusqu’au ${jourEnClair(au, true)}` : ''}`;
  const annee = (d) => jourEnClair(d, d.slice(0, 4) !== aujourdhui.slice(0, 4));
  return (du === au ? `le ${annee(du)}` : `du ${annee(du)} au ${annee(au)}`) + quand;
}

export function listeIndispos(indispos, personne, aujourdhui) {
  const ajouter = ligne(bouton('ajouter', 'Ajouter une indispo', BLEU));
  if (!indispos.length) return { ...texteSimple('Personne n’a noté d’indispo.'), components: [ajouter] };
  const blocs = [...Map.groupBy(indispos, (i) => i.personne).values()]
    .map((liste) => `**${nomSur(liste[0].nom)}**\n${liste.map((i) => `• ${indispoEnClair(i, aujourdhui)}`).join('\n')}`);
  let texte = blocs.join('\n\n');
  if (texte.length > 3900) texte = `${texte.slice(0, texte.lastIndexOf('\n', 3900))}\n…`;
  const miennes = indispos.filter((i) => i.personne === personne).slice(0, 25); // 25 : limite de Discord
  return {
    ...texteSimple(''),
    embeds: [{ title: '📋 Les indispos', description: texte, color: 0x5865f2 }],
    components: [...(miennes.length ? [ligne({
      type: 3, custom_id: 'retirer', placeholder: 'Retirer une de mes indispos',
      options: miennes.map((i) => ({ label: majuscule(indispoEnClair(i, aujourdhui)), value: String(i.id) })),
    })] : []), ajouter],
  };
}
