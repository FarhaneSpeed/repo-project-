const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const { dateOnly } = require('./paymentService');

const RECEIPTS_DIR = path.join(__dirname, '..', '..', 'private_uploads', 'receipts');
const COLORS = {
    ink: '#18332E',
    green: '#17483D',
    greenLight: '#EAF2EF',
    gold: '#D5B46A',
    muted: '#64736F',
    border: '#DCE5E1',
    paper: '#F6F8F7',
    white: '#FFFFFF'
};
const PAGE_WIDTH = 595.28;
const CONTENT_X = 48;
const CONTENT_WIDTH = PAGE_WIDTH - CONTENT_X * 2;

function displayDate(value) {
    const normalized = dateOnly(value);
    return normalized ? new Date(`${normalized}T00:00:00`).toLocaleDateString('fr-FR') : '—';
}

function displayAmount(value) {
    const amount = Number(value);
    if (!Number.isFinite(amount)) return '—';
    return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 })
        .format(amount)
        .replace(/[\u00a0\u202f]/g, ' ');
}

function textHeight(document, text, width, fontSize, font = 'Helvetica') {
    document.font(font).fontSize(fontSize);
    return document.heightOfString(String(text), { width, lineGap: 2 });
}

function drawInfoGrid(document, items, y, columns = 2) {
    const gap = 1;
    const columnWidth = (CONTENT_WIDTH - gap * (columns - 1)) / columns;
    const rows = [];

    for (let index = 0; index < items.length; index += columns) {
        const rowItems = items.slice(index, index + columns);
        const rowHeight = Math.max(...rowItems.map((item) => {
            const width = item.fullWidth ? CONTENT_WIDTH : columnWidth;
            return 25 + textHeight(document, item.value, width - 32, 10, 'Helvetica');
        }));
        rows.push({ items: rowItems, height: Math.max(43, rowHeight + 12) });
    }

    const height = rows.reduce((total, row) => total + row.height, 0) + 2;
    document.roundedRect(CONTENT_X, y, CONTENT_WIDTH, height, 8)
        .fillAndStroke(COLORS.white, COLORS.border);

    let rowY = y + 1;
    rows.forEach((row, rowIndex) => {
        if (rowIndex > 0) {
            document.moveTo(CONTENT_X + 12, rowY)
                .lineTo(CONTENT_X + CONTENT_WIDTH - 12, rowY)
                .strokeColor(COLORS.border)
                .lineWidth(0.6)
                .stroke();
        }

        const itemWidth = row.items.length === 1 || row.items[0].fullWidth
            ? CONTENT_WIDTH
            : columnWidth;
        row.items.forEach((item, itemIndex) => {
            const itemX = CONTENT_X + itemIndex * (columnWidth + gap);
            const valueWidth = itemWidth - 32;
            document.font('Helvetica-Bold').fontSize(8).fillColor(COLORS.muted)
                .text(item.label.toUpperCase(), itemX + 16, rowY + 9, {
                    width: valueWidth,
                    lineBreak: false
                });
            document.font('Helvetica').fontSize(10).fillColor(COLORS.ink)
                .text(String(item.value), itemX + 16, rowY + 22, {
                    width: valueWidth,
                    lineGap: 2
                });
        });
        rowY += row.height;
    });

    return y + height;
}

function drawSectionTitle(document, title, y) {
    document.font('Helvetica-Bold').fontSize(9).fillColor(COLORS.green)
        .text(title.toUpperCase(), CONTENT_X, y, { characterSpacing: 0.7 });
}

