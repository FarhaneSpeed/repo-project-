const test = require('node:test');
const assert = require('node:assert/strict');
const {
    assertTransition,
    assertNoOpenApplication,
    assertApprovedDemand,
    assertRentMatchesLocal,
    assertLeaseDatesEditable,
    assertLocalStatusInvariants
} = require('../src/services/transitions');

test('a local cannot be occupied without an active or pending lease', () => {
    assert.throws(
        () => assertLocalStatusInvariants('OCCUPE', 0, 0),
        /bail en attente ou actif/
    );
    assert.doesNotThrow(() => assertLocalStatusInvariants('OCCUPE', 1, 0));
});

test('maintenance is refused while a lease or approved demand reserves the local', () => {
    assert.throws(() => assertLocalStatusInvariants('MAINTENANCE', 1, 0), /réserve/);
    assert.throws(() => assertLocalStatusInvariants('MAINTENANCE', 0, 1), /réserve/);
    assert.doesNotThrow(() => assertLocalStatusInvariants('MAINTENANCE', 0, 0));
});

test('a merchant cannot create another open application or lease', () => {
    assert.throws(() => assertNoOpenApplication(1, 0), /déjà un local/);
    assert.throws(() => assertNoOpenApplication(0, 1), /demande est déjà/);
    assert.doesNotThrow(() => assertNoOpenApplication(0, 0));
});

test('a lease requires an approved application for the same merchant and local', () => {
    const application = { statut: 'APPROUVEE', commercant_id: 3, local_id: 8 };
    assert.doesNotThrow(() => assertApprovedDemand(application, 3, 8));
    assert.throws(() => assertApprovedDemand({ ...application, statut: 'EN_ATTENTE' }, 3, 8), /demande approuvée/);
    assert.throws(() => assertApprovedDemand(application, 4, 8), /demande approuvée/);
});

test('lease rent must match the local rent and cannot be missing', () => {
    assert.doesNotThrow(() => assertRentMatchesLocal('125000', 125000));
    assert.throws(() => assertRentMatchesLocal(120000, 125000), /égal au loyer/);
    assert.throws(() => assertRentMatchesLocal(null, null), /défini et égal/);
});

test('signed lease dates cannot be edited and state changes must be valid', () => {
    assert.doesNotThrow(() => assertLeaseDatesEditable({ signature_admin: null, signature_commercant: null }));
    assert.throws(() => assertLeaseDatesEditable({ signature_admin: 'signed', signature_commercant: null }), /après la signature/);
    assert.doesNotThrow(() => assertTransition('bail', 'EN_ATTENTE', 'ACTIF'));
    assert.throws(() => assertTransition('bail', 'ACTIF', 'EN_ATTENTE'), /Transition interdite/);
});
