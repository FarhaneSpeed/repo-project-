const mysql = require('mysql2');
require('dotenv').config();
const { getDatabaseConfig } = require('./databaseConfig');

const pool = mysql.createPool(getDatabaseConfig());

// Version promesses pour async/await dans nos contrôleurs
const promisePool = pool.promise();

module.exports = promisePool;