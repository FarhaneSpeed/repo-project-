const db = require('../config/db');

// 1. Récupérer tous les arrondissements
exports.getAllArrondissements = async (req, res) => {
    try {
        const isAgent = String(req.user?.role || '').toUpperCase() === 'AGENT_MUNICIPAL';
        const [rows] = await db.query(
            `SELECT * FROM arrondissements
             WHERE tenant_id = ?${isAgent ? ' AND id = ?' : ''}
             ORDER BY id ASC`,
            isAgent ? [req.user.tenant_id, req.user.arrondissement_id] : [req.user.tenant_id]
        );
        res.status(200).json({
            success: true,
            data: rows
        });
    } catch (error) {
        console.error('Erreur lors de la récupération des arrondissements :', error.message);
        res.status(500).json({ success: false, message: 'Erreur serveur' });
    }
};

exports.getArrondissementById = async (req, res) => {
    try {
        const isAgent = String(req.user?.role || '').toUpperCase() === 'AGENT_MUNICIPAL';
        const districtFilter = isAgent ? ' AND id = ?' : '';
        const [rows] = await db.query(
            `SELECT * FROM arrondissements WHERE id = ? AND tenant_id = ?${districtFilter}`,
            isAgent
                ? [req.params.id, req.user.tenant_id, req.user.arrondissement_id]
                : [req.params.id, req.user.tenant_id]
        );
        if (!rows.length) {
            return res.status(404).json({ success: false, message: 'Arrondissement non trouvé.' });
        }
        return res.status(200).json({ success: true, data: rows[0] });
    } catch (error) {
        console.error('Erreur lors de la récupération de l’arrondissement :', error.message);
        return res.status(500).json({ success: false, message: 'Erreur serveur.' });
    }
};

// 2. Créer un nouvel arrondissement (Réservé SUPER_ADMIN)
exports.createArrondissement = async (req, res) => {
    try {
        const { nom, code_postal, description } = req.body;

        if (!nom || !code_postal) {
            return res.status(400).json({ success: false, message: 'Le nom et le code postal sont obligatoires.' });
        }

        const [result] = await db.query(
            'INSERT INTO arrondissements (tenant_id, nom, code_postal, description) VALUES (?, ?, ?, ?)',
            [req.user.tenant_id, nom, code_postal, description || null]
        );

        res.status(201).json({
            success: true,
            message: 'Arrondissement créé avec succès !',
            data: { id: result.insertId, nom, code_postal, description }
        });
    } catch (error) {
        console.error('Erreur lors de la création de l\'arrondissement :', error.message);
        res.status(500).json({ success: false, message: 'Erreur serveur' });
    }
};

// 3. Modifier un arrondissement (Réservé SUPER_ADMIN)
exports.updateArrondissement = async (req, res) => {
    try {
        const { id } = req.params;
        const { nom, code_postal, description } = req.body;

        const [result] = await db.query(
            'UPDATE arrondissements SET nom = ?, code_postal = ?, description = ? WHERE id = ? AND tenant_id = ?',
            [nom, code_postal, description, id, req.user.tenant_id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ success: false, message: 'Arrondissement non trouvé.' });
        }

        res.status(200).json({
            success: true,
            message: 'Arrondissement mis à jour avec succès !'
        });
    } catch (error) {
        console.error('Erreur lors de la mise à jour :', error.message);
        res.status(500).json({ success: false, message: 'Erreur serveur' });
    }
};

// 4. Supprimer un arrondissement (Réservé SUPER_ADMIN)
exports.deleteArrondissement = async (req, res) => {
    try {
        const { id } = req.params;

        // La contrainte FOREIGN KEY (RESTRICT) empêchera la suppression s'il y a des locaux ou entités rattachés
        const [result] = await db.query('DELETE FROM arrondissements WHERE id = ? AND tenant_id = ?', [id, req.user.tenant_id]);

        if (result.affectedRows === 0) {
            return res.status(404).json({ success: false, message: 'Arrondissement non trouvé.' });
        }

        res.status(200).json({
            success: true,
            message: 'Arrondissement supprimé avec succès !'
        });
    } catch (error) {
        console.error('Erreur lors de la suppression :', error.message);
        // Gestion propre si des entités ou locaux dépendent de cet arrondissement
        if (error.code === 'ER_ROW_IS_REFERENCED_2') {
            return res.status(400).json({ 
                success: false, 
                message: 'Impossible de supprimer cet arrondissement car des locaux ou des entités y sont rattachés.' 
            });
        }
        res.status(500).json({ success: false, message: 'Erreur serveur' });
    }
};