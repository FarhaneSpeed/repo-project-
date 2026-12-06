import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Download, Eye, Eraser, FileText, PenTool, Printer } from 'lucide-react';
import { apiFetch } from '../../services/api';
import { DEFAULT_BAIL_TEMPLATE } from '../../utils/bailContract';

const API_BASE = 'http://localhost:5000';

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString('fr-FR');
};

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function renderContractBody(bail, user) {
  const values = {
    '{{reference_bail}}': bail.reference_bail || `BAIL-${bail.id}`,
    '{{commercant_nom_complet}}': [bail.commercant_prenom || user?.prenom, bail.commercant_nom || user?.nom].filter(Boolean).join(' ') || 'Commerçant',
    '{{commercant_email}}': bail.commercant_email || user?.email || '—',
    '{{commercant_telephone}}': bail.commercant_telephone || user?.telephone || '—',
    '{{local_nom}}': bail.local_nom || `Local #${bail.local_id}`,
    '{{local_id}}': bail.local_id ?? '—',
    '{{arrondissement}}': bail.arrondissement_nom || (bail.arrondissement_id ? `Arr. ${bail.arrondissement_id}` : 'Commune de Libreville'),
    '{{date_debut}}': formatDate(bail.date_debut),
    '{{date_fin}}': formatDate(bail.date_fin),
    '{{loyer_mensuel}}': bail.loyer_mensuel ?? '—',
    '{{date_edition}}': formatDate(bail.created_at)
  };
  let content = bail.contrat_contenu || DEFAULT_BAIL_TEMPLATE;
  Object.entries(values).forEach(([placeholder, value]) => {
    content = content.split(placeholder).join(String(value));
  });

  return content.split(/\r?\n/).map((line) => {
    const text = line.trim();
    if (!text) return '<div style="height:5pt"></div>';
    const safeText = escapeHtml(text);
    if (/^(CONTRAT\s+DE\s+BAIL|ENTRE\s+LES\s+SOUSSIGN|IL\s+A\s+[ÉE]T[ÉE]\s+CONVENU|ARTICLE\s+\d+)/i.test(text)) {
      return `<h2 class="title-14">${safeText}</h2>`;
    }
    if (/^(R[ée]f[ée]rence\s+du\s+bail|Circonscription|D[’']une\s+part|Et\s+d[’']autre\s+part|Fait\s+en\s+deux\s+exemplaires)/i.test(text)) {
      return `<h3 class="sub-12">${safeText}</h3>`;
    }
    if (/^[-•*]\s+/.test(text)) {
      return `<div class="bullet-12">• ${escapeHtml(text.replace(/^[-•*]\s+/, ''))}</div>`;
    }
    return `<p class="body">${safeText}</p>`;
  }).join('\n');
}

