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

const MOMENTS = { soir: ' soir', aprem: ' après-midi', journee: '' };
export function indispoEnClair({ jour, moment, du, au }, aujourdhui) {
  if (jour !== null) return `tous les ${JOURS[jour]}s${MOMENTS[moment]}${au ? `, jusqu’au ${jourEnClair(au, true)}` : ''}`;
  const annee = (d) => jourEnClair(d, d.slice(0, 4) !== aujourdhui.slice(0, 4));
  const quand = { soir: ', le soir', aprem: ', l’après-midi', journee: '' }[moment];
  return (du === au ? `le ${annee(du)}` : `du ${annee(du)} au ${annee(au)}`) + quand;
}

export function listeIndispos(indispos, personne, aujourdhui) {
  if (!indispos.length) return texteSimple('Personne n’a noté d’indispo. Pour en ajouter une : `/indispo`');
  const blocs = [...Map.groupBy(indispos, (i) => i.personne).values()]
    .map((liste) => `**${nomSur(liste[0].nom)}**\n${liste.map((i) => `• ${indispoEnClair(i, aujourdhui)}`).join('\n')}`);
  let texte = blocs.join('\n\n');
  if (texte.length > 3900) texte = `${texte.slice(0, texte.lastIndexOf('\n', 3900))}\n…`;
  const miennes = indispos.filter((i) => i.personne === personne).slice(0, 25); // 25 : limite de Discord
  return {
    ...texteSimple(''),
    embeds: [{ title: '📋 Les indispos', description: texte, color: 0x5865f2 }],
    components: miennes.length ? [ligne({
      type: 3, custom_id: 'retirer', placeholder: 'Retirer une de mes indispos',
      options: miennes.map((i) => ({ label: majuscule(indispoEnClair(i, aujourdhui)), value: String(i.id) })),
    })] : [],
  };
}
