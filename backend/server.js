const express = require('express');
const cors = require('cors');
const path = require('path'); // <-- Importez le module path
require('dotenv').config();

// Initialisation de la base de données (déclenche le test de connexion)
const db = require('./src/config/db');
const { startBailExpiryReminderScheduler } = require('./src/services/bailExpiryReminderService');

const app = express();
const PORT = process.env.PORT || 5000;

// Middlewares globaux
app.use(cors({
    origin: 'http://localhost:5173', // URL du Front-End React (Vite)
    credentials: true
}));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

// Rendre le dossier 'uploads' accessible publiquement par URL (ex: http://localhost:5000/uploads/nom-image.jpg)
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Route de test globale
app.get('/api/v1', (req, res) => {
    res.status(200).json({
        success: true,
        message: 'Bienvenue sur l\'API de la Plateforme des Locaux Municipaux 🚀'
    });
});

// ==========================================
// IMPORTATION ET UTILISATION DES ROUTES
// ==========================================
const arrondissementRoutes = require('./src/routes/arrondissementRoutes');
const authRoutes = require('./src/routes/authRoutes');
const localRoutes = require('./src/routes/localRoutes');
const userRoutes = require('./src/routes/userRoutes');
const commercantRoutes = require('./src/routes/commercantRoutes'); // <-- Module Commerçant
const messagerieRoutes = require('./src/routes/messagerieRoutes');

app.use('/api/v1/arrondissements', arrondissementRoutes);
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/locaux', localRoutes);
app.use('/api/v1/utilisateurs', userRoutes);
app.use('/api/v1/commercant', commercantRoutes); // <-- Enregistrement de l'API Commerçant
app.use('/api/v1/messagerie', messagerieRoutes);

const bailRoutes = require('./src/routes/bailRoutes');
app.use('/api/v1/baux', bailRoutes);

// ==========================================
// LANCEMENT DU SERVEUR (toujours en dernier)
// ==========================================
app.listen(PORT, () => {
    console.log(`🚀 Serveur en cours d'exécution sur : http://localhost:${PORT}`);
    startBailExpiryReminderScheduler();
});