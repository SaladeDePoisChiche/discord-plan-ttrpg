// Les votes et les indispos, dans D1, la base de Cloudflare.
export function ouvrirBase(db) {
  const requete = (sql, ...v) => db.prepare(sql).bind(...v);
  const un = (sql, ...v) => requete(sql, ...v).first();
  const tous = async (sql, ...v) => (await requete(sql, ...v).all()).results;
  const change = async (sql, ...v) => (await requete(sql, ...v).run()).meta.changes > 0;
  const PERIMEE = 60_000; // une validation interrompue se débloque au bout d'une minute

  const insererCreneaux = (session, tour, creneaux) => creneaux.map((c) => requete(
    'INSERT INTO creneaux (session, tour, date, moment, debut, fin, genes) VALUES (?, ?, ?, ?, ?, ?, ?)',
    session, tour, c.date, c.moment, c.debut, c.fin, c.genes,
  ));

  return {
    noterPersonne: ({ id, nom }) => change(
      'INSERT INTO personnes (id, nom) VALUES (?1, ?2) ON CONFLICT (id) DO UPDATE SET nom = ?2 WHERE nom <> ?2', id, nom),

    /** Renvoie les numéros des indispos ajoutées. Celles déjà notées à l'identique sont ignorées. */
    async ajouterIndispos(personne, liste) {
      const resultats = await db.batch(liste.map(({ jour, rang = null, moment, du, au }) => requete(
        `INSERT INTO indispos (personne, jour, moment, du, au, rang)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE NOT EXISTS (
           SELECT 1 FROM indispos
           WHERE personne = ?1 AND jour IS ?2 AND moment = ?3 AND au IS ?5 AND rang IS ?6 AND (jour IS NOT NULL OR du = ?4))
         RETURNING id`, personne, jour, moment, du, au, rang)));
      return resultats.flatMap((r) => r.results.map((x) => x.id));
    },
    /** Les indispos qui comptent encore. */
    indispos: (aujourdhui) => tous(
      `SELECT i.*, p.nom FROM indispos i JOIN personnes p ON p.id = i.personne
       WHERE i.au IS NULL OR i.au >= ? ORDER BY p.nom, i.personne, i.jour IS NULL, i.rang, (i.jour + 6) % 7, i.du, i.id`, aujourdhui),
    retirerIndispo: (id, personne) => change('DELETE FROM indispos WHERE id = ? AND personne = ?', id, personne),

    session: (id) => un('SELECT * FROM votes_session WHERE id = ?', id),
    enCours: () => un("SELECT * FROM votes_session WHERE statut IN ('ouverte', 'validation')"),
    /** Renvoie false si un vote est déjà en cours. */
    async creerSession({ id, salon, creneaux }) {
      try {
        await db.batch([requete('INSERT INTO votes_session (id, salon) VALUES (?, ?)', id, salon), ...insererCreneaux(id, 1, creneaux)]);
        return true;
      } catch (e) {
        if (/UNIQUE/.test(e.message)) return false;
        throw e;
      }
    },
    noterMessage: (id, message) => change('UPDATE votes_session SET message = ? WHERE id = ?', message, id),
    /** Passe au tour suivant. Renvoie false si quelqu'un l'a déjà fait. */
    async tourSuivant({ id, tour }, creneaux) {
      if (!await change("UPDATE votes_session SET tour = tour + 1 WHERE id = ? AND tour = ? AND statut = 'ouverte'", id, tour)) return false;
      await db.batch(insererCreneaux(id, tour + 1, creneaux));
      return true;
    },
    async tourPrecedent({ id, tour }) {
      await db.batch([
        requete('DELETE FROM creneaux WHERE session = ? AND tour = ?', id, tour + 1),
        requete('UPDATE votes_session SET tour = ? WHERE id = ? AND tour = ?', tour, id, tour + 1),
      ]);
    },
    arreter: (id, maintenant) => change(
      `UPDATE votes_session SET statut = 'arretee'
       WHERE id = ? AND (statut = 'ouverte' OR (statut = 'validation' AND validation_le < ?))`, id, maintenant - PERIMEE),
    /** Réserve la validation : une seule personne à la fois, et seulement si la date convient toujours. */
    commencerValidation: ({ id, tour }, creneau, joueurs, maintenant) => change(
      `UPDATE votes_session SET statut = 'validation', validation_le = ?1, creneau = ?5
       WHERE id = ?2 AND tour = ?3 AND (statut = 'ouverte' OR (statut = 'validation' AND validation_le < ?4))
         AND (SELECT COUNT(*) FROM reponses WHERE creneau = ?5 AND reponse <> 'non') >= ?6
         AND NOT EXISTS (SELECT 1 FROM reponses WHERE creneau = ?5 AND reponse = 'non')`,
      maintenant, id, tour, maintenant - PERIMEE, creneau, joueurs),
    finirValidation: (id, statut) => change("UPDATE votes_session SET statut = ? WHERE id = ? AND statut = 'validation'", statut, id),

    creneau: (id) => un('SELECT * FROM creneaux WHERE id = ?', id),
    /** Tous les créneaux d'une session, avec leurs réponses : [{ ..., reponses: [{ personne, nom, reponse }] }]. */
    async creneaux(session) {
      const [creneaux, reponses] = await Promise.all([
        tous('SELECT * FROM creneaux WHERE session = ? ORDER BY date, debut', session),
        tous(`SELECT r.*, p.nom FROM reponses r JOIN creneaux c ON c.id = r.creneau JOIN personnes p ON p.id = r.personne
              WHERE c.session = ? ORDER BY p.nom, p.id`, session),
      ]);
      const par = Map.groupBy(reponses, (r) => r.creneau);
      return creneaux.map((c) => ({ ...c, reponses: par.get(c.id) ?? [] }));
    },
    /** Renvoie false si le vote sur cette date est fermé. */
    repondre: (creneau, personne, reponse) => change(
      `INSERT INTO reponses (creneau, personne, reponse)
       SELECT ?1, ?2, ?3 WHERE EXISTS (
         SELECT 1 FROM creneaux c JOIN votes_session s ON s.id = c.session
         WHERE c.id = ?1 AND c.tour = s.tour AND s.statut = 'ouverte')
       ON CONFLICT (creneau, personne) DO UPDATE SET reponse = ?3`, creneau, personne, reponse),
  };
}
