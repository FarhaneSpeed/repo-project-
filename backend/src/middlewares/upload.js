const multer = require('multer');
const path = require('path');
const fs = require('fs');

// Store uploads in the directory exposed by Express at /uploads.
const uploadDir = path.join(__dirname, '../../uploads');

// Vérifier si le dossier existe, sinon le créer automatiquement
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
    console.log('📁 Dossier "uploads" créé automatiquement avec succès !');
}

// Configuration du stockage local
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, uploadDir); 
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, uniqueSuffix + path.extname(file.originalname));
    }
});

// Filtre pour n'accepter que les images
const fileFilter = (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
        cb(null, true);
    } else {
        cb(new Error('Seuls les fichiers image sont autorisés !'), false);
    }
};

const upload = multer({ 
    storage: storage,
    limits: { fileSize: 5 * 1024 * 1024 }, // Limite à 5 Mo
    fileFilter: fileFilter
});

module.exports = upload;