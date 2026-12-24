const test = require('node:test');
const assert = require('node:assert/strict');
const { ACCESS_MATRIX, authorize, agentScope } = require('../src/middlewares/accessControl');

function responseDouble() {
    return {
        statusCode: null,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        }
    };
}

test('agent role matrix permits instruction but denies local CRUD and final decisions', () => {
    assert.ok(ACCESS_MATRIX.AGENT_INSTRUCTION_WRITE.includes('AGENT_MUNICIPAL'));
    assert.ok(!ACCESS_MATRIX.LOCAL_MANAGE.includes('AGENT_MUNICIPAL'));
    assert.ok(!ACCESS_MATRIX.DEMAND_DECIDE.includes('AGENT_MUNICIPAL'));
    assert.ok(!ACCESS_MATRIX.LEASE_TERMINATE.includes('AGENT_MUNICIPAL'));
});

test('agent middleware rejects a client-supplied arrondissement outside the JWT scope', () => {
    const req = {
        user: { role: 'AGENT_MUNICIPAL', arrondissement_id: 4 },
        params: { arrondissement_id: '2' },
        body: {},
        query: {}
    };
    const res = responseDouble();
    let calledNext = false;
    authorize('AGENT_DASHBOARD_READ')(req, res, () => { calledNext = true; });
    assert.equal(res.statusCode, 403);
    assert.equal(calledNext, false);
});

test('agent middleware rejects a token without an arrondissement scope', () => {
    const req = {
        user: { role: 'AGENT_MUNICIPAL' },
        params: {},
        body: {},
        query: {}
    };
    const res = responseDouble();
    let calledNext = false;
    authorize('AGENT_DASHBOARD_READ')(req, res, () => { calledNext = true; });
    assert.equal(res.statusCode, 403);
    assert.equal(calledNext, false);
});

test('agent SQL scope is derived from the authenticated user, not request filters', () => {
    const scope = agentScope({
        user: { role: 'AGENT_MUNICIPAL', arrondissement_id: 4 },
        query: { arrondissement_id: 2 }
    }, 'l.arrondissement_id');
    assert.deepEqual(scope, { sql: ' AND l.arrondissement_id = ?', params: [4] });
});

test('payment permissions separate merchant actions from municipal financial access', () => {
    assert.deepEqual(ACCESS_MATRIX.PAYMENT_MERCHANT_READ, ['COMMERCANT']);
    assert.deepEqual(ACCESS_MATRIX.PAYMENT_MERCHANT_PAY, ['COMMERCANT']);
    assert.deepEqual(ACCESS_MATRIX.PAYMENT_ADMIN_READ, ['SUPER_ADMIN']);
    assert.deepEqual(ACCESS_MATRIX.PAYMENT_ADMIN_CREATE, ['SUPER_ADMIN']);

    const req = { user: { role: 'AGENT_MUNICIPAL', arrondissement_id: 2 }, params: {}, body: {}, query: {} };
    const res = responseDouble();
    let calledNext = false;
    authorize('PAYMENT_ADMIN_READ')(req, res, () => { calledNext = true; });
    assert.equal(res.statusCode, 403);
    assert.equal(calledNext, false);
});
