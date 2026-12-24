const test = require('node:test');
const assert = require('node:assert/strict');
const {
    getInvoiceStatus,
    serializeInvoicesCsv,
    validateInvoiceInput
} = require('../src/services/paymentService');

test('invoice status is paid, waiting through the due date, then overdue', () => {
    const today = new Date(2026, 11, 16, 12);
    assert.equal(getInvoiceStatus({ statut: 'PAYE', date_limite: '2026-12-01' }, today), 'PAYE');
    assert.equal(getInvoiceStatus({ statut: 'EN_ATTENTE', date_limite: '2026-12-16' }, today), 'EN_ATTENTE');
    assert.equal(getInvoiceStatus({ statut: 'EN_ATTENTE', date_limite: '2026-12-15' }, today), 'EN_RETARD');
});

test('invoice input requires a valid positive integer amount and ordered real dates', () => {
    const input = {
        bail_id: 7,
        type_facture: 'LOYER',
        libelle: 'Loyer décembre',
        montant: 150000,
        periode_debut: '2026-12-01',
        periode_fin: '2026-12-31',
        date_limite: '2026-12-15'
    };
    assert.equal(validateInvoiceInput(input), null);
    assert.match(validateInvoiceInput({ ...input, montant: 1.5 }), /nombre entier positif/);
    assert.match(validateInvoiceInput({ ...input, periode_debut: '2026-02-30' }), /dates .* valides/);
    assert.match(validateInvoiceInput({
        ...input,
        periode_debut: '2026-12-31',
        periode_fin: '2026-12-30'
    }), /ne peut précéder/);
});

test('CSV exports escape delimiters and formula-like labels', () => {
    const csv = serializeInvoicesCsv([{
        numero: 'AV-1',
        type_facture: 'CHARGES',
        libelle: '=HYPERLINK("https://example.invalid")',
        commercant_nom: 'Dupont; Alice',
        commercant_prenom: '',
        montant: 1000,
        statut_affiche: 'EN_ATTENTE'
    }]);
    assert.match(csv, /^\uFEFF/);
    assert.match(csv, /"'=HYPERLINK\(""https:\/\/example\.invalid""\)"/);
    assert.match(csv, /"Dupont; Alice"/);
});
