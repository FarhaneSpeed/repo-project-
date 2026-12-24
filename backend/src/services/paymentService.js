const TYPES_FACTURE = Object.freeze(['LOYER', 'CHARGES', 'TAXE_OCCUPATION']);

function dateOnly(value) {
    if (value instanceof Date) {
        return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
    }
    return String(value || '').slice(0, 10);
}

function getInvoiceStatus(invoice, today = new Date()) {
    if (invoice.statut === 'PAYE') return 'PAYE';
    const dueDate = new Date(`${dateOnly(invoice.date_limite)}T00:00:00`);
    const currentDate = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    return dueDate < currentDate ? 'EN_RETARD' : 'EN_ATTENTE';
}

function isValidDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validateInvoiceInput(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
        return 'Les données de l’avis d’échéance sont invalides.';
    }
    const type = String(input.type_facture || '').trim().toUpperCase();
    const label = String(input.libelle || '').trim();
    const amount = Number(input.montant);
    const leaseId = Number(input.bail_id);

    if (!Number.isInteger(leaseId) || leaseId < 1) return 'Sélectionnez un bail valide.';
    if (!TYPES_FACTURE.includes(type)) return 'Le type de facture est invalide.';
    if (!label || label.length > 200) return 'Le libellé est obligatoire (200 caractères maximum).';
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 999999999999) {
        return 'Le montant doit être un nombre entier positif en FCFA (12 chiffres maximum).';
    }
    if (!isValidDate(input.periode_debut) || !isValidDate(input.periode_fin) ||
        !isValidDate(input.date_limite)) {
        return 'Les dates de période et la date limite doivent être valides.';
    }
    if (input.periode_fin < input.periode_debut) return 'La fin de période ne peut précéder son début.';
    return null;
}

function csvCell(value) {
    let text = value == null ? '' : String(value);
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
}

function serializeInvoicesCsv(invoices) {
    const headers = [
        'Numéro', 'Type', 'Libellé', 'Commerçant', 'Email', 'Local',
        'Arrondissement', 'Période début', 'Période fin', 'Date limite',
        'Montant FCFA', 'Statut', 'Date de paiement', 'Identifiant paiement'
    ];
    const rows = invoices.map((invoice) => [
        invoice.numero,
        invoice.type_facture,
        invoice.libelle,
        [invoice.commercant_prenom, invoice.commercant_nom].filter(Boolean).join(' '),
        invoice.commercant_email,
        invoice.local_nom,
        invoice.arrondissement_nom,
        dateOnly(invoice.periode_debut),
        dateOnly(invoice.periode_fin),
        dateOnly(invoice.date_limite),
        invoice.montant,
        invoice.statut_affiche,
        invoice.paye_le instanceof Date ? invoice.paye_le.toISOString() : invoice.paye_le,
        invoice.stripe_payment_intent_id
    ]);

    return `\uFEFF${[headers, ...rows].map((row) => row.map(csvCell).join(';')).join('\r\n')}`;
}

module.exports = {
    TYPES_FACTURE,
    dateOnly,
    getInvoiceStatus,
    isValidDate,
    serializeInvoicesCsv,
    validateInvoiceInput
};