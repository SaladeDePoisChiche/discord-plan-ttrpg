// Google Agenda, avec un compte robot qui n'a accès qu'à l'agenda du groupe.
import { ajouterJours, versInstant } from './dates.js';

const API = 'https://www.googleapis.com/calendar/v3/calendars/';
const JETON = 'https://oauth2.googleapis.com/token';
const DROITS = 'https://www.googleapis.com/auth/calendar.events';

const base64url = (octets) =>
  btoa(String.fromCharCode(...octets)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const encoder = (texte) => new TextEncoder().encode(texte);

async function signer({ client_email, private_key }, secondes) {
  const der = Uint8Array.from(atob(private_key.replace(/-----[^-]+-----|\s/g, '')), (x) => x.charCodeAt(0));
  const cle = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const partie = (objet) => base64url(encoder(JSON.stringify(objet)));
  const texte = `${partie({ alg: 'RS256', typ: 'JWT' })}.${partie({
    iss: client_email, scope: DROITS, aud: JETON, iat: secondes, exp: secondes + 3600,
  })}`;
  return `${texte}.${base64url(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', cle, encoder(texte))))}`;
}

/** robot : { client_email, private_key } ; agenda : identifiant de l'agenda du groupe. */
export function googleAgenda({ fuseau, robot, agenda, requete = (...a) => fetch(...a) }) {
  let jeton; // gardé le temps d'une demande

  async function appeler(url, options) {
    const r = await requete(url, { ...options, signal: AbortSignal.timeout(8000) });
    if (r.ok) return r.json();
    const { error, error_description: detail } = await r.json().catch(() => ({}));
    throw Object.assign(new Error(`Google ${r.status} : ${detail ?? error?.message ?? error ?? 'sans détail'}`), { statut: r.status });
  }
  const obtenirJeton = async () => {
    const assertion = await signer(robot, Math.floor(Date.now() / 1000));
    const corps = new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion });
    return (await appeler(JETON, { method: 'POST', body: corps })).access_token;
  };
  async function google(suite, corps) {
    jeton ??= obtenirJeton();
    return appeler(`${API}${encodeURIComponent(agenda)}/events${suite}`, {
      method: corps ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${await jeton}`, ...(corps && { 'Content-Type': 'application/json' }) },
      body: corps && JSON.stringify(corps),
    });
  }

  return {
    /** Ce qui est déjà pris entre deux instants : [{ debut, fin }]. */
    async occupes(debut, fin) {
      const params = new URLSearchParams({
        singleEvents: 'true', // déplie les événements répétés
        maxResults: '2500',
        timeMin: debut.toISOString(),
        timeMax: fin.toISOString(),
        fields: 'nextPageToken,items(start,end,transparency)', // ni titres, ni notes, ni invités
      });
      const pris = [];
      let page;
      do {
        if (page) params.set('pageToken', page);
        const { items = [], nextPageToken } = await google(`?${params}`);
        for (const { start, end, transparency } of items) {
          if (transparency === 'transparent') continue; // marqué « disponible »
          const lire = (x) => (x.dateTime ? new Date(x.dateTime) : versInstant(x.date, '00:00', fuseau));
          pris.push({ debut: lire(start), fin: lire(end) });
        }
        page = nextPageToken;
      } while (page);
      return pris;
    },
    /** Le même id deux fois n'ajoute qu'un seul événement. */
    async ajouter({ id, titre, date, debut, fin }) {
      const jusqua = fin <= debut ? ajouterJours(date, 1) : date;
      try {
        await google('', {
          id, summary: titre,
          start: { dateTime: `${date}T${debut}:00`, timeZone: fuseau },
          end: { dateTime: `${jusqua}T${fin}:00`, timeZone: fuseau },
        });
      } catch (e) {
        if (e.statut !== 409) throw e; // 409 : déjà ajouté
      }
    },
  };
}
