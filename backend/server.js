const express = require('express');
const cors = require('cors');
const path = require('path'); // <-- Importez le module path
const envConfig = require('dotenv').config({ path: path.join(__dirname, '.env') });
if (envConfig.error && envConfig.error.code !== 'ENOENT') throw envConfig.error;
if (
    envConfig.parsed?.STRIPE_SECRET_KEY &&
    process.env.STRIPE_SECRET_KEY !== envConfig.parsed.STRIPE_SECRET_KEY
) {
    console.warn('STRIPE_SECRET_KEY définie dans l’environnement système : cette valeur masque celle de backend/.env.');
}

// Initialisation du pool de base de données
const db = require('./src/config/db');
const { startBailExpiryReminderScheduler } = require('./src/services/bailExpiryReminderService');
const { startPaymentReminderScheduler } = require('./src/services/paymentReminderService');
const paymentController = require('./src/controllers/paymentController');

const app = express();
const PORT = process.env.PORT || 5000;

// Stripe signe le corps brut du webhook ; cette route doit précéder le parseur JSON.
app.post('/api/v1/paiements/webhook', express.raw({ type: 'application/json' }), paymentController.handleStripeWebhook);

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
const agentRoutes = require('./src/routes/agentRoutes');

app.use('/api/v1/arrondissements', arrondissementRoutes);
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/locaux', localRoutes);
app.use('/api/v1/utilisateurs', userRoutes);
app.use('/api/v1/commercant', commercantRoutes); // <-- Enregistrement de l'API Commerçant
app.use('/api/v1/messagerie', messagerieRoutes);
app.use('/api/v1/agent', agentRoutes);

const bailRoutes = require('./src/routes/bailRoutes');
app.use('/api/v1/baux', bailRoutes);
const paymentRoutes = require('./src/routes/paymentRoutes');
app.use('/api/v1/paiements', paymentRoutes);
const tenantAuthRoutes = require('./src/routes/tenantAuthRoutes');
app.use('/api/v2/auth', tenantAuthRoutes);
const tenantLocalRoutes = require('./src/routes/tenantLocalRoutes');
app.use('/api/v2/locaux', tenantLocalRoutes);
const tenantArrondissementRoutes = require('./src/routes/tenantArrondissementRoutes');
app.use('/api/v2/arrondissements', tenantArrondissementRoutes);
const tenantPublicRoutes = require('./src/routes/tenantPublicRoutes');
app.use('/api/v2/public', tenantPublicRoutes);
const tenantDemandRoutes = require('./src/routes/tenantDemandRoutes');
app.use('/api/v2/demandes', tenantDemandRoutes);
const tenantLeaseRoutes = require('./src/routes/tenantLeaseRoutes');
app.use('/api/v2/baux', tenantLeaseRoutes);

// ==========================================
// LANCEMENT DU SERVEUR (toujours en dernier)
// ==========================================
async function startServer() {
    await db.query('SELECT 1');

    return new Promise((resolve, reject) => {
        const server = app.listen(PORT, () => {
            console.log(`🚀 Serveur en cours d'exécution sur : http://localhost:${PORT}`);
            startBailExpiryReminderScheduler();
            startPaymentReminderScheduler();
            resolve(server);
        });

        server.once('error', reject);
    });
}

if (require.main === module) {
    startServer().catch((error) => {
        console.error('❌ Impossible de démarrer le serveur :', error.message);
        process.exitCode = 1;
    });
}

module.exports = { app, startServer };