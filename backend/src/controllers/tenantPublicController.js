const db = require('../config/db');

function isPositiveInteger(value) {
    return Number.isInteger(Number(value)) && Number(value) > 0;
}

function isValidSlug(value) {
    return typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}

function localSelect() {
    return `SELECT l.id, l.nom, l.type_local, l.adresse, l.capacite,
                   l.loyer, l.superficie, l.lat, l.lng,
                   a.id AS arrondissement_id, a.nom AS arrondissement_nom,
                   c.slug AS commune_slug, c.nom AS commune_nom
            FROM communes c
            JOIN locaux_municipaux l
              ON l.tenant_id = c.id AND l.statut = 'DISPONIBLE'
            JOIN arrondissements a
              ON a.tenant_id = c.id AND a.id = l.arrondissement_id
            WHERE c.slug = ? AND c.statut = 'ACTIVE'`;
}

exports.getPublicLocaux = async (req, res) => {
    const slug = req.params.slug;
    if (!isValidSlug(slug)) {
        return res.status(400).json({ success: false, message: 'Code de commune invalide.' });
    }

    try {
        const [rows] = await db.query(`${localSelect()} ORDER BY l.id ASC`, [slug]);
        if (rows.length === 0) {
            const [communes] = await db.query(
                'SELECT id FROM communes WHERE slug = ? AND statut = ? LIMIT 1',
                [slug, 'ACTIVE']
            );
            if (communes.length === 0) {
                return res.status(404).json({ success: false, message: 'Commune introuvable.' });
            }
        }
        return res.status(200).json({ success: true, data: rows });
    } catch (error) {
        console.error('Erreur de chargement du catalogue public tenanté :', error.message);
        return res.status(500).json({
            success: false,
            message: 'Impossible de charger le catalogue de cette commune.'
        });
    }
};

exports.getPublicLocal = async (req, res) => {
    const slug = req.params.slug;
    const localId = Number(req.params.id);
    if (!isValidSlug(slug) || !isPositiveInteger(localId)) {
        return res.status(400).json({ success: false, message: 'Commune ou identifiant de local invalide.' });
    }

    try {
        const [rows] = await db.query(
            `${localSelect()} AND l.id = ? LIMIT 1`,
            [slug, localId]
        );
        if (rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Local disponible non trouvé dans cette commune.'
            });
        }
        return res.status(200).json({ success: true, data: rows[0] });
    } catch (error) {
        console.error('Erreur de chargement du local public tenanté :', error.message);
        return res.status(500).json({
            success: false,
            message: 'Impossible de charger ce local.'
        });
    }
};