export default function MerchantDocuments({ bail, user, onSignatureSaved, onBackToInbox }) {
  const [showSignPad, setShowSignPad] = useState(false);
  const [isDrawing, setIsDrawing] = useState(false);
  const [savingSignature, setSavingSignature] = useState(false);
  const signCanvasRef = useRef(null);

  useEffect(() => {
    if (!showSignPad || !signCanvasRef.current) return;
    const canvas = signCanvasRef.current;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }, [showSignPad]);

  const getCanvasCoords = (event) => {
    const canvas = signCanvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const touch = event.touches?.[0];
    const clientX = touch ? touch.clientX : event.clientX;
    const clientY = touch ? touch.clientY : event.clientY;
    return {
      x: ((clientX - rect.left) * canvas.width) / rect.width,
      y: ((clientY - rect.top) * canvas.height) / rect.height
    };
  };

  const startDrawing = (event) => {
    event.preventDefault();
    const { x, y } = getCanvasCoords(event);
    const ctx = signCanvasRef.current.getContext('2d');
    ctx.beginPath();
    ctx.moveTo(x, y);
    setIsDrawing(true);
  };

  const draw = (event) => {
    if (!isDrawing) return;
    event.preventDefault();
    const { x, y } = getCanvasCoords(event);
    const ctx = signCanvasRef.current.getContext('2d');
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const stopDrawing = () => {
    setIsDrawing(false);
  };

  const clearSignature = () => {
    const canvas = signCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  };

  const saveSignature = async () => {
    if (!bail?.bail_id || !signCanvasRef.current) return;
    if (!bail.signature_admin) {
      alert('Le Super-Admin doit signer le contrat avant votre signature.');
      return;
    }
    if (bail.signature_commercant) {
      alert('Votre signature est déjà enregistrée. Contactez la mairie si une correction est nécessaire.');
      return;
    }
    const pixels = signCanvasRef.current.getContext('2d').getImageData(
      0,
      0,
      signCanvasRef.current.width,
      signCanvasRef.current.height
    ).data;
    let hasInk = false;
    for (let index = 0; index < pixels.length; index += 4) {
      if (pixels[index] < 245 || pixels[index + 1] < 245 || pixels[index + 2] < 245) {
        hasInk = true;
        break;
      }
    }
    if (!hasInk) {
      alert('Veuillez apposer votre signature dans la zone prévue.');
      return;
    }
    setSavingSignature(true);
    try {
      const signature = signCanvasRef.current.toDataURL('image/png');
      const response = await apiFetch(`${API_BASE}/api/v1/commercant/baux/${bail.bail_id}/signature`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ signature })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        alert(data.message || "Erreur lors de l'enregistrement de la signature");
        return;
      }
      setShowSignPad(false);
      if (onSignatureSaved) await onSignatureSaved();
      alert('Votre signature a été enregistrée sur le contrat de bail.');
    } catch (error) {
      console.error('Erreur sauvegarde signature :', error);
      alert('Erreur de connexion avec le serveur.');
    } finally {
      setSavingSignature(false);
    }
  };

  const openContractDocument = (autoPrint = false) => {
    if (!bail) return;
    if (autoPrint && (!bail.signature_admin || !bail.signature_commercant)) {
      alert('Le contrat officiel pourra être imprimé ou téléchargé après les signatures des deux parties.');
      return;
    }

    const tenantName = escapeHtml(
      `${bail.commercant_prenom || user?.prenom || ''} ${bail.commercant_nom || user?.nom || ''}`.trim() || 'Attributaire'
    );
    const localName = escapeHtml(bail.local_nom || `Local #${bail.local_id}`);
    const reference = escapeHtml(bail.reference_bail || '');
    const arrondissement = escapeHtml(
      bail.arrondissement_nom || (bail.arrondissement_id ? `${bail.arrondissement_id}e Arrondissement` : 'Commune de Libreville')
    );
    const adminSignature = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(bail.signature_admin)
      ? `<img src="${escapeHtml(bail.signature_admin)}" alt="Signature du Super-Admin" style="max-height:42pt;max-width:190pt;display:block;margin:4pt 0" />`
      : '<div style="height:42pt;padding-top:20pt;color:#6b7280;font-style:italic">Signature en attente</div>';
    const tenantSignature = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(bail.signature_commercant)
      ? `<img src="${escapeHtml(bail.signature_commercant)}" alt="Signature du commerçant" style="max-height:42pt;max-width:190pt;display:block;margin:4pt 0" />`
      : '<div style="height:42pt;padding-top:20pt;color:#6b7280;font-style:italic">Signature en attente</div>';
    const adminSigner = escapeHtml(
      [bail.admin_signature_prenom, bail.admin_signature_nom].filter(Boolean).join(' ') || 'Super-Admin'
    );
    const loyer = escapeHtml(bail.loyer_mensuel || '—');
    const contractBodyHtml = renderContractBody(bail, user);
    const printAction = bail.signature_admin && bail.signature_commercant
      ? '<div class="actions"><button onclick="window.print()">Imprimer / Télécharger en PDF</button></div>'
      : '';

    const printWindow = window.open('', '_blank', 'width=900,height=720');
    if (!printWindow) {
      alert("Veuillez autoriser les fenêtres pop-up pour consulter ou imprimer le document.");
      return;
    }

    printWindow.document.write(`<!DOCTYPE html>
      <html lang="fr">
      <head>
        <meta charset="utf-8" />
        <title>Contrat ${reference}</title>
        <style>
          @page { size:A4 portrait; margin:20mm; }
          body { font-family:"Times New Roman",Times,serif; font-size:12pt; line-height:1.5; color:#111827; margin:0; }
          .banner { display:flex; justify-content:space-between; border-bottom:1.5pt solid #1f2937; padding-bottom:10pt; margin-bottom:14pt; }
          .inst-title { font-size:14pt; font-weight:700; text-transform:uppercase; margin-bottom:3pt; }
          .meta { border:1pt solid #374151; padding:6pt 10pt; font-size:12pt; background:#f9fafb; min-width:56mm; }
          .grid { width:100%; border-collapse:collapse; margin-bottom:14pt; font-size:12pt; }
          .grid td { border:0.75pt solid #9ca3af; padding:5pt 8pt; vertical-align:top; }
          .title-14 { font-size:14pt; font-weight:700; margin:14pt 0 6pt; border-bottom:0.75pt solid #d1d5db; padding-bottom:2pt; page-break-after:avoid; }
          .sub-12 { font-size:12pt; font-weight:700; margin:9pt 0 4pt; page-break-after:avoid; }
          .body { font-size:12pt; text-align:justify; margin:0 0 8pt; }
          .bullet-12 { font-size:12pt; text-align:justify; margin:0 0 5pt 12pt; }
          .sigs { margin-top:22pt; padding-top:10pt; border-top:1pt solid #374151; display:flex; justify-content:space-between; gap:20pt; font-size:12pt; page-break-inside:avoid; }
          .sig-col { width:48%; }
          .sig-head { font-weight:700; text-decoration:underline; margin-bottom:8pt; }
          .sig-line { border-top:0.75pt solid #4b5563; padding-top:4pt; min-height:48pt; }
          .actions { position:sticky; top:0; background:white; padding:10px 0 12px; text-align:right; z-index:10; }
          .actions button { border:0; background:#f59e0b; color:#0f172a; font-weight:700; padding:10px 16px; border-radius:8px; cursor:pointer; }
          @media print { .actions { display:none } }
        </style>
      </head>
      <body>
        ${printAction}
        <div class="banner">
          <div>
            <div class="inst-title">République Gabonaise</div>
            <div>${arrondissement}</div>
            <div>Service des Domaines &amp; Locaux Municipaux</div>
          </div>
          <div class="meta">
            <div><strong>Réf. :</strong> ${reference}</div>
            <div><strong>Modèle :</strong> ${escapeHtml(bail.contrat_titre || 'Bail Commercial Municipal')}</div>
          </div>
        </div>
        <table class="grid"><tr>
          <td><strong>Attributaire</strong><br/>${tenantName}</td>
          <td><strong>Local Municipal</strong><br/>${localName}</td>
          <td><strong>Loyer Mensuel</strong><br/>${loyer} FCFA</td>
        </tr></table>
        ${contractBodyHtml}
        <div class="sigs">
          <div class="sig-col">
            <div class="sig-head">Pour le Super-Admin — Bailleur</div>
            ${adminSignature}
              <div class="sig-line">${adminSigner}<br/>Super-Admin</div>
          </div>
          <div class="sig-col">
            <div class="sig-head">Pour le commerçant — Preneur</div>
            ${tenantSignature}
            <div class="sig-line">${tenantName}<br/>Commerçant</div>
          </div>
        </div>
      </body>
      </html>`);
    printWindow.document.close();
    if (autoPrint) setTimeout(() => printWindow.print(), 350);
  };

  if (!bail) {
    return (
      <div className="max-w-4xl mx-auto p-8 rounded-2xl bg-slate-900 border border-slate-800 text-slate-300">
        {onBackToInbox && (
          <button
            type="button"
            onClick={onBackToInbox}
            className="mb-4 inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            <ArrowLeft className="h-4 w-4" /> Retour à la Messagerie Mairie
          </button>
        )}
        Aucun document administratif disponible pour le moment. Votre administrateur municipal doit valider l&apos;attribution de votre local.
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6 animate-fade-in">
      <div>
        {onBackToInbox && (
          <button
            type="button"
            onClick={onBackToInbox}
            className="mb-4 inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            <ArrowLeft className="h-4 w-4" /> Retour à la Messagerie Mairie
          </button>
        )}
        <h3 className="text-2xl font-bold text-white">Mes documents administratifs</h3>
        <p className="text-sm text-slate-400 mt-1">Consultez, téléchargez, imprimez et signez les documents délivrés par la mairie.</p>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center">
            <FileText className="w-6 h-6 text-amber-400" />
          </div>
          <div>
            <p className="font-bold text-white">Contrat de bail commercial municipal</p>
            <p className="text-xs text-slate-400 mt-1">Référence : {bail.reference_bail}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => openContractDocument(false)} className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-white flex items-center gap-2">
            <Eye className="w-4 h-4" /> Voir
          </button>
          <button type="button" disabled={!bail.signature_admin || !bail.signature_commercant} onClick={() => openContractDocument(true)} title={!bail.signature_admin || !bail.signature_commercant ? 'Disponible après les deux signatures.' : 'Imprimer ou enregistrer le contrat signé au format PDF'} className="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-2 disabled:cursor-not-allowed disabled:opacity-40">
            <Printer className="w-4 h-4" /> <Download className="w-4 h-4" /> Imprimer / PDF
          </button>
        </div>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="font-bold text-white">Signature du contrat</p>
            <p className="text-xs text-slate-400 mt-1">
              {!bail.signature_admin
                ? 'En attente de la signature du Super-Admin.'
                : bail.signature_commercant
                  ? 'Votre signature est enregistrée. Le bail est actif.'
                  : 'Le Super-Admin a signé. Votre signature est requise pour activer le bail.'}
            </p>
          </div>
          {bail.signature_admin && !bail.signature_commercant && (
            <button type="button" onClick={() => setShowSignPad((value) => !value)} className="px-4 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 text-xs font-bold flex items-center gap-2">
              <PenTool className="w-4 h-4" /> Signer le contrat
            </button>
          )}
        </div>
        {bail.statut === 'EN_ATTENTE' && (
          <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
            Le local est réservé mais pas encore officiellement attribué. L’attribution prendra effet une fois les deux signatures enregistrées.
          </p>
        )}

        {showSignPad && (
          <div className="p-4 rounded-xl bg-slate-800/60 border border-amber-500/30 space-y-3">
            <div className="flex justify-end">
              <button type="button" onClick={clearSignature} className="px-3 py-1.5 rounded-lg bg-slate-700 text-xs text-white flex items-center gap-1">
                <Eraser className="w-3.5 h-3.5" /> Effacer
              </button>
            </div>
            <canvas
              ref={signCanvasRef}
              width={480}
              height={150}
              onMouseDown={startDrawing}
              onMouseMove={draw}
              onMouseUp={stopDrawing}
              onMouseLeave={stopDrawing}
              onTouchStart={startDrawing}
              onTouchMove={draw}
              onTouchEnd={stopDrawing}
              className="w-full h-36 rounded-lg border border-slate-600 bg-white touch-none cursor-crosshair"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowSignPad(false)} className="px-4 py-2 rounded-xl bg-slate-800 text-xs text-slate-300">Fermer</button>
              <button type="button" disabled={savingSignature} onClick={saveSignature} className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold disabled:opacity-50">
                {savingSignature ? 'Enregistrement...' : 'Enregistrer ma signature'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
