const ALLOWED_TRANSITIONS = Object.freeze({
    demande: {
        EN_ATTENTE: ['APPROUVEE', 'REFUSEE']
    },
    bail: {
        EN_ATTENTE: ['ACTIF'],
        ACTIF: ['RESILIE', 'EXPIRE']
    },
    proposition: {
        EN_ATTENTE: ['APPROUVEE', 'REFUSEE']
    },
    local: {
        DISPONIBLE: ['OCCUPE', 'MAINTENANCE'],
        OCCUPE: ['DISPONIBLE', 'MAINTENANCE'],
        MAINTENANCE: ['DISPONIBLE']
    }
});

function assertTransition(entity, currentStatus, nextStatus) {
    const allowed = ALLOWED_TRANSITIONS[entity]?.[currentStatus] || [];
    if (!allowed.includes(nextStatus)) {
        throw new Error(`Transition interdite pour ${entity}: ${currentStatus} -> ${nextStatus}`);
    }
}

function assertNoOpenApplication(openLeaseCount, openDemandCount) {
    if (openLeaseCount > 0) {
        throw new Error('Vous avez déjà un local en cours d’attribution ou attribué.');
    }
    if (openDemandCount > 0) {
        throw new Error('Une demande est déjà en attente ou approuvée pour votre compte.');
    }
}

function assertApprovedDemand(demande, merchantId, localId) {
    if (!demande || demande.statut !== 'APPROUVEE' ||
        Number(demande.commercant_id) !== Number(merchantId) ||
        Number(demande.local_id) !== Number(localId)) {
        throw new Error('Un bail ne peut être créé que pour le commerçant et le local d’une demande approuvée.');
    }
}

function assertRentMatchesLocal(bailRent, localRent) {
    if (bailRent === null || bailRent === undefined ||
        localRent === null || localRent === undefined ||
        !Number.isFinite(Number(bailRent)) || Number(bailRent) !== Number(localRent)) {
        throw new Error('Le loyer du bail doit être défini et égal au loyer inscrit sur la fiche du local.');
    }
}

function assertLeaseDatesEditable(bail) {
    if (bail.signature_admin || bail.signature_commercant) {
        throw new Error('Les dates ne peuvent pas être modifiées après la signature du contrat.');
    }
}

function assertLocalStatusInvariants(nextStatus, openLeaseCount, approvedDemandCount) {
    if (nextStatus === 'OCCUPE' && openLeaseCount === 0) {
        throw new Error('Un local occupé doit avoir un bail en attente ou actif.');
    }
    if (nextStatus === 'MAINTENANCE' && (openLeaseCount > 0 || approvedDemandCount > 0)) {
        throw new Error('Le local ne peut pas passer en maintenance tant qu’un bail ou une demande approuvée le réserve.');
    }
    if (nextStatus === 'DISPONIBLE' && openLeaseCount > 0) {
        throw new Error('Un local avec un bail en attente ou actif ne peut pas être libéré.');
    }
}

async function transitionDemandStatus(connection, demandeId, nextStatus, decision) {
    const [rows] = await connection.query(
        'SELECT id, local_id, statut FROM demandes_locaux WHERE id = ? FOR UPDATE',
        [demandeId]
    );
    const demande = rows[0];
    if (!demande) throw new Error('Demande introuvable.');
    assertTransition('demande', demande.statut, nextStatus);

    if (nextStatus === 'APPROUVEE') {
        const [locals] = await connection.query(
            `SELECT id FROM locaux_municipaux
             WHERE id = ? AND statut = 'DISPONIBLE' FOR UPDATE`,
            [demande.local_id]
        );
        const [activeLeases] = await connection.query(
            `SELECT id FROM baux WHERE local_id = ? AND statut IN ('ACTIF', 'EN_ATTENTE') LIMIT 1`,
            [demande.local_id]
        );
        const [approvedRequests] = await connection.query(
            `SELECT d.id FROM demandes_locaux d
             LEFT JOIN baux b ON b.demande_local_id = d.id
             WHERE d.local_id = ? AND d.statut = 'APPROUVEE'
               AND b.id IS NULL AND d.id <> ?
             LIMIT 1`,
            [demande.local_id, demandeId]
        );
        if (!locals.length || activeLeases.length || approvedRequests.length) {
            throw new Error('Le local ne peut plus être approuvé car il n’est pas disponible.');
        }
    }

    await connection.query(
        `UPDATE demandes_locaux
         SET statut = ?, motif_decision = ?, decided_by = ?, decided_at = NOW(),
             complement_submitted_at = CASE
                 WHEN complement_requested_at IS NOT NULL AND complement_submitted_at IS NULL
                 THEN NOW() ELSE complement_submitted_at
             END
         WHERE id = ?`,
        [nextStatus, decision.motif || null, decision.decidedBy, demandeId]
    );
    return demande;
}

