function getDatabaseConfig(env = process.env) {
    const requiredVariables = ['DB_USER', 'DB_NAME'];
    const missingVariables = requiredVariables.filter((name) => !env[name] || !env[name].trim());

    if (env.DB_PASSWORD === undefined) {
        missingVariables.push('DB_PASSWORD');
    }

    if (env.NODE_ENV === 'production' && (!env.DB_HOST || !env.DB_HOST.trim())) {
        missingVariables.push('DB_HOST');
    }

    if (missingVariables.length > 0) {
        throw new Error(`Missing required database configuration: ${missingVariables.join(', ')}`);
    }

    if (env.NODE_ENV === 'production' && !env.DB_PASSWORD) {
        throw new Error('DB_PASSWORD must be non-empty in production.');
    }

    return {
        host: env.DB_HOST || 'localhost',
        user: env.DB_USER.trim(),
        password: env.DB_PASSWORD,
        database: env.DB_NAME.trim(),
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0
    };
}

module.exports = { getDatabaseConfig };
