const db = require('../config/db');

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
    const params = [];

    if (arrondissementId) {
      query += ' WHERE l.arrondissement_id = ?';
      params.push(arrondissementId);
    }

    query += ' ORDER BY l.id ASC';
    const [rows] = await db.query(query, params);

    res.status(200).json({
      success: true,
      data: rows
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
    const [rows] = await db.query(
      `
      SELECT l.*, a.nom as arrondissement_nom, a.code_postal
      FROM locaux_municipaux l
      JOIN arrondissements a ON l.arrondissement_id = a.id
      WHERE l.id = ?
    `,
      [id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Local municipal non trouvé.' });
    }
    if (String(req.user?.role || '').toUpperCase() === 'AGENT_MUNICIPAL' &&
        Number(rows[0].arrondissement_id) !== Number(req.user.arrondissement_id)) {
      return res.status(403).json({ success: false, message: 'Accès refusé. Ressource hors de votre arrondissement.' });
    }

    res.status(200).json({
      success: true,
      data: rows[0]
    });
  } catch (error) {
    console.error('Erreur lors de la récupération du local :', error.message);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
};

// 3. Créer un nouveau local municipal
exports.createLocal = async (req, res) => {
  try {
    const { nom, type_local, adresse, capacite, arrondissement_id, statut, loyer, longueur, largeur, superficie, lat, lng } = req.body;

    if (!nom || !type_local || !arrondissement_id) {
      return res.status(400).json({
        success: false,
        message: "Le nom, le type de local et l'arrondissement_id sont obligatoires."
      });
    }

    const dims = computeDimensions(longueur, largeur);
    const superficieValue = getSuperficie(dims, superficie);

    const [result] = await db.query(
      'INSERT INTO locaux_municipaux (nom, type_local, adresse, capacite, arrondissement_id, statut, loyer, longueur, largeur, superficie, lat, lng) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        nom,
        type_local,
        adresse || null,
        capacite || 0,
        arrondissement_id,
        statut || 'DISPONIBLE',
        loyer || null,
        dims.longueur,
        dims.largeur,
        superficieValue,
        lat || null,
        lng || null
      ]
    );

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
    console.error('Erreur lors de la création du local :', error.message);
    if (error.code === 'ER_NO_REFERENCED_ROW_2') {
      return res.status(400).json({ success: false, message: "L'arrondissement spécifié n'existe pas." });
    }
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
};

// 4. Mettre à jour un local municipal
exports.updateLocal = async (req, res) => {
  try {
    const { id } = req.params;
    const { nom, type_local, adresse, capacite, arrondissement_id, statut, loyer, longueur, largeur, superficie, lat, lng } = req.body;

    const dims = computeDimensions(longueur, largeur);
    const superficieValue = getSuperficie(dims, superficie);

    const [result] = await db.query(
      'UPDATE locaux_municipaux SET nom = ?, type_local = ?, adresse = ?, capacite = ?, arrondissement_id = ?, statut = ?, loyer = ?, longueur = ?, largeur = ?, superficie = ?, lat = ?, lng = ? WHERE id = ?',
      [
        nom,
        type_local,
        adresse || null,
        capacite || 0,
        arrondissement_id,
        statut || 'DISPONIBLE',
        loyer || null,
        dims.longueur,
        dims.largeur,
        superficieValue,
        lat || null,
        lng || null,
        id
      ]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: 'Local municipal non trouvé.' });
    }

    res.status(200).json({
      success: true,
      message: 'Local municipal mis à jour avec succès !'
    });
  } catch (error) {
    console.error('Erreur lors de la mise à jour du local :', error.message);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
};

// 5. Supprimer un local municipal
exports.deleteLocal = async (req, res) => {
  try {
    const { id } = req.params;

    const [result] = await db.query('DELETE FROM locaux_municipaux WHERE id = ?', [id]);

    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: 'Local municipal non trouvé.' });
    }

    res.status(200).json({
      success: true,
      message: 'Local municipal supprimé avec succès !'
    });
  } catch (error) {
    console.error('Erreur lors de la suppression du local :', error.message);
    res.status(500).json({ success: false, message: 'Erreur serveur' });
  }
};