async function transitionProposalStatus(connection, table, proposalId, nextStatus, decision) {
    const tableName = {
        resiliation: 'agent_propositions_resiliation',
        local: 'agent_propositions_locaux'
    }[table];
    if (!tableName) throw new Error('Type de proposition invalide.');

    const [rows] = await connection.query(
        `SELECT id, statut FROM ${tableName} WHERE id = ? FOR UPDATE`,
        [proposalId]
    );
    const proposal = rows[0];
    if (!proposal) throw new Error('Proposition introuvable.');
    assertTransition('proposition', proposal.statut, nextStatus);
    await connection.query(
        `UPDATE ${tableName}
         SET statut = ?, decision_motif = ?, decided_by = ?, decided_at = NOW()
         WHERE id = ?`,
        [nextStatus, decision.motif || null, decision.decidedBy, proposalId]
    );
    return proposal;
}

async function transitionLeaseStatus(connection, bailId, nextStatus, fields = {}) {
    const [rows] = await connection.query(
        `SELECT b.id, b.local_id, b.statut, b.signature_admin, b.signature_commercant,
                b.loyer_mensuel, l.loyer AS local_loyer
         FROM baux b
         JOIN locaux_municipaux l ON l.id = b.local_id
         WHERE b.id = ? FOR UPDATE`,
        [bailId]
    );
    const bail = rows[0];
    if (!bail) throw new Error('Bail introuvable.');
    assertTransition('bail', bail.statut, nextStatus);

    if (nextStatus === 'ACTIF') {
        assertRentMatchesLocal(bail.loyer_mensuel, bail.local_loyer);
    }
    if (nextStatus === 'ACTIF' && (!bail.signature_admin || !bail.signature_commercant)) {
        throw new Error('Un bail ne peut être activé qu’après les signatures des deux parties.');
    }
    if ((nextStatus === 'RESILIE' || nextStatus === 'EXPIRE') &&
        (!bail.signature_admin || !bail.signature_commercant)) {
        throw new Error('Seul un bail signé par les deux parties peut être clôturé.');
    }

    const assignments = ['statut = ?'];
    const params = [nextStatus];
    for (const [column, value] of Object.entries(fields)) {
        if (!['date_fin', 'motif_resiliation'].includes(column)) {
            throw new Error(`Champ de clôture interdit: ${column}`);
        }
        assignments.push(`${column} = ?`);
        params.push(value);
    }
    params.push(bailId);
    await connection.query(`UPDATE baux SET ${assignments.join(', ')} WHERE id = ?`, params);
    return bail;
}

async function transitionLocalStatus(connection, localId, nextStatus) {
    const [rows] = await connection.query(
        'SELECT id, statut FROM locaux_municipaux WHERE id = ? FOR UPDATE',
        [localId]
    );
    const local = rows[0];
    if (!local) throw new Error('Local municipal introuvable.');
    if (local.statut !== nextStatus) assertTransition('local', local.statut, nextStatus);

    const [openLeases] = await connection.query(
        `SELECT id FROM baux
         WHERE local_id = ? AND statut IN ('ACTIF', 'EN_ATTENTE')
         LIMIT 1`,
        [localId]
    );
    const [approvedRequests] = await connection.query(
        `SELECT d.id FROM demandes_locaux d
         LEFT JOIN baux b ON b.demande_local_id = d.id
         WHERE d.local_id = ? AND d.statut = 'APPROUVEE' AND b.id IS NULL
         LIMIT 1`,
        [localId]
    );

    assertLocalStatusInvariants(nextStatus, openLeases.length, approvedRequests.length);

    await connection.query(
        'UPDATE locaux_municipaux SET statut = ? WHERE id = ?',
        [nextStatus, localId]
    );
    return local;
}

module.exports = {
    ALLOWED_TRANSITIONS,
    assertTransition,
    assertNoOpenApplication,
    assertApprovedDemand,
    assertRentMatchesLocal,
    assertLeaseDatesEditable,
    assertLocalStatusInvariants,
    transitionDemandStatus,
    transitionProposalStatus,
    transitionLeaseStatus,
    transitionLocalStatus
};
