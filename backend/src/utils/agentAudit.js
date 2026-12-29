async function recordAgentAction(connection, req, { action, entityType, entityId, before, after }) {
    if (String(req.user?.role || '').toUpperCase() !== 'AGENT_MUNICIPAL') return;
    await connection.query(
        `INSERT INTO municipal_agent_audit_log
         (tenant_id, agent_id, arrondissement_id, action, entity_type, entity_id, before_data, after_data)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            req.user.tenant_id,
            req.user.id,
            req.user.arrondissement_id,
            action,
            entityType,
            entityId,
            before === undefined ? null : JSON.stringify(before),
            after === undefined ? null : JSON.stringify(after)
        ]
    );
}

module.exports = { recordAgentAction };
