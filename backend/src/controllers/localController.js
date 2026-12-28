const db = require('../config/db');
const { transitionLocalStatus } = require('../services/transitions');
const {
  getCompatibleActivityCategories,
  parseConfiguredActivityCategories,
  validateConfiguredActivityCategories
} = require('../services/localSuitability');

function withActivityAvailability(local) {
  const configuredCategories = parseConfiguredActivityCategories(local.activites_autorisees_json);
  const { activites_autorisees_json, ...details } = local;
  return {
    ...details,
    activites_autorisees: getCompatibleActivityCategories(local.type_local, configuredCategories),
    activites_autorisees_configurees: configuredCategories !== null
  };
}

const computeDimensions = (longueur, largeur) => {
  const l = longueur !== undefined && longueur !== null && longueur !== '' ? parseFloat(longueur) : null;
  const w = largeur !== undefined && largeur !== null && largeur !== '' ? parseFloat(largeur) : null;
  const validL = l !== null && !Number.isNaN(l) && l >= 0 ? l : null;
  const validW = w !== null && !Number.isNaN(w) && w >= 0 ? w : null;
  const superficie =
    validL !== null && validW !== null ? Number((validL * validW).toFixed(2)) : null;

  return { longueur: validL, largeur: validW, superficie };
};

const getSuperficie = (dims, superficie) => {
  if (dims.superficie !== null) return dims.superficie;

  const value = superficie !== undefined && superficie !== null && superficie !== ''
    ? parseFloat(superficie)
    : null;

  return value !== null && !Number.isNaN(value) && value >= 0 ? value : null;
};

