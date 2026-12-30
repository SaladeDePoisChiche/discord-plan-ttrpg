// Le bot : reçoit les commandes et les clics de Discord, et y répond.
import { creneauEnClair, dateLocale, enIndispos, instants, joursDe, lireDate, periode, proposer, seChevauchent, semaines, versInstant } from './dates.js';
import { COMMANDES } from './commandes.js';
import { signatureValide } from './discord.js';
import {
  choixJours, choixMoment, choixRang, choixSemaine, dejaUnVote, indispoEnClair, indisposNotees, listeIndispos,
  messageAnnonce, messageBouton, messageValide, messageVote, question, recapitulatif, refusee, texteSimple,
} from './messages.js';

// Les façons de répondre à Discord, qui attend moins de 3 secondes.
const chuchoter = (message) => ({ type: 4, data: { ...message, flags: 64 } }); // visible par une seule personne
const afficher = (message) => ({ type: 4, data: message }); // visible par tout le salon, sans avoir besoin de droits
const remplacer = (message) => ({ type: 7, data: message });
const PATIENTER = { type: 5, data: { flags: 64 } };
const RIEN = { type: 6 };

export function creerApp({ config, base, agenda, discord, clePublique, serveur, maintenant = () => new Date(), journal = console.error }) {
  const { fuseau, joueurs } = config;
  const aujourdhui = () => dateLocale(maintenant(), fuseau);
  const duTour = async (session) => (await base.creneaux(session.id)).filter((c) => c.tour === session.tour);

  async function chercherDates(dejaVues) {
    const { du, au } = periode(config, maintenant());
    const [occupes, indispos] = await Promise.all([
      agenda.occupes(versInstant(du, '00:00', fuseau), versInstant(au, '23:59', fuseau)),
      base.indispos(aujourdhui()),
    ]);
    return proposer({ config, maintenant: maintenant(), occupes, indispos, dejaVues });
  }

  // Un message supprimé à la main ne doit rien bloquer.
  async function modifier(session, creer) {
    if (!session.message) return;
    try { await discord.modifier(session.salon, session.message, creer); } catch (e) { if (e.statut !== 404) throw e; }
  }
  async function publierVote(session) {
    const message = await discord.publier(session.salon, messageVote({ session, creneaux: await duTour(session), joueurs, prevenir: true }));
    await base.noterMessage(session.id, message.id);
  }
  /** Ce que doit afficher le message d'un tour, d'après la base. */
  async function etat(id, tour) {
    const session = await base.session(id);
    const creneaux = await base.creneaux(id);
    if (session.tour !== tour) return texteSimple('Aucune de ces dates n’allait : de nouvelles sont proposées plus bas 👇');
    if (session.statut === 'validee') return messageValide(creneaux.find((c) => c.id === session.creneau));
    if (session.statut === 'arretee') return texteSimple('Ce vote a été arrêté.');
    return messageVote({ session, creneaux: creneaux.filter((c) => c.tour === tour), joueurs });
  }
  const rafraichir = (session) => modifier(session, () => etat(session.id, session.tour)); // relu à chaque essai

  async function lancerSession(i) {
    const enCours = await base.enCours();
    if (enCours) return discord.completer(i, dejaUnVote(enCours, serveur));
    const creneaux = await chercherDates([]);
    if (!creneaux.length) return discord.completer(i, texteSimple(`Aucune date libre dans les ${config.semaines} prochaines semaines.`));
    const id = crypto.randomUUID().replaceAll('-', '');
    if (!await base.creerSession({ id, salon: i.channel_id, creneaux })) {
      return discord.completer(i, dejaUnVote(await base.enCours(), serveur));
    }
    try { await publierVote(await base.session(id)); } catch (e) {
      await base.arreter(id, maintenant().getTime());
      throw e;
    }
    return discord.completer(i, texteSimple('C’est parti, le vote est lancé !'));
  }

  function commandeIndispo(i, moi) {
    const { name: sorte, options = [] } = i.data.options[0];
    const o = Object.fromEntries(options.map((x) => [x.name, x.value]));
    const jour = aujourdhui();
    const illisible = (x) => chuchoter(texteSimple(`Je n’arrive pas à lire « ${x.replace(/[`*_~|<>@]/g, '')} ». Écris la date comme ça : 10/01 ou 10/01/2027.`));
    let du = jour, au = null;
    if (sorte === 'dates') {
      if (!(du = lireDate(o.du, jour))) return illisible(o.du);
      if (!(au = o.au ? lireDate(o.au, du) : du)) return illisible(o.au);
    } else if (o['jusqu-au'] && !(au = lireDate(o['jusqu-au'], jour))) return illisible(o['jusqu-au']);
    if (au && au < du) return chuchoter(texteSimple('La fin est avant le début : vérifie les dates.'));
    if (au && au < jour) return chuchoter(texteSimple('Cette date est déjà passée.'));
    const indispo = { jour: sorte === 'dates' ? null : o.jour, moment: o.moment ?? 'journee', du, au };
    return base.ajouterIndispos(moi.id, [indispo]).then(() => chuchoter(texteSimple(
      `C’est noté : pas dispo **${indispoEnClair(indispo, jour)}**.\nPour voir ou retirer tes indispos : \`/list-indispo\``)));
  }

  const semaineAChoisir = (avant) => choixSemaine(semaines(config, maintenant()), avant);
  const DEPASSE = 'Ces jours sont passés.\n';
  function joursChoisis(semaine, valeurs) {
    const jours = joursDe(semaine, aujourdhui());
    return valeurs.includes('tout') ? jours : jours.filter((j) => valeurs.includes(String(j.jour)));
  }
  async function noterIndispos(moi, semaine, valeurs, moment) {
    const liste = enIndispos(joursChoisis(semaine, valeurs), moment, aujourdhui());
    if (!liste.length) return semaineAChoisir(DEPASSE);
    const ajoutees = await base.ajouterIndispos(moi.id, liste);
    const vote = await base.enCours();
    const voteAFaire = vote && (await duTour(vote)).some((c) => !c.reponses.some((r) => r.personne === moi.id));
    return indisposNotees(liste, ajoutees, aujourdhui(), voteAFaire);
  }

  /** La prochaine date sans réponse, ou le récapitulatif quand tout est rempli. */
  async function suite(session, moi) {
    const creneaux = await duTour(session);
    const rang = creneaux.findIndex((c) => !c.reponses.some((r) => r.personne === moi.id));
    return rang < 0 ? recapitulatif(session, creneaux, moi.id) : question(creneaux[rang], rang + 1, creneaux.length);
  }
  const FERME = texteSimple('Ce vote est terminé, ou de nouvelles dates l’ont remplacé.');

  async function valider(i, moi, idCreneau) {
    const c = await base.creneau(idCreneau);
    const session = c && await base.session(c.session);
    const quand = c && instants(c, fuseau);
    if (c && quand.debut <= maintenant()) return discord.chuchoter(i, texteSimple('Cette date est déjà passée.'));
    if (!c || !await base.commencerValidation({ id: session.id, tour: c.tour }, c.id, joueurs, maintenant().getTime())) {
      return discord.chuchoter(i, texteSimple('Cette date ne peut pas être validée : elle ne va plus à tout le monde, ou quelqu’un vient de valider.'));
    }
    let fini = false;
    try {
      if ((await agenda.occupes(quand.debut, quand.fin)).some((o) => seChevauchent(o, quand))) {
        return await discord.chuchoter(i, texteSimple(`Il y a maintenant autre chose dans l’agenda ${creneauEnClair(c)}. Choisissez une autre date.`));
      }
      await agenda.ajouter({ id: `${session.id}${c.id}`, titre: config.titre, date: c.date, debut: c.debut, fin: c.fin });
      fini = true;
    } finally {
      await base.finirValidation(session.id, fini ? 'validee' : 'ouverte');
    }
    await rafraichir(session);
    return discord.publier(session.salon, messageAnnonce(c, moi.nom));
  }

  async function autresDates(i, id, tour) {
    const session = await base.session(id);
    const toutes = await base.creneaux(id);
    const actuelles = toutes.filter((c) => c.tour === tour);
    if (session?.statut !== 'ouverte' || session.tour !== tour) return discord.chuchoter(i, FERME);
    if (!actuelles.every(refusee)) return discord.chuchoter(i, texteSimple('Une date peut encore marcher : attendons les réponses.'));
    const nouvelles = await chercherDates(toutes);
    if (!nouvelles.length) return discord.chuchoter(i, texteSimple(`Plus aucune autre date libre dans les ${config.semaines} prochaines semaines.`));
    if (!await base.tourSuivant(session, nouvelles)) return discord.chuchoter(i, FERME);
    try { await publierVote({ ...session, tour: tour + 1 }); } catch (e) {
      await base.tourPrecedent(session);
      throw e;
    }
    return rafraichir(session);
  }

  async function arreter(i, id) {
    const session = await base.session(id);
    if (!session || !await base.arreter(id, maintenant().getTime())) return discord.completer(i, FERME);
    await rafraichir(session);
    return discord.completer(i, texteSimple('Vote arrêté. Tu peux relancer `/session`.'));
  }

  /** Renvoie [réponse immédiate, travail à finir ensuite]. */
  async function traiter(i) {
    const { user, nick } = i.member;
    const moi = { id: user.id, nom: nick ?? user.global_name ?? user.username };
    await base.noterPersonne(moi);

    if (i.type === 2) {
      if (i.data.name === 'session') return [PATIENTER, () => lancerSession(i)];
      if (i.data.name === 'indispo') return [await commandeIndispo(i, moi)];
      if (i.data.name === 'bouton-indispo') return [afficher(messageBouton())];
      if (i.data.name === 'list-indispo') return [chuchoter(listeIndispos(await base.indispos(aujourdhui()), moi.id, aujourdhui()))];
    }
    if (i.type === 3) {
      const [action, id, detail, moment] = i.data.custom_id.split(':');
      if (action === 'rep') {
        const session = await base.session(id);
        const actuel = session?.statut === 'ouverte' && (!session.message || session.message === i.message.id);
        return [chuchoter(actuel ? await suite(session, moi) : FERME)];
      }
      if (action === 'vote' && ['oui', 'peut', 'non'].includes(detail)) {
        if (!await base.repondre(Number(id), moi.id, detail)) return [remplacer(FERME)];
        const session = await base.session((await base.creneau(Number(id))).session);
        return [remplacer(await suite(session, moi)), () => rafraichir(session)];
      }
      if (action === 'date') {
        const session = await base.session(id);
        const creneaux = session?.statut === 'ouverte' ? await duTour(session) : [];
        const rang = creneaux.findIndex((c) => String(c.id) === i.data.values[0]);
        return [remplacer(rang < 0 ? FERME : question(creneaux[rang], rang + 1, creneaux.length))];
      }
      if (action === 'indispo') return [chuchoter(semaineAChoisir())];
      if (action === 'ajouter') return [remplacer(semaineAChoisir())];
      if (action === 'semaine') {
        const [semaine] = i.data.values;
        if (semaine === 'mois') return [remplacer(choixRang())];
        const jours = joursDe(semaine, aujourdhui());
        return [remplacer(jours.length ? choixJours(semaine, jours) : semaineAChoisir(DEPASSE))];
      }
      if (action === 'jours') {
        const jours = joursChoisis(id, i.data.values);
        return [remplacer(jours.length ? choixMoment(id, jours) : semaineAChoisir(DEPASSE))];
      }
      if (action === 'quand') return [remplacer(await noterIndispos(moi, id, [...detail], moment))];
      if (action === 'annuler') {
        for (const numero of id.split('-')) await base.retirerIndispo(Number(numero), moi.id);
        return [remplacer(semaineAChoisir('C’est annulé.\n'))];
      }
      if (action === 'liste') return [remplacer(listeIndispos(await base.indispos(aujourdhui()), moi.id, aujourdhui()))];
      if (action === 'retirer') {
        await base.retirerIndispo(Number(i.data.values[0]), moi.id);
        return [remplacer(listeIndispos(await base.indispos(aujourdhui()), moi.id, aujourdhui()))];
      }
      if (action === 'ok') return [RIEN, () => valider(i, moi, Number(id))];
      if (action === 'autres') return [RIEN, () => autresDates(i, id, Number(detail))];
      if (action === 'stop') return [RIEN, () => arreter(i, id)];
    }
    return [chuchoter(texteSimple('Je ne connais pas cette commande.'))];
  }

  const OUPS = texteSimple('Oups, ça n’a pas marché. Réessaie dans une minute.');
  return async function recevoir(request, ctx) {
    if (request.method !== 'POST') return new Response('Le bot est là.', { status: request.method === 'GET' ? 200 : 405 });
    const corps = await request.text();
    const valide = await signatureValide({
      clePublique, corps,
      signature: request.headers.get('X-Signature-Ed25519'),
      horodatage: request.headers.get('X-Signature-Timestamp'),
    });
    if (!valide) return new Response('Signature refusée', { status: 401 });

    const i = JSON.parse(corps);
    // Discord vérifie l'adresse du bot quand on l'enregistre : on en profite pour déclarer les commandes.
    // Si ça échoue, le site de Discord refuse l'adresse, et l'erreur est dans le journal.
    if (i.type === 1) {
      try { await discord.declarer(i.application_id, serveur, COMMANDES); } catch (e) {
        journal(e);
        return new Response('Commandes non déclarées', { status: 500 });
      }
      return Response.json({ type: 1 });
    }
    // Un seul serveur : personne d'autre ne peut toucher à l'agenda du groupe.
    if (i.guild_id !== serveur || !i.member) return Response.json(chuchoter(texteSimple('Ce bot ne marche que sur le serveur du groupe.')));
    try {
      const [reponse, apres] = await traiter(i);
      if (apres) {
        ctx.waitUntil(apres().catch(async (e) => {
          journal(e);
          if (reponse === PATIENTER) await discord.completer(i, OUPS);
          else if (reponse === RIEN) await discord.chuchoter(i, OUPS);
        }).catch(journal));
      }
      return Response.json(reponse);
    } catch (e) {
      journal(e);
      return Response.json(chuchoter(OUPS));
    }
  };
}
