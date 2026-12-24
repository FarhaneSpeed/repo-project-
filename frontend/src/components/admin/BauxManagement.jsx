import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  FileCheck2, Plus, XCircle, Building2, Calendar, Trash2,
  Store, UserCheck, History, FileSignature, Edit3, Printer, Clock, X, PenTool, Eraser
} from 'lucide-react';
import { apiFetch } from '../../services/api';
import { DEFAULT_BAIL_TEMPLATE } from '../../utils/bailContract';

const JSON_HEADERS = { 'Content-Type': 'application/json' };

const toDateInput = (v) => {
  if (!v) return '';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? String(v).slice(0, 10) : d.toISOString().split('T')[0];
};

const toDateDisplay = (v) => {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleDateString('fr-FR');
};

const addMonths = (startStr, months) => {
  if (!startStr || !months) return '';
  const d = new Date(startStr);
  if (Number.isNaN(d.getTime())) return '';
  d.setMonth(d.getMonth() + Number(months));
  return d.toISOString().split('T')[0];
};

const esc = (v) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function generateContractPdf({ bail, templateTitle, rawText }) {
  const blocks = [];
  let para = [];

  const flush = () => {
    if (!para.length) return;
    blocks.push(`<p class="body">${para.map((l) => esc(l)).join('<br/>')}</p>`);
    para = [];
  };

  for (const line of String(rawText || '').split('\n')) {
    const t = line.trim();
    if (!t) { flush(); continue; }
    if (/^(CONTRAT\s+DE\s+BAIL|ENTRE\s+LES\s+SOUSSIGN|IL\s+A\s+[ÉE]T[ÉE]\s+CONVENU|ARTICLE\s+\d+)/i.test(t)) {
      flush();
      blocks.push(`<h2 class="title-14">${esc(t)}</h2>`);
    } else if (/^(R[ée]f[ée]rence\s+du\s+bail|Circonscription|D[’']une\s+part|Et\s+d[’']autre\s+part|Fait\s+en\s+deux\s+exemplaires)/i.test(t)) {
      flush();
      blocks.push(`<h3 class="sub-12">${esc(t)}</h3>`);
    } else if (/^[-•*]\s+/.test(t)) {
      flush();
      blocks.push(`<div class="bullet-12">• ${esc(t.replace(/^[-•*]\s+/, ''))}</div>`);
    } else {
      para.push(t);
    }
  }
  flush();

  const ref = esc(bail?.reference_bail || `BAIL-${bail?.id ?? ''}`);
  const locataire = esc([bail?.commercant_prenom, bail?.commercant_nom].filter(Boolean).join(' ') || `Commerçant #${bail?.commercant_id ?? ''}`);
  const adminSigner = esc([bail?.admin_signature_prenom, bail?.admin_signature_nom].filter(Boolean).join(' ') || 'Super-Admin');
  const adminSignature = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(bail?.signature_admin || '')
    ? `<img src="${esc(bail.signature_admin)}" alt="Signature du Super-Admin" class="signature-image" />`
    : '<div class="signature-empty">Signature en attente</div>';
  const merchantSignature = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(bail?.signature_commercant || '')
    ? `<img src="${esc(bail.signature_commercant)}" alt="Signature du commerçant" class="signature-image" />`
    : '<div class="signature-empty">Signature en attente</div>';
  const localNom = esc(bail?.local_nom || `Local #${bail?.local_id ?? ''}`);
  const arr = esc(bail?.arrondissement_nom || (bail?.arrondissement_id ? `Arrondissement n°${bail.arrondissement_id}` : 'Commune de Libreville'));

  const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/><title>Contrat - ${ref}</title>
  <style>
    @page { size: A4 portrait; margin: 20mm; }
    body { font-family: "Times New Roman", Times, serif; font-size: 12pt; line-height: 1.5; color: #111827; margin: 0; }
    .banner { display: flex; justify-content: space-between; border-bottom: 1.5pt solid #1f2937; padding-bottom: 10pt; margin-bottom: 14pt; }
    .inst-title { font-size: 14pt; font-weight: 700; text-transform: uppercase; margin-bottom: 3pt; }
    .meta { border: 1pt solid #374151; padding: 6pt 10pt; font-size: 12pt; background: #f9fafb; min-width: 56mm; }
    .grid { width: 100%; border-collapse: collapse; margin-bottom: 14pt; font-size: 12pt; }
    .grid td { border: 0.75pt solid #9ca3af; padding: 5pt 8pt; vertical-align: top; }
    .title-14 { font-size: 14pt; font-weight: 700; margin: 14pt 0 6pt; border-bottom: 0.75pt solid #d1d5db; padding-bottom: 2pt; page-break-after: avoid; }
    .sub-12 { font-size: 12pt; font-weight: 700; margin: 9pt 0 4pt; page-break-after: avoid; }
    .body { font-size: 12pt; text-align: justify; margin: 0 0 8pt; }
    .bullet-12 { font-size: 12pt; text-align: justify; margin: 0 0 5pt 12pt; }
    .sigs { margin-top: 22pt; padding-top: 10pt; border-top: 1pt solid #374151; display: flex; justify-content: space-between; gap: 20pt; font-size: 12pt; page-break-inside: avoid; }
    .sig-col { width: 48%; }
    .sig-head { font-weight: 700; text-decoration: underline; margin-bottom: 8pt; }
    .signature-image { display:block; max-height:54pt; max-width:190pt; margin:4pt 0; }
    .signature-empty { height:54pt; padding-top:24pt; color:#6b7280; font-style:italic; }
    .sig-line { border-top: 0.75pt solid #4b5563; padding-top: 4pt; }
  </style></head><body>
    <div class="banner">
      <div><div class="inst-title">République Gabonaise</div><div>${arr}</div><div>Service des Domaines &amp; Locaux Municipaux</div></div>
      <div class="meta"><div><strong>Réf. :</strong> ${ref}</div><div><strong>Modèle :</strong> ${esc(templateTitle || 'Bail Commercial')}</div></div>
    </div>
    <table class="grid"><tr>
      <td><strong>Attributaire</strong><br/>${locataire}</td>
      <td><strong>Local Municipal</strong><br/>${localNom}</td>
      <td><strong>Loyer Mensuel</strong><br/>${esc(bail?.loyer_mensuel ?? '—')} FCFA</td>
    </tr></table>
    ${blocks.join('\n')}
    <div class="sigs">
      <div class="sig-col"><div class="sig-head">Pour le Super-Admin — Bailleur</div>${adminSignature}<div class="sig-line">${adminSigner}<br/>Super-Admin</div></div>
      <div class="sig-col"><div class="sig-head">Pour le commerçant — Preneur</div>${merchantSignature}<div class="sig-line">${locataire}<br/>Commerçant</div></div>
    </div>
    <script>window.addEventListener('load', () => setTimeout(() => { window.focus(); window.print(); }, 200));</script>
  </body></html>`;

  const win = window.open('', '_blank', 'width=900,height=720');
  if (!win) return alert('Autorisez les fenêtres pop-up pour exporter le PDF.');
  win.document.open();
  win.document.write(html);
  win.document.close();
}

export default function BauxManagement({ user }) {
  const [subView, setSubView] = useState('attributions');
  const [baux, setBaux] = useState([]);
  const [demandesLocaux, setDemandesLocaux] = useState([]);
  const [erreurDemandes, setErreurDemandes] = useState('');
  const [tousLocaux, setTousLocaux] = useState([]);
  const [commercants, setCommercants] = useState([]);
  const [locauxDisponibles, setLocauxDisponibles] = useState([]);
  const [locauxAttribues, setLocauxAttribues] = useState([]);
  const [contratsTypes, setContratsTypes] = useState([]);

  const [filterLocalId, setFilterLocalId] = useState('ALL');
  const [filterStatut, setFilterStatut] = useState('ALL');

  const [showBailModal, setShowBailModal] = useState(false);
  const [editingDatesBail, setEditingDatesBail] = useState(null);
  const [datesForm, setDatesForm] = useState({ date_debut: '', date_fin: '' });

  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [templateForm, setTemplateForm] = useState({
    id: null, titre: '', type_local: 'TOUS', duree_mois_defaut: 12, preavis_mois: 3, contenu_template: DEFAULT_BAIL_TEMPLATE
  });
  const [contractPreviewBail, setContractPreviewBail] = useState(null);
  const [showAdminSignPad, setShowAdminSignPad] = useState(false);
  const [isDrawingSignature, setIsDrawingSignature] = useState(false);
  const [savingAdminSignature, setSavingAdminSignature] = useState(false);
  const [terminationBail, setTerminationBail] = useState(null);
  const [terminationReason, setTerminationReason] = useState('');
  const adminSignCanvasRef = useRef(null);

  const userRole = user?.role || user?.type_entite;
  const isSuperAdmin = userRole === 'SUPER_ADMIN' || user?.email === 'superadmin@mairie.ga';
  const isMunicipalAgent = String(userRole || '').toUpperCase() === 'AGENT_MUNICIPAL';
  const canManageDraft = isSuperAdmin || isMunicipalAgent;
  const canCreateBail = canManageDraft;

  const today = new Date().toISOString().split('T')[0];
  const [bailForm, setBailForm] = useState({
    demande_local_id: '', commercant_id: '', local_id: '', date_debut: today, date_fin: addMonths(today, 12), loyer_mensuel: ''
  });
  const demandesApprouvees = demandesLocaux.filter((demande) =>
    demande.statut === 'APPROUVEE' && !demande.bail_id
  );

  const fetchAllData = useCallback(async () => {
    try {
      const usersRequest = isSuperAdmin
        ? apiFetch('http://localhost:5000/api/v1/utilisateurs', { headers: JSON_HEADERS })
        : Promise.resolve(null);
      const [rBaux, rUsers, rLocaux, rContrats, rDemandes] = await Promise.all([
        apiFetch('http://localhost:5000/api/v1/baux', { headers: JSON_HEADERS }),
        usersRequest,
        apiFetch('http://localhost:5000/api/v1/locaux', { headers: JSON_HEADERS }),
        apiFetch('http://localhost:5000/api/v1/baux/contrats-types', { headers: JSON_HEADERS }).catch(() => null),
        apiFetch('http://localhost:5000/api/v1/commercant/demandes-locaux', { headers: JSON_HEADERS }).catch(() => null)
      ]);
      const [dBaux, dLocaux] = await Promise.all([rBaux.json(), rLocaux.json()]);
      const dUsers = rUsers?.ok ? await rUsers.json() : null;

      if (dBaux.success) setBaux(dBaux.data || dBaux.baux || []);
      if (rDemandes?.ok) {
        const dDemandes = await rDemandes.json();
        if (dDemandes.success) {
          const demandes = dDemandes.data || [];
          setDemandesLocaux(demandes);
          if (!isSuperAdmin) {
            setCommercants(demandes.map((demande) => ({
              id: demande.commercant_id,
              nom: demande.commercant_nom,
              prenom: demande.commercant_prenom,
              email: demande.commercant_email,
              type_entite: 'COMMERCANT'
            })));
          }
          setErreurDemandes('');
        } else {
          setErreurDemandes(dDemandes.message || 'Impossible de charger les demandes de local.');
        }
      } else {
        setErreurDemandes('Impossible de charger les demandes de local. Vérifiez la migration et l’accès administrateur.');
      }
      const uList = dUsers?.data || dUsers;
      if (Array.isArray(uList)) setCommercants(uList.filter((u) => (u.role || u.type_entite) === 'COMMERCANT'));

      const lList = dLocaux.data || dLocaux;
      if (Array.isArray(lList)) {
        setTousLocaux(lList);
        setLocauxDisponibles(lList.filter((l) => l.statut === 'DISPONIBLE'));
        setLocauxAttribues(lList.filter((l) => l.statut !== 'DISPONIBLE'));
      }

      if (rContrats?.ok) {
        const dContrats = await rContrats.json();
        const tpls = dContrats.data || [];
        setContratsTypes(tpls);
        if (tpls.length > 0 && !templateForm.id) {
          setSelectedTemplateId(String(tpls[0].id));
          setTemplateForm({
            id: tpls[0].id,
            titre: tpls[0].titre,
            type_local: tpls[0].type_local || 'TOUS',
            duree_mois_defaut: tpls[0].duree_mois_defaut || 12,
            preavis_mois: tpls[0].preavis_mois || 3,
            contenu_template: tpls[0].contenu_template || DEFAULT_BAIL_TEMPLATE
          });
        }
      }
    } catch (e) {
      console.error('Erreur chargement baux :', e);
    }
  }, [isSuperAdmin, templateForm.id]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => fetchAllData(), 0);
    return () => window.clearTimeout(timeoutId);
  }, [fetchAllData]);

  useEffect(() => {
    if (!showAdminSignPad || !adminSignCanvasRef.current) return;
    const canvas = adminSignCanvasRef.current;
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = '#0f172a';
    context.lineWidth = 2.5;
    context.lineCap = 'round';
    context.lineJoin = 'round';
  }, [showAdminSignPad]);

  const handleCreateBail = async (e) => {
    e.preventDefault();
    const rent = Number(bailForm.loyer_mensuel);
    if (bailForm.loyer_mensuel === '' || !Number.isFinite(rent) || rent < 0) {
      alert('❌ Le loyer mensuel doit être défini sur la fiche du local avant la création du bail.');
      return;
    }
    const commercantPrecedent = baux.some((bail) =>
      Number(bail.commercant_id) === Number(bailForm.commercant_id) &&
      bail.statut === 'RESILIE'
    );
    if (commercantPrecedent) {
      const commercant = commercants.find((item) => Number(item.id) === Number(bailForm.commercant_id));
      const nomCommercant = [commercant?.prenom, commercant?.nom].filter(Boolean).join(' ') || 'ce commerçant';
      const confirmation = window.confirm(
        `Souhaitez-vous vraiment signer un nouveau contrat de bail avec ${nomCommercant} ?`
      );
      if (!confirmation) return;
    }

    const res = await apiFetch('http://localhost:5000/api/v1/baux', {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify({
        demande_local_id: bailForm.demande_local_id,
        commercant_id: bailForm.commercant_id,
        local_id: bailForm.local_id,
        date_debut: bailForm.date_debut,
        date_fin: bailForm.date_fin,
        contrat_titre: templateForm.titre || 'Bail Commercial Municipal',
        contrat_contenu: templateForm.contenu_template || DEFAULT_BAIL_TEMPLATE
      })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      alert(`✅ ${data.message}`);
      setShowBailModal(false);
      const d0 = new Date().toISOString().split('T')[0];
      setBailForm({ demande_local_id: '', commercant_id: '', local_id: '', date_debut: d0, date_fin: addMonths(d0, 12), loyer_mensuel: '' });
      fetchAllData();
    } else alert(`❌ ${data.message || 'Erreur création bail'}`);
  };

  const openBailForDemande = (demande) => {
    const local = locauxDisponibles.find((item) => Number(item.id) === Number(demande.local_id));
    if (!local) {
      alert('Le local demandé n’est plus disponible. Actualisez les données ou demandez au commerçant de choisir un autre local.');
      return;
    }

    const dateDebut = new Date().toISOString().split('T')[0];
    setBailForm({
      demande_local_id: String(demande.id),
      commercant_id: String(demande.commercant_id),
      local_id: String(demande.local_id),
      date_debut: dateDebut,
      date_fin: addMonths(dateDebut, templateForm.duree_mois_defaut || 12),
      loyer_mensuel: local.loyer ?? ''
    });
    setShowBailModal(true);
  };

  const handleDemandeDecision = async (demande, statut) => {
    let motif_decision = '';
    if (statut === 'REFUSEE') {
      motif_decision = window.prompt('Indiquez le motif précis du refus :')?.trim() || '';
      if (!motif_decision) return;
    }
    try {
      const response = await apiFetch(`http://localhost:5000/api/v1/commercant/demandes-locaux/${demande.id}/decision`, {
        method: 'PUT',
        headers: JSON_HEADERS,
        body: JSON.stringify({ statut, motif_decision })
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        alert(`❌ ${data.message || 'Impossible de traiter cette demande.'}`);
        return;
      }
      alert(`✅ ${data.message}`);
      await fetchAllData();
    } catch (error) {
      console.error('Erreur réseau lors du traitement de la demande :', error);
      alert('❌ Erreur de connexion lors du traitement de la demande.');
    }
  };

  const handleSaveDates = async (e) => {
    e.preventDefault();
    if (!editingDatesBail) return;
    const res = await apiFetch(`http://localhost:5000/api/v1/baux/${editingDatesBail.id}/dates`, {
      method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify(datesForm)
    });
    const data = await res.json();
    if (res.ok && (data.success ?? true)) {
      alert('✅ Dates du bail mises à jour.');
      setEditingDatesBail(null);
      fetchAllData();
    } else alert(`❌ ${data.message || 'Erreur mise à jour des dates'}`);
  };

  const handleChangeStatut = async (id, statut, motif_resiliation) => {
    const res = await apiFetch(`http://localhost:5000/api/v1/baux/${id}/statut`, {
      method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify({ statut, motif_resiliation })
    });
    const data = await res.json();
    if (res.ok) {
      alert(`✅ ${data.message}`);
      setTerminationBail(null);
      setTerminationReason('');
      fetchAllData();
    } else {
      alert(`❌ ${data.message || 'Erreur lors de la résiliation du bail.'}`);
    }
  };

  const requestTermination = (bail) => {
    const confirmed = window.confirm(
      `Alerte : la résiliation du contrat ${bail.reference_bail} mettra fin à cette attribution. Cette action est irréversible et une nouvelle attribution nécessitera un nouveau bail signé par les deux parties.\n\nVoulez-vous continuer ?`
    );
    if (!confirmed) return;
    setTerminationBail(bail);
    setTerminationReason('');
  };

  const submitTermination = (event) => {
    event.preventDefault();
    if (!terminationBail) return;
    handleChangeStatut(terminationBail.id, 'RESILIE', terminationReason);
  };

  const getSignatureCoords = (event) => {
    const canvas = adminSignCanvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const point = event.touches?.[0];
    const clientX = point ? point.clientX : event.clientX;
    const clientY = point ? point.clientY : event.clientY;
    return {
      x: ((clientX - rect.left) * canvas.width) / rect.width,
      y: ((clientY - rect.top) * canvas.height) / rect.height
    };
  };

  const startAdminSignature = (event) => {
    event.preventDefault();
    const { x, y } = getSignatureCoords(event);
    const context = adminSignCanvasRef.current.getContext('2d');
    context.beginPath();
    context.moveTo(x, y);
    setIsDrawingSignature(true);
  };

  const drawAdminSignature = (event) => {
    if (!isDrawingSignature) return;
    event.preventDefault();
    const { x, y } = getSignatureCoords(event);
    const context = adminSignCanvasRef.current.getContext('2d');
    context.lineTo(x, y);
    context.stroke();
  };

  const stopAdminSignature = () => setIsDrawingSignature(false);

  const clearAdminSignature = () => {
    const canvas = adminSignCanvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
  };

  const saveAdminSignature = async () => {
    if (!contractPreviewBail || !adminSignCanvasRef.current) return;
    const pixels = adminSignCanvasRef.current.getContext('2d').getImageData(
      0,
      0,
      adminSignCanvasRef.current.width,
      adminSignCanvasRef.current.height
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
    setSavingAdminSignature(true);
    try {
      const signature = adminSignCanvasRef.current.toDataURL('image/png');
      const response = await apiFetch(
        `http://localhost:5000/api/v1/commercant/baux/${contractPreviewBail.id}/signature`,
        { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify({ signature }) }
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Erreur lors de la signature du contrat.');
      setContractPreviewBail((current) => ({
        ...current,
        ...data.bail,
        admin_signature_nom: user?.nom,
        admin_signature_prenom: user?.prenom
      }));
      setShowAdminSignPad(false);
      await fetchAllData();
      alert(`✅ ${data.message}`);
    } catch (error) {
      alert(`❌ ${error.message || 'Erreur de connexion avec le serveur.'}`);
    } finally {
      setSavingAdminSignature(false);
    }
  };

  const handleDeleteBail = async (id, reference) => {
    if (!window.confirm(`Supprimer définitivement le bail ${reference || `#${id}`} ?`)) return;
    const res = await apiFetch(`http://localhost:5000/api/v1/baux/${id}`, { method: 'DELETE', headers: JSON_HEADERS });
    const data = await res.json();
    if (res.ok && (data.success ?? true)) {
      alert('✅ Bail supprimé avec succès.');
      fetchAllData();
    } else alert(`❌ ${data.message || 'Erreur suppression bail'}`);
  };

  const handleSelectTemplate = (idStr) => {
    setSelectedTemplateId(idStr);
    if (idStr === 'NEW') {
      return setTemplateForm({
        id: null, titre: '', type_local: 'TOUS', duree_mois_defaut: 12, preavis_mois: 3, contenu_template: DEFAULT_BAIL_TEMPLATE
      });
    }
    const found = contratsTypes.find((t) => String(t.id) === String(idStr));
    if (found) {
      setTemplateForm({
        id: found.id, titre: found.titre, type_local: found.type_local || 'TOUS',
        duree_mois_defaut: found.duree_mois_defaut || 12, preavis_mois: found.preavis_mois || 3,
        contenu_template: found.contenu_template || DEFAULT_BAIL_TEMPLATE
      });
    }
  };

  const handleSaveTemplate = async (e) => {
    e.preventDefault();
    const isUpd = Boolean(templateForm.id);
    const url = isUpd
      ? `http://localhost:5000/api/v1/baux/contrats-types/${templateForm.id}`
      : 'http://localhost:5000/api/v1/baux/contrats-types';
    const res = await apiFetch(url, { method: isUpd ? 'PUT' : 'POST', headers: JSON_HEADERS, body: JSON.stringify(templateForm) });
    const data = await res.json();
    if (res.ok && (data.success ?? true)) {
      alert(isUpd ? '✅ Modèle mis à jour.' : '✅ Nouveau modèle enregistré.');
      await fetchAllData();
      if (data.data?.id) {
        setSelectedTemplateId(String(data.data.id));
        setTemplateForm((p) => ({ ...p, id: data.data.id }));
      }
    } else alert(`❌ ${data.message || 'Erreur sauvegarde modèle'}`);
  };

  const renderFilledContract = (bail) => {
    if (!bail) return '';
    const map = {
      '{{reference_bail}}': bail.reference_bail || `BAIL-${bail.id}`,
      '{{commercant_nom_complet}}': [bail.commercant_prenom, bail.commercant_nom].filter(Boolean).join(' ') || `Commerçant #${bail.commercant_id}`,
      '{{commercant_email}}': bail.commercant_email || '—',
      '{{commercant_telephone}}': bail.commercant_telephone || '—',
      '{{local_nom}}': bail.local_nom || `Local #${bail.local_id}`,
      '{{local_id}}': bail.local_id ?? '—',
      '{{arrondissement}}': bail.arrondissement_nom || (bail.arrondissement_id ? `Arr. ${bail.arrondissement_id}` : '—'),
      '{{date_debut}}': toDateDisplay(bail.date_debut),
      '{{date_fin}}': toDateDisplay(bail.date_fin),
      '{{loyer_mensuel}}': bail.loyer_mensuel ?? '—',
      '{{date_edition}}': toDateDisplay(bail.created_at)
    };
    let out = bail.contrat_contenu || templateForm.contenu_template || DEFAULT_BAIL_TEMPLATE;
    for (const [k, v] of Object.entries(map)) out = out.split(k).join(String(v));
    return out;
  };

  const bauxActifs = useMemo(() => baux.filter((b) => b.statut === 'ACTIF'), [baux]);

  const historiqueParLocal = useMemo(() => {
    const map = new Map();
    baux
      .filter((b) => (filterLocalId === 'ALL' || String(b.local_id) === String(filterLocalId)) && (filterStatut === 'ALL' || b.statut === filterStatut))
      .forEach((b) => {
        const key = b.local_id ?? `b-${b.id}`;
        if (!map.has(key)) {
          map.set(key, {
            local_id: b.local_id,
            local_nom: b.local_nom || `Local #${b.local_id}`,
            arrondissement: b.arrondissement_nom || (b.arrondissement_id ? `Arr. ${b.arrondissement_id}` : '—'),
            baux: []
          });
        }
        map.get(key).baux.push(b);
      });
    return Array.from(map.values());
  }, [baux, filterLocalId, filterStatut]);

  return (
    <div className="space-y-6 text-white">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Dossiers Administratifs (Baux & Attributions)</h2>
          <p className="text-sm text-slate-400 mt-1">
            {isSuperAdmin ? 'Gestion et validation globale des contrats de bail de la commune' : `Gestion des attributions — Arrondissement ${user?.arrondissement_id}`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowBailModal(true)}
          disabled={demandesApprouvees.length === 0}
          title={demandesApprouvees.length === 0 ? 'Aucune demande approuvée disponible' : ''}
          className="bg-amber-500 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40 text-slate-950 px-4 py-2.5 rounded-xl text-sm font-semibold transition flex items-center gap-2 shadow-lg shadow-amber-500/20"
        >
          <Plus className="w-4 h-4" /><span>Attribuer un Local (Nouveau Bail)</span>
        </button>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-3">
        {[
          { id: 'attributions', label: `Attributions & Dates (${baux.length})`, Icon: FileCheck2 },
          { id: 'demandes', label: `Demandes de locaux (${demandesLocaux.filter((d) => d.statut === 'EN_ATTENTE').length})`, Icon: Store },
          { id: 'historique', label: 'Historique des Locataires', Icon: History },
          { id: 'contrats', label: 'Édition des Contrats Types', Icon: FileSignature }
        ].map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubView(id)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition ${
              subView === id ? 'bg-amber-500 text-slate-950' : 'bg-slate-900 text-slate-300 border border-slate-800 hover:bg-slate-800'
            }`}
          >
            <Icon className="w-4 h-4" /><span>{label}</span>
          </button>
        ))}
      </div>

      {subView === 'demandes' && (
        <div className="space-y-4">
          {erreurDemandes && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">{erreurDemandes}</p>}
          {demandesLocaux.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 text-sm text-slate-400">
              Aucune demande de local n’a été envoyée.
            </div>
          ) : demandesLocaux.map((demande) => {
            const name = [demande.commercant_prenom, demande.commercant_nom].filter(Boolean).join(' ') || `Commerçant #${demande.commercant_id}`;
            const statusClass = demande.statut === 'APPROUVEE'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              : demande.statut === 'REFUSEE'
                ? 'border-red-500/30 bg-red-500/10 text-red-300'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-300';
            return (
              <article key={demande.id} className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-white">{name}</h3>
                    <p className="text-xs text-slate-400">{demande.reference}</p>
                    <p className="text-xs text-slate-400">{demande.commercant_email}{demande.commercant_enseigne ? ` · ${demande.commercant_enseigne}` : ''}</p>
                  </div>
                  <span className={`rounded-full border px-3 py-1 text-[11px] font-bold ${statusClass}`}>{demande.statut.replace('_', ' ')}</span>
                </div>
                <div className="grid gap-3 text-sm md:grid-cols-2">
                  <p className="text-slate-300"><span className="text-slate-500">Local demandé :</span> {demande.local_nom} · {demande.arrondissement_nom || `Arr. ${demande.arrondissement_id}`}</p>
                  <p className="text-slate-300"><span className="text-slate-500">Activité :</span> {demande.categorie_activite_label ? `${demande.categorie_activite_label} — ` : ''}{demande.activite}</p>
                </div>
                <p className="whitespace-pre-wrap rounded-xl bg-slate-950/60 p-4 text-sm text-slate-300">{demande.motivation}</p>
                {demande.motif_decision && <p className="text-sm text-red-300">Motif du refus : {demande.motif_decision}</p>}
                {demande.bail_id && <p className="text-xs text-emerald-300">Un bail a été créé à partir de cette demande.</p>}
                {demande.statut === 'APPROUVEE' && !demande.bail_id && canCreateBail && (
                  <div className="flex justify-end border-t border-slate-800 pt-3">
                    <button
                      type="button"
                      onClick={() => openBailForDemande(demande)}
                      className="rounded-xl bg-amber-500 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-amber-400"
                    >
                      Préparer le nouveau contrat de bail
                    </button>
                  </div>
                )}
                {demande.statut === 'EN_ATTENTE' && isSuperAdmin && (
                  <div className="flex flex-wrap justify-end gap-2 border-t border-slate-800 pt-3">
                    <button type="button" onClick={() => handleDemandeDecision(demande, 'REFUSEE')} className="rounded-xl border border-red-500/30 px-4 py-2 text-sm font-semibold text-red-300 hover:bg-red-500/10">Refuser</button>
                    <button type="button" onClick={() => handleDemandeDecision(demande, 'APPROUVEE')} className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-emerald-400">Approuver la demande</button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {subView === 'attributions' && (
        <>
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2">
                <Store className="w-4 h-4 text-amber-400" />
                <h3 className="text-sm font-bold uppercase tracking-wider text-slate-200">
                  Locaux Attribués ou réservés ({bauxActifs.length} actif{bauxActifs.length > 1 ? 's' : ''} • {locauxAttribues.length} indisponible{locauxAttribues.length > 1 ? 's' : ''})
                </h3>
              </div>
              <span className="text-xs text-slate-400">{locauxDisponibles.length} disponible{locauxDisponibles.length > 1 ? 's' : ''}</span>
            </div>
            {bauxActifs.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {bauxActifs.map((bail) => {
                  const nomC = [bail.commercant_prenom, bail.commercant_nom].filter(Boolean).join(' ') || `Commerçant #${bail.commercant_id}`;
                  return (
                    <div key={bail.id} className="bg-slate-800/60 border border-slate-700/70 rounded-xl p-3.5 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-sm font-bold text-white truncate">
                          <Building2 className="w-4 h-4 text-amber-400 flex-shrink-0" />
                          <span className="truncate">{bail.local_nom || `Local #${bail.local_id}`}</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-emerald-400 font-medium mt-1 truncate">
                          <UserCheck className="w-3.5 h-3.5 flex-shrink-0" />
                          <span className="truncate">{nomC}</span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1">
                          {bail.arrondissement_nom || (bail.arrondissement_id ? `Arr. ${bail.arrondissement_id}` : '')} • {bail.reference_bail}
                        </p>
                      </div>
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">Attribué</span>
                    </div>
                  );
                })}
              </div>
            ) : <p className="text-xs text-slate-400">Aucun local attribué avec un bail actif pour le moment.</p>}
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-800/70 text-slate-400 text-xs uppercase tracking-wider border-b border-slate-800">
                    <th className="p-4">Référence</th>
                    <th className="p-4">Attributaire</th>
                    <th className="p-4">Local Municipal</th>
                    <th className="p-4">Loyer</th>
                    <th className="p-4">Début</th>
                    <th className="p-4">Fin de bail</th>
                    <th className="p-4">Statut</th>
                    {canManageDraft && <th className="p-4 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 text-sm">
                  {baux.length > 0 ? baux.map((b) => {
                    const nomC = [b.commercant_prenom, b.commercant_nom].filter(Boolean).join(' ');
                    return (
                      <tr key={b.id} className="hover:bg-slate-800/40 transition">
                        <td className="p-4 font-mono text-xs text-amber-400 font-bold">{b.reference_bail}</td>
                        <td className="p-4">
                          <p className="font-semibold text-white">{nomC || (b.commercant_id ? `Commerçant #${b.commercant_id}` : '—')}</p>
                          <p className="text-xs text-slate-400">{b.commercant_email || ''}</p>
                        </td>
                        <td className="p-4">
                          <p className="font-medium text-white flex items-center gap-1.5">
                            <Building2 className="w-3.5 h-3.5 text-amber-500" />{b.local_nom || (b.local_id ? `Local #${b.local_id}` : '—')}
                          </p>
                          <p className="text-xs text-slate-400">{b.arrondissement_nom || (b.arrondissement_id ? `Arr. ${b.arrondissement_id}` : 'Arr. —')}</p>
                        </td>
                        <td className="p-4 font-semibold text-emerald-400">{b.loyer_mensuel}</td>
                        <td className="p-4 text-xs text-slate-300"><span className="inline-flex items-center gap-1"><Calendar className="w-3.5 h-3.5 text-slate-400" />{toDateDisplay(b.date_debut)}</span></td>
                        <td className="p-4 text-xs text-slate-300"><span className="inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5 text-amber-400" />{toDateDisplay(b.date_fin)}</span></td>
                        <td className="p-4">
                          <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
                            b.statut === 'ACTIF' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                            : b.statut === 'EN_ATTENTE' ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                            : 'bg-red-500/10 text-red-400 border border-red-500/20'
                          }`}>{b.statut}</span>
                          {b.statut === 'EN_ATTENTE' && (
                            <p className="mt-1 max-w-36 text-[10px] text-slate-400">
                              Admin : {b.signature_admin ? 'signé' : 'à signer'} · Commerçant : {b.signature_commercant ? 'signé' : 'à signer'}
                            </p>
                          )}
                          {b.statut === 'RESILIE' && b.motif_resiliation && (
                            <p className="mt-1 max-w-48 text-[10px] text-red-300" title={b.motif_resiliation}>
                              Motif : {b.motif_resiliation}
                            </p>
                          )}
                        </td>
                        {canManageDraft && (
                          <td className="p-4 text-right space-x-2 whitespace-nowrap">
                            <button type="button" disabled={Boolean(b.signature_admin || b.signature_commercant)} onClick={() => { setEditingDatesBail(b); setDatesForm({ date_debut: toDateInput(b.date_debut), date_fin: toDateInput(b.date_fin) }); }}
                              title={b.signature_admin || b.signature_commercant ? 'Les éléments du contrat signé ne peuvent pas être modifiés.' : 'Modifier les dates du bail'}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold">
                              <Edit3 className="w-3.5 h-3.5" /> Dates
                            </button>
                            {isSuperAdmin && <button type="button" onClick={() => setContractPreviewBail(b)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-semibold">
                              <FileSignature className="w-3.5 h-3.5" /> {b.signature_admin ? 'Contrat signé' : 'Signer le contrat'}
                            </button>}
                            {isSuperAdmin && b.statut === 'ACTIF' && (
                              <button type="button" onClick={() => requestTermination(b)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold">
                                <XCircle className="w-3.5 h-3.5" /> Résilier
                              </button>
                            )}
                            {canManageDraft && b.statut === 'EN_ATTENTE' && !b.signature_admin && !b.signature_commercant && (
                              <button type="button" onClick={() => handleDeleteBail(b.id, b.reference_bail)} aria-label="Supprimer le brouillon de bail" title="Supprimer le brouillon non signé" className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-400 border border-red-500/30 text-xs font-semibold">
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  }) : (
                    <tr><td colSpan={canManageDraft ? 8 : 7} className="p-10 text-center text-slate-400">
                      <FileCheck2 className="w-10 h-10 mx-auto mb-2 text-slate-600" />
                      <p className="text-sm font-medium">Aucun contrat de bail enregistré pour le moment.</p>
                    </td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {subView === 'historique' && (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center gap-4">
            <div>
              <label htmlFor="hist-local" className="block text-[11px] uppercase text-slate-400 mb-1">Filtrer par local</label>
              <select id="hist-local" value={filterLocalId} onChange={(e) => setFilterLocalId(e.target.value)} className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white">
                <option value="ALL">Tous les locaux</option>
                {tousLocaux.map((l) => <option key={l.id} value={l.id}>{l.nom}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="hist-statut" className="block text-[11px] uppercase text-slate-400 mb-1">Statut</label>
              <select id="hist-statut" value={filterStatut} onChange={(e) => setFilterStatut(e.target.value)} className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white">
                <option value="ALL">Tous les statuts</option>
                <option value="ACTIF">ACTIF</option>
                <option value="RESILIE">RESILIE</option>
                <option value="EN_ATTENTE">EN_ATTENTE</option>
              </select>
            </div>
          </div>

          {historiqueParLocal.length > 0 ? historiqueParLocal.map((grp) => (
            <div key={grp.local_id} className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-amber-400" />
                  <h3 className="font-bold text-white">{grp.local_nom}</h3>
                  <span className="text-xs text-slate-400">• {grp.arrondissement}</span>
                </div>
                <span className="text-xs text-slate-400">{grp.baux.length} bail{grp.baux.length > 1 ? 'x' : ''}</span>
              </div>
              <div className="divide-y divide-slate-800/70">
                {grp.baux.map((item) => {
                  const loc = [item.commercant_prenom, item.commercant_nom].filter(Boolean).join(' ') || `Commerçant #${item.commercant_id}`;
                  return (
                    <div key={item.id} className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-sm">
                      <div>
                        <p className="font-semibold text-white">{loc}</p>
                        <p className="text-xs text-slate-400">Réf. <span className="font-mono text-amber-400">{item.reference_bail}</span>{item.commercant_email ? ` • ${item.commercant_email}` : ''}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs">
                        <span className="text-slate-300 bg-slate-800 px-3 py-1 rounded-lg">Du <strong>{toDateDisplay(item.date_debut)}</strong> au <strong>{toDateDisplay(item.date_fin)}</strong></span>
                        <span className="text-emerald-400 font-semibold">{item.loyer_mensuel}</span>
                        <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
                          item.statut === 'ACTIF' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                          : item.statut === 'EN_ATTENTE' ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                          : 'bg-red-500/10 text-red-400 border border-red-500/20'
                        }`}>{item.statut}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )) : <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center text-slate-400 text-sm">Aucun historique de locataire.</div>}
        </div>
      )}

      {subView === 'contrats' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handleSaveTemplate} className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-white">Éditeur de Contrat Type</h3>
                <p className="text-xs text-slate-400">Personnalisez le modèle de bail municipal utilisé pour générer les contrats.</p>
              </div>
              <select value={selectedTemplateId} onChange={(e) => handleSelectTemplate(e.target.value)} className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white">
                {contratsTypes.map((t) => <option key={t.id} value={t.id}>{t.titre}</option>)}
                <option value="NEW">+ Nouveau modèle de contrat</option>
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label htmlFor="tpl-titre" className="block text-xs text-slate-400 uppercase mb-1">Titre du contrat type</label>
                <input id="tpl-titre" type="text" required value={templateForm.titre} onChange={(e) => setTemplateForm({ ...templateForm, titre: e.target.value })} className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white" />
              </div>
              <div>
                <label htmlFor="tpl-duree" className="block text-xs text-slate-400 uppercase mb-1">Durée par défaut (mois)</label>
                <input id="tpl-duree" type="number" min="1" value={templateForm.duree_mois_defaut} onChange={(e) => setTemplateForm({ ...templateForm, duree_mois_defaut: e.target.value })} className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white" />
              </div>
            </div>
            <div>
              <label htmlFor="tpl-contenu" className="block text-xs text-slate-400 uppercase mb-1">Corps du contrat type</label>
              <textarea id="tpl-contenu" rows="14" required value={templateForm.contenu_template} onChange={(e) => setTemplateForm({ ...templateForm, contenu_template: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded-xl p-4 text-xs font-mono text-slate-200 leading-relaxed" />
            </div>
            <div className="flex justify-end pt-2">
              <button type="submit" className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm">Enregistrer le modèle</button>
            </div>
          </form>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-3">
            <h4 className="font-bold text-white text-sm">Variables disponibles</h4>
            <p className="text-xs text-slate-400">Remplacées automatiquement lors de la génération du contrat :</p>
            <ul className="space-y-1.5 text-xs font-mono text-amber-300 bg-slate-950 border border-slate-800 rounded-xl p-4">
              {['{{reference_bail}}','{{commercant_nom_complet}}','{{commercant_email}}','{{commercant_telephone}}','{{local_nom}}','{{local_id}}','{{arrondissement}}','{{date_debut}}','{{date_fin}}','{{loyer_mensuel}}','{{date_edition}}'].map((v) => <li key={v}>{v}</li>)}
            </ul>
          </div>
        </div>
      )}

      {showBailModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-lg p-4 overflow-y-auto animate-fade-in"
          onClick={() => setShowBailModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-bail-title"
            className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-lg p-6 shadow-2xl shadow-black/80 my-8 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 mb-1">
              <h3 id="create-bail-title" className="text-lg font-bold">Établir un Contrat de Bail</h3>
              <button type="button" onClick={() => setShowBailModal(false)} aria-label="Fermer le formulaire" title="Fermer"
                className="w-9 h-9 shrink-0 rounded-xl bg-red-600/20 hover:bg-red-600 text-red-500 hover:text-white border border-red-500/40 flex items-center justify-center transition">
                <X className="w-5 h-5 stroke-[2.5]" />
              </button>
            </div>
            <p className="text-xs text-slate-400 mb-4">Seules les demandes approuvées par le Super-Admin peuvent donner lieu à un bail. Le local ne sera officiellement attribué qu’après les signatures des deux parties.</p>
            <form onSubmit={handleCreateBail} className="space-y-4">
              <div>
                <label htmlFor="bail-demande" className="block text-xs text-slate-400 uppercase mb-1">Demande approuvée</label>
                <select id="bail-demande" required value={bailForm.demande_local_id} onChange={(e) => {
                  const demande = demandesApprouvees.find((item) => String(item.id) === e.target.value);
                  const local = locauxDisponibles.find((item) => String(item.id) === String(demande?.local_id));
                  setBailForm((previous) => ({
                    ...previous,
                    demande_local_id: e.target.value,
                    commercant_id: demande?.commercant_id || '',
                    local_id: demande?.local_id || '',
                    loyer_mensuel: local?.loyer ?? previous.loyer_mensuel
                  }));
                }} className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white">
                  <option value="">-- Choisir une demande approuvée --</option>
                  {demandesApprouvees.map((demande) => (
                    <option key={demande.id} value={demande.id}>
                      {[demande.commercant_prenom, demande.commercant_nom].filter(Boolean).join(' ')} — {demande.local_nom}
                    </option>
                  ))}
                </select>
              </div>
              <p className="rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 text-sm text-slate-300">
                Commerçant : {commercants.find((item) => String(item.id) === String(bailForm.commercant_id))?.email || '—'} · Local : {tousLocaux.find((item) => String(item.id) === String(bailForm.local_id))?.nom || '—'}
              </p>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="bail-deb" className="block text-xs text-slate-400 uppercase mb-1">Date de début</label>
                  <input id="bail-deb" type="date" required value={bailForm.date_debut} onChange={(e) => setBailForm((p) => ({ ...p, date_debut: e.target.value, date_fin: p.date_fin || addMonths(e.target.value, templateForm.duree_mois_defaut || 12) }))} className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white" />
                </div>
                <div>
                  <label htmlFor="bail-fin" className="block text-xs text-slate-400 uppercase mb-1">Date de fin</label>
                  <input id="bail-fin" type="date" value={bailForm.date_fin} onChange={(e) => setBailForm({ ...bailForm, date_fin: e.target.value })} className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white" />
                </div>
              </div>
              <div>
                <label htmlFor="bail-loy" className="block text-xs text-slate-400 uppercase mb-1">Loyer Mensuel</label>
                <input id="bail-loy" type="text" required readOnly value={bailForm.loyer_mensuel} aria-describedby="bail-loy-help" className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-slate-400 cursor-not-allowed" />
                <p id="bail-loy-help" className="text-xs text-slate-500 mt-1">Montant fixé selon le loyer enregistré pour ce local.</p>
              </div>
              <div className="flex justify-end gap-3 pt-4 border-t border-slate-800">
                <button type="button" onClick={() => setShowBailModal(false)} className="px-4 py-2 rounded-xl bg-slate-800 text-sm">Annuler</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-amber-500 text-slate-950 font-semibold text-sm">Créer le contrat</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editingDatesBail && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-lg p-4 overflow-y-auto animate-fade-in"
          onClick={() => setEditingDatesBail(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-bail-dates-title"
            className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-md p-6 shadow-2xl shadow-black/80 my-8 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 mb-1">
              <h3 id="edit-bail-dates-title" className="text-lg font-bold">Dates du Bail — {editingDatesBail.reference_bail}</h3>
              <button type="button" onClick={() => setEditingDatesBail(null)} aria-label="Fermer le formulaire" title="Fermer"
                className="w-9 h-9 shrink-0 rounded-xl bg-red-600/20 hover:bg-red-600 text-red-500 hover:text-white border border-red-500/40 flex items-center justify-center transition">
                <X className="w-5 h-5 stroke-[2.5]" />
              </button>
            </div>
            <p className="text-xs text-slate-400 mb-4">Local : {editingDatesBail.local_nom || `#${editingDatesBail.local_id}`}</p>
            <form onSubmit={handleSaveDates} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="ed-deb" className="block text-xs text-slate-400 uppercase mb-1">Date de début</label>
                  <input id="ed-deb" type="date" required value={datesForm.date_debut} onChange={(e) => setDatesForm({ ...datesForm, date_debut: e.target.value })} className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white" />
                </div>
                <div>
                  <label htmlFor="ed-fin" className="block text-xs text-slate-400 uppercase mb-1">Date de fin</label>
                  <input id="ed-fin" type="date" value={datesForm.date_fin} onChange={(e) => setDatesForm({ ...datesForm, date_fin: e.target.value })} className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white" />
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
                <button type="button" onClick={() => setEditingDatesBail(null)} className="px-4 py-2 rounded-xl bg-slate-800 text-sm">Fermer</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-amber-500 text-slate-950 font-semibold text-sm">Enregistrer</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {terminationBail && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/85 backdrop-blur-lg p-4 overflow-y-auto"
          onClick={() => setTerminationBail(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="terminate-bail-title"
            className="w-full max-w-lg rounded-2xl border border-red-500/40 bg-slate-900 p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-5 flex items-start gap-3">
              <XCircle className="mt-0.5 h-6 w-6 flex-shrink-0 text-red-400" />
              <div>
                <h3 id="terminate-bail-title" className="text-lg font-bold text-white">Résilier {terminationBail.reference_bail}</h3>
                <p className="mt-2 text-sm text-red-200">
                  Cette action met fin au contrat et ne peut pas être annulée. Le contrat résilié restera dans l’historique ; toute nouvelle attribution exigera un nouveau bail signé par les deux parties.
                </p>
              </div>
            </div>
            <form onSubmit={submitTermination} className="space-y-4">
              <label htmlFor="termination-reason" className="block text-xs font-semibold uppercase tracking-wide text-slate-300">
                Motif précis de résiliation
              </label>
              <textarea
                id="termination-reason"
                required
                minLength={10}
                maxLength={2000}
                rows={4}
                value={terminationReason}
                onChange={(event) => setTerminationReason(event.target.value)}
                placeholder="Décrivez clairement la raison de la résiliation."
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm text-white outline-none focus:border-red-400"
              />
              <div className="flex justify-end gap-3 border-t border-slate-800 pt-4">
                <button type="button" onClick={() => setTerminationBail(null)} className="rounded-xl bg-slate-800 px-4 py-2 text-sm text-slate-200">Annuler</button>
                <button type="submit" disabled={terminationReason.trim().length < 10} className="rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50">
                  Confirmer la résiliation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {contractPreviewBail && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-lg p-4 overflow-y-auto animate-fade-in"
          onClick={() => setContractPreviewBail(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="contract-preview-title"
            className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-2xl p-6 shadow-2xl shadow-black/80 my-8 max-h-[90vh] overflow-y-auto space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 id="contract-preview-title" className="text-lg font-bold text-white">Contrat Généré — {contractPreviewBail.reference_bail}</h3>
                <p className="text-xs text-slate-400">Modèle : {contractPreviewBail.contrat_titre || templateForm.titre || 'Contrat type'}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={!contractPreviewBail.signature_admin || !contractPreviewBail.signature_commercant}
                  title={!contractPreviewBail.signature_admin || !contractPreviewBail.signature_commercant ? 'Le contrat officiel est disponible après les deux signatures.' : 'Imprimer ou enregistrer le contrat signé au format PDF'}
                  onClick={() => generateContractPdf({ bail: contractPreviewBail, templateTitle: contractPreviewBail.contrat_titre || templateForm.titre, rawText: renderFilledContract(contractPreviewBail) })}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40">
                  <Printer className="h-4 w-4" /> Imprimer / PDF signé
                </button>
                <button type="button" onClick={() => setContractPreviewBail(null)} aria-label="Fermer l’aperçu" title="Fermer"
                  className="w-9 h-9 rounded-xl bg-red-600/20 hover:bg-red-600 text-red-500 hover:text-white border border-red-500/40 flex items-center justify-center transition">
                  <X className="w-5 h-5 stroke-[2.5]" />
                </button>
              </div>
            </div>
            <pre className="bg-slate-950 border border-slate-800 rounded-xl p-5 text-xs font-mono text-slate-200 whitespace-pre-wrap leading-relaxed max-h-[60vh] overflow-y-auto">
              {renderFilledContract(contractPreviewBail)}
            </pre>
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
              <h4 className="font-bold text-white">Signatures obligatoires</h4>
              <p className="mt-2 text-xs text-slate-300">
                Super-Admin : {contractPreviewBail.signature_admin ? `signé par ${[contractPreviewBail.admin_signature_prenom, contractPreviewBail.admin_signature_nom].filter(Boolean).join(' ') || [user?.prenom, user?.nom].filter(Boolean).join(' ') || 'Super-Admin'}` : 'signature requise'}.
                {' '}Commerçant : {contractPreviewBail.signature_commercant ? 'signé' : 'signature requise'}.
              </p>
              {contractPreviewBail.signature_admin ? (
                <p className="mt-2 text-xs text-emerald-300">
                  Le contrat a été transmis au commerçant dans sa Messagerie Mairie.
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  <button
                    type="button"
                    onClick={() => setShowAdminSignPad((value) => !value)}
                    className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
                  >
                    <PenTool className="h-4 w-4" /> Signer et transmettre au commerçant
                  </button>
                  {showAdminSignPad && (
                    <div className="space-y-3 rounded-xl border border-amber-500/30 bg-slate-900 p-3">
                      <div className="flex justify-end">
                        <button type="button" onClick={clearAdminSignature} className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 text-xs text-white">
                          <Eraser className="h-3.5 w-3.5" /> Effacer
                        </button>
                      </div>
                      <canvas
                        ref={adminSignCanvasRef}
                        width={480}
                        height={150}
                        onMouseDown={startAdminSignature}
                        onMouseMove={drawAdminSignature}
                        onMouseUp={stopAdminSignature}
                        onMouseLeave={stopAdminSignature}
                        onTouchStart={startAdminSignature}
                        onTouchMove={drawAdminSignature}
                        onTouchEnd={stopAdminSignature}
                        className="h-36 w-full touch-none cursor-crosshair rounded-lg border border-slate-600 bg-white"
                      />
                      <div className="flex justify-end gap-2">
                        <button type="button" onClick={() => setShowAdminSignPad(false)} className="rounded-xl bg-slate-800 px-4 py-2 text-xs text-slate-300">Annuler</button>
                        <button type="button" disabled={savingAdminSignature} onClick={saveAdminSignature} className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 disabled:opacity-50">
                          {savingAdminSignature ? 'Enregistrement…' : 'Enregistrer la signature'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="flex justify-end pt-2 border-t border-slate-800">
              <button type="button" onClick={() => setContractPreviewBail(null)} className="px-4 py-2 rounded-xl bg-slate-800 text-sm">Fermer</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}