// 1. Récupérer tous les locaux (avec filtrage optionnel par arrondissement)
exports.getAllLocaux = async (req, res) => {
  try {
    const requestedArrondissement = req.query.arrondissement_id || req.query.arrondissementId;
    const isAgent = String(req.user?.role || '').toUpperCase() === 'AGENT_MUNICIPAL';
    const arrondissementId = isAgent ? req.user.arrondissement_id : requestedArrondissement;
    if (isAgent && requestedArrondissement &&
        Number(requestedArrondissement) !== Number(req.user.arrondissement_id)) {
      return res.status(403).json({ success: false, message: 'Accès refusé. Ressource hors de votre arrondissement.' });
    }

    let query = `
      SELECT l.*, a.nom as arrondissement_nom, a.code_postal
      FROM locaux_municipaux l
      JOIN arrondissements a ON l.arrondissement_id = a.id
    `;
    query += ' WHERE l.tenant_id = ?';
    const params = [req.user.tenant_id];

    if (arrondissementId) {
      query += ' AND l.arrondissement_id = ?';
      params.push(arrondissementId);
    }

    query += ' ORDER BY l.id ASC';
    const [rows] = await db.query(query, params);

    res.status(200).json({
      success: true,
      data: rows.map(withActivityAvailability)
    });
  } catch (error) {
    console.error('Erreur lors de la récupération des locaux :', error.message);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
};

// 2. Récupérer un local par son ID
exports.getLocalById = async (req, res) => {
  try {
    const { id } = req.params;
    const isAgent = String(req.user?.role || '').toUpperCase() === 'AGENT_MUNICIPAL';
    const districtFilter = isAgent ? ' AND l.arrondissement_id = ?' : '';
    const [rows] = await db.query(
      `
      SELECT l.*, a.nom as arrondissement_nom, a.code_postal
      FROM locaux_municipaux l
      JOIN arrondissements a ON l.arrondissement_id = a.id
      WHERE l.id = ? AND l.tenant_id = ?${districtFilter}
    `,
      isAgent ? [id, req.user.tenant_id, req.user.arrondissement_id] : [id, req.user.tenant_id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Local municipal non trouvé.' });
    }
    res.status(200).json({
      success: true,
      data: withActivityAvailability(rows[0])
    });
  } catch (error) {
    console.error('Erreur lors de la récupération du local :', error.message);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
};

// 3. Créer un nouveau local municipal
exports.createLocal = async (req, res) => {
  let connection;
  try {
    const {
      nom, type_local, adresse, capacite, arrondissement_id, statut, loyer,
      longueur, largeur, superficie, lat, lng, activites_autorisees
    } = req.body;

    if (!nom || !type_local || !arrondissement_id) {
      return res.status(400).json({
        success: false,
        message: "Le nom, le type de local et l'arrondissement_id sont obligatoires."
      });
    }
    if (statut && statut !== 'DISPONIBLE') {
      return res.status(400).json({
        success: false,
        message: 'Un local nouvellement créé doit commencer avec le statut DISPONIBLE.'
      });
    }
    const activityError = validateConfiguredActivityCategories(activites_autorisees, type_local);
    if (activityError || activites_autorisees.length === 0) {
      return res.status(400).json({
        success: false,
        message: activityError || 'Autorisez au moins une catégorie d’activité pour ce local.'
      });
    }

    const dims = computeDimensions(longueur, largeur);
    const superficieValue = getSuperficie(dims, superficie);
    const rentValue = loyer === undefined || loyer === null || loyer === ''
      ? null
      : Number(loyer);
    if (rentValue !== null && (!Number.isFinite(rentValue) || rentValue < 0)) {
      return res.status(400).json({ success: false, message: 'Le loyer du local doit être un nombre positif ou nul.' });
    }

    connection = await db.getConnection();
    await connection.beginTransaction();
    const [result] = await connection.query(
      `INSERT INTO locaux_municipaux
       (tenant_id, nom, type_local, adresse, capacite, arrondissement_id, statut, loyer,
        longueur, largeur, superficie, lat, lng, activites_autorisees_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        req.user.tenant_id,
        nom,
        type_local,
        adresse || null,
        capacite || 0,
        arrondissement_id,
        'DISPONIBLE',
        rentValue,
        dims.longueur,
        dims.largeur,
        superficieValue,
        lat || null,
        lng || null,
        JSON.stringify(activites_autorisees)
      ]
    );
    await connection.commit();

    res.status(201).json({
      success: true,
      message: 'Local municipal créé avec succès !',
      data: {
        id: result.insertId,
        nom,
        type_local,
        arrondissement_id,
        ...dims,
        superficie: superficieValue,
        lat,
        lng
      }
    });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error('Erreur lors de la création du local :', error.message);
    if (error.code === 'ER_NO_REFERENCED_ROW_2') {
      return res.status(400).json({ success: false, message: "L'arrondissement spécifié n'existe pas." });
    }
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  } finally {
    if (connection) connection.release();
  }
};

// 4. Mettre à jour un local municipal
exports.updateLocal = async (req, res) => {
  let connection;
  try {
    const { id } = req.params;
    const {
      nom, type_local, adresse, capacite, arrondissement_id, statut, loyer,
      longueur, largeur, superficie, lat, lng, activites_autorisees
    } = req.body;

    const dims = computeDimensions(longueur, largeur);
    const superficieValue = getSuperficie(dims, superficie);

    connection = await db.getConnection();
    await connection.beginTransaction();
    const [locals] = await connection.query(
      'SELECT statut, loyer, activites_autorisees_json FROM locaux_municipaux WHERE id = ? AND tenant_id = ? FOR UPDATE',
      [id, req.user.tenant_id]
    );
    if (!locals.length) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: 'Local municipal non trouvé.' });
    }
    let allowedActivitiesJson = locals[0].activites_autorisees_json;
    if (Object.prototype.hasOwnProperty.call(req.body, 'activites_autorisees')) {
      const activityError = validateConfiguredActivityCategories(activites_autorisees, type_local);
      if (activityError) {
        await connection.rollback();
        return res.status(400).json({ success: false, message: activityError });
      }
      allowedActivitiesJson = JSON.stringify(activites_autorisees);
    }
    const nextStatus = statut || locals[0].statut;
    const nextRent = loyer === '' || loyer === undefined ? null : Number(loyer);
    if (nextRent !== null && (!Number.isFinite(nextRent) || nextRent < 0)) {
      await connection.rollback();
      return res.status(400).json({ success: false, message: 'Le loyer du local doit être un nombre positif ou nul.' });
    }
    if (nextRent !== Number(locals[0].loyer)) {
      const [leases] = await connection.query(
        'SELECT id FROM baux WHERE local_id = ? LIMIT 1',
        [id]
      );
      if (leases.length) {
        await connection.rollback();
        return res.status(409).json({
          success: false,
          message: 'Le loyer ne peut pas être modifié après la création d’un bail afin de préserver son historique.'
        });
      }
    }

    await connection.query(
      `UPDATE locaux_municipaux
       SET nom = ?, type_local = ?, adresse = ?, capacite = ?, arrondissement_id = ?,
           loyer = ?, longueur = ?, largeur = ?, superficie = ?, lat = ?, lng = ?,
           activites_autorisees_json = ?
       WHERE id = ?`,
      [
        nom,
        type_local,
        adresse || null,
        capacite || 0,
        arrondissement_id,
        nextRent,
        dims.longueur,
        dims.largeur,
        superficieValue,
        lat || null,
        lng || null,
        allowedActivitiesJson,
        id
      ]
    );
    if (statut && statut !== locals[0].statut) {
      await transitionLocalStatus(connection, id, statut);
    }
    await connection.commit();

    res.status(200).json({
      success: true,
      message: 'Local municipal mis à jour avec succès !'
    });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error('Erreur lors de la mise à jour du local :', error.message);
    if (error.code === 'ER_NO_REFERENCED_ROW_2') {
      return res.status(400).json({ success: false, message: "L'arrondissement spécifié n'existe pas." });
    }
    if (/Transition interdite|Le local/.test(error.message)) {
      return res.status(409).json({ success: false, message: error.message });
    }
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  } finally {
    if (connection) connection.release();
  }
};

// 5. Supprimer un local municipal
exports.deleteLocal = async (req, res) => {
  try {
    const { id } = req.params;

    const [result] = await db.query('DELETE FROM locaux_municipaux WHERE id = ? AND tenant_id = ?', [id, req.user.tenant_id]);

    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: 'Local municipal non trouvé.' });
    }

    res.status(200).json({
      success: true,
      message: 'Local municipal supprimé avec succès !'
    });
  } catch (error) {
    console.error('Erreur lors de la suppression du local :', error.message);
    if (error.code === 'ER_ROW_IS_REFERENCED_2') {
      return res.status(409).json({
        success: false,
        message: 'Impossible de supprimer ce local : des demandes, baux ou dossiers y sont rattachés.'
      });
    }
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
};