async function generateReceipt(invoice) {
    await fs.promises.mkdir(RECEIPTS_DIR, { recursive: true });
    const filename = `quittance-${invoice.id}.pdf`;
    const outputPath = path.join(RECEIPTS_DIR, filename);
    const document = new PDFDocument({
        size: 'A4',
        margin: 0,
        info: {
            Title: `Quittance de paiement ${invoice.numero || invoice.id}`,
            Author: `Mairie de ${invoice.commune_nom || 'Libreville'}`,
            Subject: 'Justificatif de paiement'
        }
    });
    const output = fs.createWriteStream(outputPath);

    const completed = new Promise((resolve, reject) => {
        output.once('finish', resolve);
        output.once('error', reject);
        document.once('error', reject);
    });

    document.pipe(output);

    document.rect(0, 0, PAGE_WIDTH, 169).fill(COLORS.green);
    document.rect(0, 165, PAGE_WIDTH, 4).fill(COLORS.gold);
    document.font('Helvetica-Bold').fontSize(11).fillColor(COLORS.white)
        .text(`MAIRIE DE ${(invoice.commune_nom || 'Libreville').toUpperCase()}`, CONTENT_X, 38, {
            width: CONTENT_WIDTH,
            align: 'center',
            characterSpacing: 1.2
        });
    document.font('Helvetica-Bold').fontSize(23).fillColor(COLORS.white)
        .text('QUITTANCE DE PAIEMENT', CONTENT_X, 70, {
            width: CONTENT_WIDTH,
            align: 'center'
        });
    document.font('Helvetica').fontSize(10).fillColor('#DCE9E4')
        .text('JUSTIFICATIF DE RÈGLEMENT', CONTENT_X, 111, {
            width: CONTENT_WIDTH,
            align: 'center',
            characterSpacing: 1.1
        });

    const reference = `Q-${String(invoice.id).padStart(6, '0')}`;
    const paidDate = displayDate(invoice.paye_le);
    const metaY = 192;
    document.roundedRect(CONTENT_X, metaY, CONTENT_WIDTH, 72, 8)
        .fillAndStroke(COLORS.paper, COLORS.border);
    document.moveTo(CONTENT_X + CONTENT_WIDTH / 2, metaY + 12)
        .lineTo(CONTENT_X + CONTENT_WIDTH / 2, metaY + 60)
        .strokeColor(COLORS.border)
        .lineWidth(0.8)
        .stroke();
    document.font('Helvetica-Bold').fontSize(8).fillColor(COLORS.muted)
        .text('NUMÉRO DE QUITTANCE', CONTENT_X + 16, metaY + 13);
    document.font('Helvetica-Bold').fontSize(12).fillColor(COLORS.ink)
        .text(reference, CONTENT_X + 16, metaY + 31);
    document.font('Helvetica-Bold').fontSize(8).fillColor(COLORS.muted)
        .text('DATE DE PAIEMENT', CONTENT_X + CONTENT_WIDTH / 2 + 16, metaY + 13);
    document.font('Helvetica').fontSize(12).fillColor(COLORS.ink)
        .text(paidDate, CONTENT_X + CONTENT_WIDTH / 2 + 16, metaY + 31);
    document.roundedRect(CONTENT_X + CONTENT_WIDTH - 82, metaY - 12, 82, 23, 11)
        .fill(COLORS.greenLight);
    document.font('Helvetica-Bold').fontSize(8).fillColor(COLORS.green)
        .text('PAYÉ', CONTENT_X + CONTENT_WIDTH - 82, metaY - 5, {
            width: 82,
            align: 'center'
        });

    const amountY = 291;
    document.roundedRect(CONTENT_X, amountY, CONTENT_WIDTH, 94, 8).fill(COLORS.greenLight);
    document.rect(CONTENT_X, amountY + 12, 3, 70).fill(COLORS.gold);
    document.font('Helvetica-Bold').fontSize(9).fillColor(COLORS.green)
        .text('MONTANT ACQUITTÉ', CONTENT_X + 20, amountY + 19, {
            width: CONTENT_WIDTH - 40,
            characterSpacing: 0.8
        });
    document.font('Helvetica-Bold').fontSize(25).fillColor(COLORS.ink)
        .text(`${displayAmount(invoice.montant)} FCFA`, CONTENT_X + 20, amountY + 41, {
            width: CONTENT_WIDTH - 40,
            lineBreak: false
        });

    drawSectionTitle(document, 'Bénéficiaire et local', 416);
    const merchantName = [invoice.commercant_prenom, invoice.commercant_nom]
        .map((name) => String(name || '').trim())
        .filter(Boolean)
        .join(' ') || '—';
    const typeLabels = {
        LOYER: 'Loyer',
        CHARGES: 'Charges',
        TAXE_OCCUPATION: "Taxe d'occupation"
    };
    const businessName = String(invoice.nom_commercial || '').trim();
    const detailsEnd = drawInfoGrid(document, [
        { label: 'Commerçant', value: merchantName },
        ...(businessName ? [{ label: 'Enseigne', value: businessName }] : []),
        { label: 'Local', value: invoice.local_nom || '—' },
        { label: 'Type de paiement', value: typeLabels[invoice.type_facture] || invoice.type_facture || '—' }
    ], 434);

    drawSectionTitle(document, 'Objet du règlement', detailsEnd + 22);
    const paymentEnd = drawInfoGrid(document, [
        { label: 'Libellé', value: invoice.libelle || '—', fullWidth: true },
        {
            label: 'Période concernée',
            value: `${displayDate(invoice.periode_debut)} au ${displayDate(invoice.periode_fin)}`,
            fullWidth: true
        },
        ...(invoice.reference_bail
            ? [{ label: 'Référence du bail', value: invoice.reference_bail, fullWidth: true }]
            : [])
    ], detailsEnd + 40, 1);

    const noteY = paymentEnd + 27;
    document.font('Helvetica').fontSize(9).fillColor(COLORS.muted)
        .text(
            'Paiement par carte bancaire confirmé. La transaction a été traitée de manière sécurisée par Stripe.',
            CONTENT_X,
            noteY,
            { width: CONTENT_WIDTH, align: 'center', lineGap: 3 }
        );

    const footerY = 780;
    document.moveTo(CONTENT_X, footerY)
        .lineTo(CONTENT_X + CONTENT_WIDTH, footerY)
        .strokeColor(COLORS.border)
        .lineWidth(0.8)
        .stroke();
    document.font('Helvetica').fontSize(8).fillColor(COLORS.muted)
        .text(`Document généré automatiquement par la Mairie de ${invoice.commune_nom || 'Libreville'}.`, CONTENT_X, footerY + 13, {
            width: CONTENT_WIDTH,
            align: 'center'
        });

    document.end();
    await completed;
    return path.join('private_uploads', 'receipts', filename).replace(/\\/g, '/');
}

module.exports = { generateReceipt };
