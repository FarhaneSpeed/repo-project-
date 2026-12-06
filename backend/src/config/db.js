const mysql = require('mysql2');
require('dotenv').config();

// Création du pool de connexions MySQL
const pool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'db_locaux_municipaux',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

// Version promesses pour async/await dans nos contrôleurs
const promisePool = pool.promise();

// Test immédiat de la connexion
pool.getConnection((err, connection) => {
    if (err) {
        console.error('❌ Erreur de connexion à MySQL :', err.message);
    } else {
        console.log('✅ Connecté avec succès à la base de données MySQL (db_locaux_municipaux) !');
        connection.release();
    }
});

module.exports = promisePool;