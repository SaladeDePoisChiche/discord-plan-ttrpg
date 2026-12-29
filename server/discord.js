// Tout ce qui parle à Discord : vérifier ses messages, et lui en envoyer.
const API = 'https://discord.com/api/v10';
const hexa = (texte) => Uint8Array.from(texte.match(/../g) ?? [], (x) => parseInt(x, 16));

/** Vrai si la demande vient bien de Discord, et date de moins de 5 minutes. */
export async function signatureValide({ clePublique, signature, horodatage, corps, maintenant = Date.now() }) {
  if (!/^[0-9a-f]{128}$/i.test(signature ?? '') || !/^\d+$/.test(horodatage ?? '')) return false;
  if (Math.abs(maintenant / 1000 - Number(horodatage)) > 300) return false;
  const cle = await crypto.subtle.importKey('raw', hexa(clePublique), { name: 'Ed25519' }, false, ['verify']);
  return crypto.subtle.verify('Ed25519', cle, hexa(signature), new TextEncoder().encode(horodatage + corps));
}

const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

export function clientDiscord({ jeton, requete = (...a) => fetch(...a), attendre = pause }) {
  // creer : fonction qui fabrique le message, refaite à chaque essai pour envoyer l'état le plus récent.
  async function appeler(method, chemin, creer) {
    for (let essai = 1; ; essai++) {
      const r = await requete(`${API}${chemin}`, {
        method,
        headers: { Authorization: `Bot ${jeton}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(await creer()),
        signal: AbortSignal.timeout(8000),
      });
      if (r.ok) return r.status === 204 ? null : r.json();
      const erreur = await r.json().catch(() => ({}));
      if (r.status === 429 && essai < 4) {
        await attendre(Math.min(5, erreur.retry_after ?? 1) * 1000);
        continue;
      }
      throw Object.assign(new Error(`Discord ${r.status} : ${erreur.message ?? 'sans détail'}`), { statut: r.status });
    }
  }
  return {
    /** Remplace la liste des commandes du serveur. La refaire ne change rien. */
    declarer: (application, serveur, commandes) => appeler('PUT', `/applications/${application}/guilds/${serveur}/commands`, () => commandes),
    publier: (salon, message) => appeler('POST', `/channels/${salon}/messages`, () => message),
    modifier: (salon, id, creer) => appeler('PATCH', `/channels/${salon}/messages/${id}`, creer),
    /** Remplit la réponse « réfléchit… » d'une commande. */
    completer: (i, message) => appeler('PATCH', `/webhooks/${i.application_id}/${i.token}/messages/@original`, () => message),
    /** Un message de plus, visible seulement par la personne qui a cliqué. */
    chuchoter: (i, message) => appeler('POST', `/webhooks/${i.application_id}/${i.token}`, () => ({ ...message, flags: 64 })),
  };
}
