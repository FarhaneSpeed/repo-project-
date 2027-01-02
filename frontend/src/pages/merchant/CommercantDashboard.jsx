import communeName from '../../services/commune';
import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Store, LogOut, FileText, Bell, ChevronLeft, ChevronRight, Phone,
  Upload, CheckCircle, Edit3, Clock, Info, Images, Trash2, RefreshCw,
  Building2, Calendar, CreditCard
} from 'lucide-react';
import { apiFetch } from '../../services/api';
import MerchantDocuments from '../../components/merchant/MerchantDocuments';
import MunicipalInbox from '../../components/merchant/MunicipalInbox';
import PaymentHistory from '../../components/merchant/PaymentHistory';
import LocalDiscovery from '../../components/merchant/LocalDiscovery';

const API_BASE = 'http://localhost:5000';

const DEFAULT_SIDEBAR_WIDTH = 288;
const COLLAPSED_SIDEBAR_WIDTH = 80;
const MIN_SIDEBAR_WIDTH = 200;
const MAX_SIDEBAR_WIDTH = 440;

const buildPhotoUrl = (raw) => {
  const clean = String(raw || '').replace(/^"+|"+$/g, '').trim();
  if (!clean) return '';
  if (clean.startsWith('http://') || clean.startsWith('https://') || clean.startsWith('blob:')) {
    return clean;
  }
  const normalized = clean.replace(/\\/g, '/').replace(/^\.?\//, '');
  return `${API_BASE}/${normalized}`;
};

const formatDateFr = (value) => {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString('fr-FR');
};

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const normalizeTimeInput = (value, fallback) => {
  const match = String(value || '').trim().match(/^(\d{1,2})\s*[:h]\s*(\d{2})$/i);
  if (!match) return fallback;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return fallback;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
};

const parseBusinessHours = (value) => {
  const defaults = {
    jour_debut: 'Lundi',
    jour_fin: 'Samedi',
    heure_ouverture: '08:00',
    heure_fermeture: '18:00'
  };
  if (!value) return defaults;

  const parts = String(value).split(':');
  if (parts.length < 2) return defaults;
  const days = parts[0].split('-');
  const hours = parts.slice(1).join(':').split('-');
  return {
    jour_debut: days[0]?.trim() || defaults.jour_debut,
    jour_fin: days[1]?.trim() || defaults.jour_fin,
    heure_ouverture: normalizeTimeInput(hours[0], defaults.heure_ouverture),
    heure_fermeture: normalizeTimeInput(hours[1], defaults.heure_fermeture)
  };
};

export default function CommercantDashboard({ user: initialUser, onLogout }) {
  const [activeTab, setActiveTab] = useState(() => (
    new URLSearchParams(window.location.search).has('paiement') ? 'paiements' : 'fiche'
  ));
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
  const [documentsReturnToInbox, setDocumentsReturnToInbox] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [sidebarWidth, setSidebarWidth] = useState(DEFAULT_SIDEBAR_WIDTH);
  const [isResizing, setIsResizing] = useState(false);

  const [user, setUser] = useState(initialUser);
  const [bailActif, setBailActif] = useState(null);
  const [demandeLocal, setDemandeLocal] = useState(null);
  const [locauxPourDemande, setLocauxPourDemande] = useState([]);
  const [activitesLocal, setActivitesLocal] = useState([]);
  const [demandeForm, setDemandeForm] = useState({
    local_id: '',
    categorie_activite: '',
    activite: '',
    motivation: ''
  });
  const [complementReply, setComplementReply] = useState('');
  const [envoiDemande, setEnvoiDemande] = useState(false);
  const [erreurDemande, setErreurDemande] = useState('');
  const [messageDemande, setMessageDemande] = useState('');
  const [isEditing, setIsEditing] = useState(false);

  // Signature du commerçant
  const [showSignPad, setShowSignPad] = useState(false);
  const [isDrawing, setIsDrawing] = useState(false);
  const [savingSignature, setSavingSignature] = useState(false);
  const signCanvasRef = useRef(null);

  // État du logo / photo de présentation
  const [logoState, setLogoState] = useState({
    url: '',
    file: null,
    removed: false
  });
  const logoInputRef = useRef(null);

  // Galerie photos : { id, url, rawPath, file: File | null, isNew: boolean }
  const [photosList, setPhotosList] = useState([]);
  const [replaceIndex, setReplaceIndex] = useState(null);
  const replaceInputRef = useRef(null);

  const [ficheForm, setFicheForm] = useState({
    nom_commercial: '',
    telephone_public: '',
    jour_debut: 'Lundi',
    jour_fin: 'Samedi',
    heure_ouverture: '08:00',
    heure_fermeture: '18:00',
    description: ''
  });

  const listJours = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];

  const handleUnreadMessagesCountChange = useCallback((count) => {
    setUnreadMessagesCount(Number(count) || 0);
  }, []);

  useEffect(() => {
    let active = true;
    const fetchUnreadMessagesCount = async () => {
      try {
        const response = await apiFetch(`${API_BASE}/api/v1/commercant/messages/unread-count`);
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || 'Impossible de vérifier les messages non lus.');
        if (active) setUnreadMessagesCount(Number(data.unreadCount) || 0);
      } catch (error) {
        console.error('Erreur actualisation des messages non lus :', error);
      }
    };

    const initialLoadId = window.setTimeout(fetchUnreadMessagesCount, 0);
    const intervalId = window.setInterval(fetchUnreadMessagesCount, 20000);
    return () => {
      active = false;
      window.clearTimeout(initialLoadId);
      window.clearInterval(intervalId);
    };
  }, []);

  // Gestion du redimensionnement de la sidebar à la souris
  useEffect(() => {
    if (!isResizing) return;

    const handleMouseMove = (e) => {
      const nextWidth = Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, e.clientX));
      setSidebarWidth(nextWidth);
      if (!isSidebarOpen) {
        setIsSidebarOpen(true);
      }
    };

    const handleMouseUp = () => {
      setIsResizing(false);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing, isSidebarOpen]);

  const handleToggleSidebar = () => {
    if (!isSidebarOpen && sidebarWidth < MIN_SIDEBAR_WIDTH) {
      setSidebarWidth(DEFAULT_SIDEBAR_WIDTH);
    }
    setIsSidebarOpen((prev) => !prev);
  };

  const fetchDashboardData = async () => {
    try {
      if (!localStorage.getItem('token')) return;

      const response = await apiFetch(`${API_BASE}/api/v1/commercant/me`, {
        headers: { 'Content-Type': 'application/json' }
      });
      const data = await response.json();

      if (response.ok && data.profil) {
        setUser(data.profil);
        setBailActif(data.bailActif || null);
        setDemandeLocal(data.demandeLocal || null);

        const businessHours = parseBusinessHours(data.profil.horaires);

        setFicheForm({
          nom_commercial: data.profil.nom_commercial || '',
          telephone_public: data.profil.telephone || '',
          ...businessHours,
          description: data.profil.description || ''
        });

        setLogoState({
          url: data.profil.logo_url ? buildPhotoUrl(data.profil.logo_url) : '',
          file: null,
          removed: false
        });

        if (data.profil.photo_url) {
          let parsedUrls = [];
          try {
            const jsonParsed = JSON.parse(data.profil.photo_url);
            parsedUrls = Array.isArray(jsonParsed) ? jsonParsed : [jsonParsed];
          } catch {
            parsedUrls = String(data.profil.photo_url).includes(',')
              ? String(data.profil.photo_url).split(',').map((s) => s.trim())
              : [data.profil.photo_url];
          }

          const mapped = parsedUrls
            .map((p) => String(p).replace(/^"+|"+$/g, '').trim())
            .filter(Boolean)
            .map((rawPath, i) => ({
              id: `existing-${i}-${rawPath}`,
              url: buildPhotoUrl(rawPath),
              rawPath,
              file: null,
              isNew: false
            }));

          setPhotosList(mapped);
        } else {
          setPhotosList([]);
        }
      }
    } catch (error) {
      console.error('Erreur lors du chargement du profil :', error);
    }
  };

  useEffect(() => {
    fetchDashboardData();
  }, []);

  useEffect(() => {
    let active = true;
    const fetchLocauxDisponibles = async () => {
      try {
        const response = await apiFetch(`${API_BASE}/api/v1/commercant/demandes-locaux/locaux-disponibles`);
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || 'Impossible de charger les locaux disponibles.');
        if (active) {
          setLocauxPourDemande(data.data || []);
          setActivitesLocal(data.activites || []);
        }
      } catch (error) {
        if (active) setErreurDemande(error.message || 'Erreur au chargement des locaux disponibles.');
      }
    };
    fetchLocauxDisponibles();
    return () => {
      active = false;
    };
  }, []);

  const handleDemandeLocalSubmit = async (event) => {
    event.preventDefault();
    setEnvoiDemande(true);
    setErreurDemande('');
    setMessageDemande('');
    try {
      const response = await apiFetch(`${API_BASE}/api/v1/commercant/demandes-locaux`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(demandeForm)
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || 'Votre demande n’a pas pu être envoyée.');
      setMessageDemande(data.message);
      setDemandeForm({ local_id: '', categorie_activite: '', activite: '', motivation: '' });
      await fetchDashboardData();
    } catch (error) {
      setErreurDemande(error.message || 'Erreur lors de l’envoi de la demande.');
    } finally {
      setEnvoiDemande(false);
    }
  };

  const handleComplementReply = async (event) => {
    event.preventDefault();
    setErreurDemande('');
    setMessageDemande('');
    const form = event.currentTarget;
    const body = new FormData();
    body.append('message', complementReply);
    Array.from(form.querySelector('input[type="file"]')?.files || []).forEach((file) => body.append('files', file));
    try {
      const response = await apiFetch(`${API_BASE}/api/v1/commercant/demandes-locaux/${demandeLocal.id}/complement`, {
        method: 'POST',
        body
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || 'Votre complément n’a pas pu être envoyé.');
      setMessageDemande(data.message);
      setComplementReply('');
      form.reset();
      await fetchDashboardData();
    } catch (error) {
      setErreurDemande(error.message || 'Erreur lors de l’envoi du complément.');
    }
  };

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

  const getCanvasCoords = (e) => {
    const canvas = signCanvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) * canvas.width) / rect.width,
      y: ((clientY - rect.top) * canvas.height) / rect.height
    };
  };

  const startDrawing = (e) => {
    e.preventDefault();
    const { x, y } = getCanvasCoords(e);
    const ctx = signCanvasRef.current.getContext('2d');
    ctx.beginPath();
    ctx.moveTo(x, y);
    setIsDrawing(true);
  };

  const draw = (e) => {
    if (!isDrawing) return;
    e.preventDefault();
    const { x, y } = getCanvasCoords(e);
    const ctx = signCanvasRef.current.getContext('2d');
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const stopDrawing = () => {
    if (!isDrawing) return;
    setIsDrawing(false);
    signCanvasRef.current?.getContext('2d')?.closePath();
  };

  const clearSignaturePad = () => {
    const canvas = signCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  };

  const handleSaveCommercantSignature = async () => {
    if (!bailActif?.bail_id || !signCanvasRef.current) return;
    const dataUrl = signCanvasRef.current.toDataURL('image/png');
    setSavingSignature(true);

    try {
      const response = await apiFetch(`${API_BASE}/api/v1/commercant/baux/${bailActif.bail_id}/signature`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ signature: dataUrl })
      });

      const rawText = await response.text();
      let data = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        data = { message: rawText || `Erreur HTTP ${response.status}` };
      }

      if (response.ok) {
        alert('✅ Votre signature a été enregistrée sur le contrat de bail.');
        setShowSignPad(false);
        await fetchDashboardData();
      } else {
        alert(`❌ ${data.message || "Erreur lors de l'enregistrement de la signature"}`);
      }
    } catch (err) {
      console.error('Erreur sauvegarde signature :', err);
      alert('❌ Erreur de connexion avec le serveur.');
    } finally {
      setSavingSignature(false);
    }
  };

  const handlePrintOrDownloadContrat = () => {
    if (!bailActif) return;

    const preneurNom = escapeHtml(
      `${bailActif.commercant_prenom || user?.prenom || ''} ${bailActif.commercant_nom || user?.nom || ''}`.trim() || 'Attributaire'
    );
    const preneurTel = escapeHtml(bailActif.commercant_telephone || user?.telephone || '—');
    const preneurEmail = escapeHtml(bailActif.commercant_email || user?.email || '—');
    const localNom = escapeHtml(bailActif.local_nom || `Local #${bailActif.local_id}`);
    const localId = escapeHtml(bailActif.local_id || '');
    const referenceBail = escapeHtml(bailActif.reference_bail || '');
    const arrondissement = escapeHtml(
      bailActif.arrondissement_nom ||
      (bailActif.arrondissement_id ? `${bailActif.arrondissement_id}e Arrondissement` : 'Commune de Libreville')
    );
    const loyer = escapeHtml(bailActif.loyer_mensuel || '0');
    const dateDebut = escapeHtml(formatDateFr(bailActif.date_debut));
    const dateFin = escapeHtml(formatDateFr(bailActif.date_fin));
    const dateSignatureDoc = escapeHtml(formatDateFr(new Date()));

    const adminSignatureHtml = bailActif.signature_admin
      ? `<img src="${bailActif.signature_admin}" alt="Signature Administration" style="max-height: 60px; max-width: 190px; display: block; margin: 6px 0;" />`
      : '<div style="height: 55px;"></div>';

    const commercantSignatureHtml = bailActif.signature_commercant
      ? `<img src="${bailActif.signature_commercant}" alt="Signature Preneur" style="max-height: 60px; max-width: 190px; display: block; margin: 6px 0;" />`
      : '<div style="height: 55px;"></div>';

    const printWindow = window.open('', '_blank', 'width=900,height=950');
    if (!printWindow) {
      alert("❌ Veuillez autoriser l'ouverture des fenêtres pop-up pour imprimer ou enregistrer votre contrat en PDF.");
      return;
    }

    printWindow.document.write(`<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <title>Contrat - ${referenceBail}</title>
  <style>
    @page {
      size: A4;
      margin: 18mm 18mm 18mm 18mm;
    }
    * {
      box-sizing: border-box;
    }
    body {
      font-family: "Times New Roman", Times, serif;
      font-size: 12pt;
      line-height: 1.48;
      color: #111827;
      margin: 0;
      padding: 20px 28px;
      background: #ffffff;
    }
    .no-print-bar {
      display: flex;
      justify-content: flex-end;
      gap: 10px;
      padding: 10px 14px;
      margin-bottom: 18px;
      background: #f1f5f9;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      font-family: Arial, sans-serif;
    }
    .no-print-bar button {
      background: #0f172a;
      color: #ffffff;
      border: none;
      padding: 8px 16px;
      border-radius: 6px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .no-print-bar button.secondary {
      background: #e2e8f0;
      color: #0f172a;
    }
    @media print {
      .no-print-bar {
        display: none !important;
      }
      body {
        padding: 0;
      }
    }
    .header-top {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 20px;
      padding-bottom: 14px;
      border-bottom: 2px solid #111827;
    }
    .rep-title {
      font-size: 14pt;
      font-weight: bold;
      margin: 0 0 4px 0;
      text-transform: uppercase;
    }
    .header-sub {
      font-size: 12pt;
      margin: 2px 0;
    }
    .ref-box {
      border: 1px solid #374151;
      padding: 10px 14px;
      min-width: 265px;
      font-size: 12pt;
    }
    .ref-box p {
      margin: 2px 0;
    }
    .summary-table {
      width: 100%;
      border-collapse: collapse;
      margin: 16px 0 20px 0;
      font-size: 12pt;
    }
    .summary-table td {
      border: 1px solid #6b7280;
      padding: 8px 12px;
      vertical-align: top;
      width: 33.33%;
    }
    .summary-label {
      font-weight: bold;
      display: block;
      margin-bottom: 2px;
    }
    h1.doc-title {
      font-size: 14pt;
      font-weight: bold;
      text-transform: uppercase;
      margin: 14px 0 6px 0;
      padding-bottom: 4px;
      border-bottom: 1px solid #9ca3af;
    }
    h2.section-title {
      font-size: 14pt;
      font-weight: bold;
      text-transform: uppercase;
      margin: 18px 0 8px 0;
      padding-bottom: 4px;
      border-bottom: 1px solid #9ca3af;
    }
    p {
      margin: 6px 0 10px 0;
      text-align: justify;
    }
    ul {
      margin: 6px 0 12px 22px;
      padding: 0;
    }
    li {
      margin-bottom: 6px;
      text-align: justify;
    }
    .signatures-wrapper {
      margin-top: 22px;
      padding-top: 14px;
      border-top: 1.5px solid #111827;
      display: flex;
      justify-content: space-between;
      gap: 32px;
      page-break-inside: avoid;
    }
    .sig-col {
      width: 48%;
    }
    .sig-heading {
      font-weight: bold;
      text-decoration: underline;
      margin-bottom: 6px;
    }
    .sig-line {
      border-top: 1px solid #111827;
      margin-top: 4px;
      padding-top: 5px;
    }
  </style>
</head>
<body>
  <div class="no-print-bar">
    <button type="button" onclick="window.print()">🖨️ Imprimer / Enregistrer en PDF</button>
    <button type="button" class="secondary" onclick="window.close()">Fermer</button>
  </div>

  <div class="header-top">
    <div>
      <p class="rep-title">RÉPUBLIQUE GABONAISE</p>
      <p class="header-sub">${arrondissement}</p>
      <p class="header-sub">Service des Domaines &amp; Locaux Municipaux</p>
    </div>
    <div class="ref-box">
      <p><strong>Réf. :</strong> ${referenceBail}</p>
      <p><strong>Modèle :</strong> Contrat type — Bail Commercial Municipal</p>
    </div>
  </div>

  <table class="summary-table">
    <tr>
      <td>
        <span class="summary-label">Attributaire</span>
        ${preneurNom}
      </td>
      <td>
        <span class="summary-label">Local Municipal</span>
        ${localNom}
      </td>
      <td>
        <span class="summary-label">Loyer Mensuel</span>
        ${loyer} FCFA
      </td>
    </tr>
  </table>

  <h1 class="doc-title">CONTRAT DE BAIL COMMERCIAL MUNICIPAL</h1>
  <p><strong>Référence du bail : ${referenceBail}</strong></p>
  <p><strong>Circonscription / Arrondissement : ${arrondissement}</strong></p>

  <h2 class="section-title">ENTRE LES SOUSSIGNÉS :</h2>
  <p><strong>D'une part,</strong></p>
  <p>
    L'Administration Municipale, agissant au titre de la gestion des locaux commerciaux relevant de ${arrondissement}, ci-après dénommée « le Bailleur » ;
  </p>
  <p><strong>Et d'autre part,</strong></p>
  <p>
    Madame / Monsieur ${preneurNom}, attributaire commerçant, joignable par courrier électronique à l'adresse ${preneurEmail} et par téléphone au ${preneurTel}, ci-après dénommé(e) « le Preneur » ;
  </p>

  <h2 class="section-title">IL A ÉTÉ CONVENU ET ARRÊTÉ CE QUI SUIT :</h2>

  <h2 class="section-title">ARTICLE 1 — OBJET DU BAIL</h2>
  <p>
    Le Bailleur met à la disposition du Preneur, à titre précaire et commercial, le local municipal désigné sous l'appellation « ${localNom} » (identifiant local n° ${localId}), situé dans ${arrondissement}, destiné exclusivement à l'exercice de l'activité commerciale autorisée.
  </p>

  <h2 class="section-title">ARTICLE 2 — DURÉE ET PRISE D'EFFET</h2>
  <p>
    Le présent bail prend effet le ${dateDebut} et s'achève le ${dateFin}, sous réserve des conditions de renouvellement ou de résiliation prévues par la réglementation municipale en vigueur.
  </p>

  <h2 class="section-title">ARTICLE 3 — LOYER MENSUEL ET MODALITÉS DE RÈGLEMENT</h2>
  <p>
    Le présent bail est consenti et accepté moyennant un loyer mensuel fixé à ${loyer} FCFA, payable aux échéances fixées par l'Administration Municipale. Tout retard ou défaut de paiement expose le Preneur aux mesures prévues par le règlement municipal.
  </p>

  <h2 class="section-title">ARTICLE 4 — OBLIGATIONS DU PRENEUR</h2>
  <p>Le Preneur s'engage à :</p>
  <ul>
    <li>occuper paisiblement les lieux et maintenir le local « ${localNom} » (réf. #${localId}) en bon état d'entretien, de sécurité et de salubrité ;</li>
    <li>ne pas céder ni sous-louer tout ou partie du local sans l'autorisation écrite préalable du Bailleur ;</li>
    <li>respecter les arrêtés municipaux, les règles d'occupation du domaine/patrimoine municipal et les horaires d'exploitation.</li>
  </ul>

  <h2 class="section-title">ARTICLE 5 — RÉSILIATION ET RESTITUTION DES LIEUX</h2>
  <p>
    À l'expiration du terme fixé au ${dateFin} ou en cas de résiliation anticipée, le Preneur s'engage à libérer le local « ${localNom} » et à en restituer les clés après état des lieux contradictoire.
  </p>

  <p><strong>Fait en deux exemplaires originaux, le ${dateSignatureDoc}.</strong></p>
  <p>
    Pour l'Administration Municipale / Le Preneur / L'Attributaire<br />
    (Signature et cachet) ${preneurNom}<br />
    Tél. : ${preneurTel}<br />
    Email : ${preneurEmail}
  </p>

  <div class="signatures-wrapper">
    <div class="sig-col">
      <div class="sig-heading">Pour l'Administration Municipale</div>
      ${adminSignatureHtml}
      <div class="sig-line">Signature et cachet officiel</div>
    </div>
    <div class="sig-col">
      <div class="sig-heading">Pour le Preneur / Attributaire</div>
      ${commercantSignatureHtml}
      <div class="sig-line">${preneurNom} — « Lu et approuvé »</div>
    </div>
  </div>

  <script>
    window.onload = function () {
      setTimeout(function () {
        window.print();
      }, 250);
    };
  </script>
</body>
</html>`);
    printWindow.document.close();
  };

  const handleLogoFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (logoState.url.startsWith('blob:')) URL.revokeObjectURL(logoState.url);
    setLogoState({
      url: URL.createObjectURL(file),
      file,
      removed: false
    });
    e.target.value = '';
  };

  const handleRemoveLogo = () => {
    if (logoState.url.startsWith('blob:')) URL.revokeObjectURL(logoState.url);
    setLogoState({
      url: '',
      file: null,
      removed: true
    });
  };

  const handleAddFilesChange = (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const added = files.map((file, idx) => ({
      id: `new-${Date.now()}-${idx}-${file.name}`,
      url: URL.createObjectURL(file),
      rawPath: '',
      file,
      isNew: true
    }));

    setPhotosList((prev) => [...prev, ...added]);
    e.target.value = '';
  };

  const triggerReplacePhoto = (index) => {
    setReplaceIndex(index);
    setTimeout(() => {
      replaceInputRef.current?.click();
    }, 0);
  };

  const handleReplaceFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file || replaceIndex === null) return;

    setPhotosList((prev) =>
      prev.map((item, idx) => {
        if (idx !== replaceIndex) return item;
        if (item.url.startsWith('blob:')) URL.revokeObjectURL(item.url);
        return {
          ...item,
          id: `replaced-${Date.now()}-${idx}-${file.name}`,
          url: URL.createObjectURL(file),
          file,
          isNew: true
        };
      })
    );

    setReplaceIndex(null);
    e.target.value = '';
  };

  const handleDeletePhoto = (index) => {
    setPhotosList((prev) => {
      const target = prev[index];
      if (target?.url?.startsWith('blob:')) URL.revokeObjectURL(target.url);
      return prev.filter((_, idx) => idx !== index);
    });
  };

  const handleSaveFiche = async (e) => {
    e.preventDefault();

    if (!ficheForm.nom_commercial.trim() || !ficheForm.telephone_public.trim()) {
      alert('❌ Veuillez renseigner au moins le nom commercial et le téléphone public.');
      return;
    }

    const horairesFormatte = `${ficheForm.jour_debut} - ${ficheForm.jour_fin} : ${ficheForm.heure_ouverture} - ${ficheForm.heure_fermeture}`;
    const existingKept = photosList.filter((p) => !p.isNew && p.rawPath).map((p) => p.rawPath);
    const newFiles = photosList.filter((p) => p.isNew && p.file).map((p) => p.file);

    const formData = new FormData();
    formData.append('nom_commercial', ficheForm.nom_commercial);
    formData.append('telephone', ficheForm.telephone_public);
    formData.append('horaires', horairesFormatte);
    formData.append('description', ficheForm.description);
    formData.append('photos_existantes', JSON.stringify(existingKept));
    formData.append('supprimer_logo', logoState.removed && !logoState.file ? 'true' : 'false');

    if (logoState.file) {
      formData.append('logo', logoState.file);
    }

    newFiles.forEach((file) => {
      formData.append('photos', file);
    });

    try {
      const response = await apiFetch(`${API_BASE}/api/v1/commercant/profil`, {
        method: 'PUT',
        body: formData
      });

      const rawText = await response.text();
      let data = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        data = { message: rawText || `Erreur HTTP ${response.status}` };
      }

      if (response.ok) {
        alert('✅ Fiche publique, logo et photos enregistrés avec succès !');
        setIsEditing(false);
        await fetchDashboardData();
      } else {
        alert(`❌ ${data.message || 'Erreur lors de la mise à jour'}`);
      }
    } catch (error) {
      console.error('Erreur réseau :', error);
      alert('❌ Erreur de connexion avec le serveur.');
    }
  };

  const activeLogoUrl = logoState.url || (!logoState.removed && user?.logo_url ? buildPhotoUrl(user.logo_url) : '');
  const currentSidebarWidth = isSidebarOpen ? sidebarWidth : COLLAPSED_SIDEBAR_WIDTH;

  return (
    <div className="flex h-screen bg-slate-950 font-sans text-slate-100 overflow-hidden">
      <input
        ref={logoInputRef}
        type="file"
        accept="image/*"
        onChange={handleLogoFileChange}
        className="hidden"
      />
      <input
        ref={replaceInputRef}
        type="file"
        accept="image/*"
        onChange={handleReplaceFileChange}
        className="hidden"
      />

      <aside
        style={{ width: `${currentSidebarWidth}px` }}
        className={`bg-slate-900 border-r border-slate-800 flex flex-col justify-between relative flex-shrink-0 ${
          isResizing ? '' : 'transition-[width] duration-200'
        }`}
      >
        {/* Poignée d'étirement latérale */}
        <div
          role="separator"
          aria-orientation="vertical"
          title="Glisser pour étirer ou réduire la barre latérale (double-clic pour réinitialiser)"
          onMouseDown={() => setIsResizing(true)}
          onDoubleClick={() => {
            setSidebarWidth(DEFAULT_SIDEBAR_WIDTH);
            setIsSidebarOpen(true);
          }}
          className="absolute top-0 -right-1 w-2 h-full cursor-col-resize z-10 group flex items-center justify-center"
        >
          <span className="w-0.5 h-full bg-transparent group-hover:bg-amber-500/70 transition-colors" />
        </div>

        {/* Bouton de repli/dépli rapide */}
        <button
          type="button"
          onClick={handleToggleSidebar}
          title={isSidebarOpen ? 'Réduire la barre latérale' : 'Déplier la barre latérale'}
          className="absolute -right-3.5 top-8 bg-amber-500 text-slate-950 p-1 rounded-full shadow-lg hover:bg-amber-400 transition z-20"
        >
          {isSidebarOpen ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
        </button>

        <div className="p-6 overflow-hidden">
          <div className="flex items-center gap-3 pb-6 border-b border-slate-800 overflow-hidden">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-500 flex-shrink-0">
              <Store className="w-5 h-5" />
            </div>
            {isSidebarOpen && (
              <div className="truncate">
                <h1 className="text-sm font-bold text-white tracking-wide truncate">PORTAIL COMMERÇANT</h1>
                <p className="text-[11px] text-slate-400 truncate">Mairie de {communeName()}</p>
              </div>
            )}
          </div>

          <nav className="mt-6 space-y-2">
            <button
              type="button"
              onClick={() => setActiveTab('fiche')}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-semibold text-sm transition overflow-hidden ${
                activeTab === 'fiche' ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/20' : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              <Store className="w-5 h-5 flex-shrink-0" />
              {isSidebarOpen && <span className="truncate">Ma Fiche Publique</span>}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('local')}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-semibold text-sm transition overflow-hidden ${
                activeTab === 'local' ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/20' : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              <FileText className="w-5 h-5 flex-shrink-0" />
              {isSidebarOpen && <span className="truncate">Mon Local Attribué</span>}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('demande')}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-semibold text-sm transition overflow-hidden ${
                activeTab === 'demande' ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/20' : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              <Building2 className="w-5 h-5 flex-shrink-0" />
              {isSidebarOpen && <span className="truncate">Demande de local</span>}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('documents')}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-semibold text-sm transition overflow-hidden ${
                activeTab === 'documents' ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/20' : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              <FileText className="w-5 h-5 flex-shrink-0" />
              {isSidebarOpen && <span className="truncate">Mes documents administratifs</span>}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('paiements')}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-semibold text-sm transition overflow-hidden ${
                activeTab === 'paiements' ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/20' : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              <CreditCard className="w-5 h-5 flex-shrink-0" />
              {isSidebarOpen && <span className="truncate">Mes paiements</span>}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('messagerie')}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-semibold text-sm transition overflow-hidden ${
                activeTab === 'messagerie' ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/20' : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              <span className="relative flex-shrink-0">
                <Bell className="w-5 h-5" />
                {!isSidebarOpen && unreadMessagesCount > 0 && (
                  <span className="absolute -right-2 -top-2 flex h-4 min-w-4 animate-pulse items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-bold leading-none text-white ring-2 ring-slate-900">
                    {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
                  </span>
                )}
              </span>
              {isSidebarOpen && <span className="truncate">Messagerie Mairie</span>}
              {isSidebarOpen && unreadMessagesCount > 0 && (
                <span className="ml-auto rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-bold text-red-300">
                  {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
                </span>
              )}
            </button>
          </nav>
        </div>

        <div className="p-6 pt-4 border-t border-slate-800 overflow-hidden">
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-red-400 hover:bg-red-500/10 transition text-sm font-medium overflow-hidden"
          >
            <LogOut className="w-5 h-5 flex-shrink-0" />
            {isSidebarOpen && <span className="truncate">Déconnexion</span>}
          </button>
        </div>
      </aside>

      <main className="flex-1 flex flex-col h-screen overflow-y-auto bg-slate-950 p-8 lg:p-12">
        <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8 pb-6 border-b border-slate-800">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-white">
              Bienvenue, {user?.prenom} {user?.nom}
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Compte Attributaire vérifié • {user?.email}
            </p>
          </div>
          <div className="flex items-center gap-2 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 px-4 py-2 rounded-full text-xs font-bold">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]" />
            EN LIGNE
          </div>
        </header>

        {activeTab === 'fiche' && (
          <div className="max-w-4xl mx-auto w-full animate-fade-in">
            {!isEditing && user?.nom_commercial ? (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 shadow-xl space-y-8">
                <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 pb-6 border-b border-slate-800">
                  <div className="flex items-center gap-4">
                    <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-500 overflow-hidden flex-shrink-0">
                      {activeLogoUrl ? (
                        <img src={activeLogoUrl} alt={`Logo ${user.nom_commercial}`} className="w-full h-full object-cover" />
                      ) : (
                        <Store className="w-7 h-7" />
                      )}
                    </div>
                    <div>
                      <h3 className="text-2xl font-extrabold text-white">{user.nom_commercial}</h3>
                      <p className="text-xs text-amber-400 font-medium mt-0.5">Enseigne Commerciale Officielle</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsEditing(true)}
                    className="bg-slate-800 hover:bg-slate-700 text-amber-400 border border-slate-700 font-semibold px-5 py-2.5 rounded-xl text-sm transition flex items-center gap-2 shadow-md"
                  >
                    <Edit3 className="w-4 h-4" /> Modifier ma fiche
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="bg-slate-800/40 border border-slate-800 rounded-2xl p-6 space-y-4">
                    <h4 className="text-xs uppercase tracking-wider text-slate-400 font-semibold flex items-center gap-2">
                      <Phone className="w-4 h-4 text-amber-500" /> Contact Public
                    </h4>
                    <p className="text-lg font-bold text-white">{user.telephone || 'Non renseigné'}</p>
                  </div>

                  <div className="bg-slate-800/40 border border-slate-800 rounded-2xl p-6 space-y-4">
                    <h4 className="text-xs uppercase tracking-wider text-slate-400 font-semibold flex items-center gap-2">
                      <Clock className="w-4 h-4 text-amber-500" /> Horaires d&apos;Ouverture
                    </h4>
                    <p className="text-lg font-bold text-white">{user.horaires || 'Non renseignés'}</p>
                  </div>
                </div>

                <div className="bg-slate-800/40 border border-slate-800 rounded-2xl p-6 space-y-3">
                  <h4 className="text-xs uppercase tracking-wider text-slate-400 font-semibold flex items-center gap-2">
                    <Info className="w-4 h-4 text-amber-500" /> Description de l&apos;activité
                  </h4>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    {user.description || 'Aucune description fournie pour le moment.'}
                  </p>
                </div>

                <div className="space-y-4">
                  <h4 className="text-xs uppercase tracking-wider text-slate-400 font-semibold flex items-center gap-2">
                    <Images className="w-4 h-4 text-amber-500" /> Galerie Photos ({photosList.length})
                  </h4>
                  {photosList.length > 0 ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                      {photosList.map((photo, idx) => (
                        <div key={photo.id} className="h-36 rounded-2xl overflow-hidden border border-slate-800 bg-slate-900 shadow-md group">
                          <img
                            src={photo.url}
                            alt={`Devanture ${idx + 1}`}
                            className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                          />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-6 rounded-2xl bg-slate-800/20 border border-dashed border-slate-800 text-center text-slate-500 text-sm">
                      Aucune photo de devanture ou de local enregistrée.
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 shadow-xl">
                <div className="flex justify-between items-center mb-6 pb-4 border-b border-slate-800">
                  <div>
                    <h3 className="text-lg font-bold text-white">Mise à jour de la Fiche Publique</h3>
                    <p className="text-xs text-slate-400 mt-1">Ajoutez votre logo de marque / photo de présentation et gérez vos photos.</p>
                  </div>
                  {user?.nom_commercial && (
                    <button
                      type="button"
                      onClick={() => setIsEditing(false)}
                      className="text-xs text-slate-400 hover:text-white underline transition"
                    >
                      Annuler
                    </button>
                  )}
                </div>

                <form onSubmit={handleSaveFiche} className="space-y-6">
                  <div className="bg-slate-800/40 border border-slate-800 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                      <div className="w-16 h-16 rounded-2xl bg-slate-900 border border-amber-500/30 flex items-center justify-center overflow-hidden flex-shrink-0">
                        {logoState.url ? (
                          <img src={logoState.url} alt="Logo de présentation" className="w-full h-full object-cover" />
                        ) : (
                          <Store className="w-7 h-7 text-amber-500" />
                        )}
                      </div>
                      <div>
                        <p className="text-xs uppercase tracking-wider text-amber-400 font-semibold">
                          Logo de la marque / Photo de présentation
                        </p>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Affiché dans l&apos;en-tête officiel de votre enseigne.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => logoInputRef.current?.click()}
                        className="px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 text-xs font-semibold flex items-center gap-1.5 transition"
                      >
                        <RefreshCw className="w-3.5 h-3.5" /> {logoState.url ? 'Modifier le logo' : 'Choisir un logo'}
                      </button>
                      {logoState.url && (
                        <button
                          type="button"
                          onClick={handleRemoveLogo}
                          className="px-3.5 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/35 text-red-300 border border-red-500/30 text-xs font-semibold flex items-center gap-1.5 transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Supprimer
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div>
                      <label className="block text-xs uppercase tracking-wider text-slate-400 mb-2">Nom commercial / Enseigne</label>
                      <div className="relative">
                        <Store className="absolute left-3.5 top-3 w-4 h-4 text-slate-500" />
                        <input
                          type="text"
                          placeholder="Ex: Alimentation Générale La Grâce"
                          value={ficheForm.nom_commercial}
                          onChange={(e) => setFicheForm({ ...ficheForm, nom_commercial: e.target.value })}
                          className="w-full bg-slate-800/80 border border-slate-700 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500 transition"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs uppercase tracking-wider text-slate-400 mb-2">Contact téléphonique public</label>
                      <div className="relative">
                        <Phone className="absolute left-3.5 top-3 w-4 h-4 text-slate-500" />
                        <input
                          type="text"
                          placeholder="077654321"
                          value={ficheForm.telephone_public}
                          onChange={(e) => setFicheForm({ ...ficheForm, telephone_public: e.target.value })}
                          className="w-full bg-slate-800/80 border border-slate-700 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500 transition"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div>
                      <label className="block text-xs uppercase tracking-wider text-slate-400 mb-2">Horaires d&apos;ouverture précis</label>
                      <div className="grid grid-cols-2 gap-2 mb-2">
                        <select
                          value={ficheForm.jour_debut}
                          onChange={(e) => setFicheForm({ ...ficheForm, jour_debut: e.target.value })}
                          className="bg-slate-800/80 border border-slate-700 rounded-xl px-2 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                        >
                          {listJours.map((j) => <option key={j} value={j}>{j}</option>)}
                        </select>
                        <select
                          value={ficheForm.jour_fin}
                          onChange={(e) => setFicheForm({ ...ficheForm, jour_fin: e.target.value })}
                          className="bg-slate-800/80 border border-slate-700 rounded-xl px-2 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                        >
                          {listJours.map((j) => <option key={j} value={j}>{j}</option>)}
                        </select>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="time"
                          value={ficheForm.heure_ouverture}
                          onChange={(e) => setFicheForm({ ...ficheForm, heure_ouverture: e.target.value })}
                          className="bg-slate-800/80 border border-slate-700 rounded-xl px-2 py-2 text-xs text-white text-center focus:outline-none focus:border-amber-500"
                        />
                        <input
                          type="time"
                          value={ficheForm.heure_fermeture}
                          onChange={(e) => setFicheForm({ ...ficheForm, heure_fermeture: e.target.value })}
                          className="bg-slate-800/80 border border-slate-700 rounded-xl px-2 py-2 text-xs text-white text-center focus:outline-none focus:border-amber-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs uppercase tracking-wider text-slate-400 mb-2">Galerie Photos ({photosList.length})</label>
                      <div className="space-y-3">
                        <label className="flex items-center justify-center gap-2 bg-slate-800/80 hover:bg-slate-700 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-slate-300 cursor-pointer transition">
                          <Upload className="w-4 h-4 text-amber-500 flex-shrink-0" />
                          <span className="truncate">Ajouter des photos...</span>
                          <input
                            type="file"
                            accept="image/*"
                            multiple
                            onChange={handleAddFilesChange}
                            className="hidden"
                          />
                        </label>

                        {photosList.length > 0 && (
                          <div className="grid grid-cols-2 gap-2.5">
                            {photosList.map((photo, idx) => (
                              <div key={photo.id} className="flex items-center gap-2 bg-slate-800/60 border border-slate-700 rounded-xl p-2">
                                <img
                                  src={photo.url}
                                  alt={`Aperçu ${idx + 1}`}
                                  className="w-12 h-12 rounded-lg object-cover flex-shrink-0 bg-slate-900"
                                />
                                <div className="flex flex-col gap-1 flex-1 min-w-0">
                                  <button
                                    type="button"
                                    onClick={() => triggerReplacePhoto(idx)}
                                    className="px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-[11px] font-semibold flex items-center justify-center gap-1 transition"
                                  >
                                    <RefreshCw className="w-3 h-3" /> Modifier
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeletePhoto(idx)}
                                    className="px-2 py-1 rounded bg-red-500/20 hover:bg-red-500/35 text-red-300 text-[11px] font-semibold flex items-center justify-center gap-1 transition"
                                  >
                                    <Trash2 className="w-3 h-3" /> Supprimer
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs uppercase tracking-wider text-slate-400 mb-2">Description de l&apos;activité commerciale</label>
                    <textarea
                      rows="4"
                      placeholder="Décrivez vos produits ou services..."
                      value={ficheForm.description}
                      onChange={(e) => setFicheForm({ ...ficheForm, description: e.target.value })}
                      className="w-full bg-slate-800/80 border border-slate-700 rounded-xl p-4 text-sm text-white focus:outline-none focus:border-amber-500 transition resize-none"
                    />
                  </div>

                  <div className="flex justify-end pt-4 border-t border-slate-800">
                    <button
                      type="submit"
                      className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold px-6 py-2.5 rounded-xl text-sm transition flex items-center gap-2 shadow-lg shadow-amber-500/20"
                    >
                      <Store className="w-4 h-4" /> Enregistrer ma fiche
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        )}

        {activeTab === 'local' && (
          <div className="max-w-4xl mx-auto w-full animate-fade-in">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 shadow-xl space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
                <div>
                  <h3 className="text-lg font-bold text-white">Détails de mon Local Municipal</h3>
                  <p className="text-xs text-slate-400 mt-1">Informations relatives à votre bail municipal.</p>
                </div>
                {bailActif && (
                  <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-bold ${
                    bailActif.statut === 'ACTIF'
                      ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                      : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                  }`}>
                    Bail {bailActif.statut} • {bailActif.reference_bail}
                  </span>
                )}
              </div>

              {bailActif ? (
                <>
                  {bailActif.statut === 'EN_ATTENTE' && (
                    <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
                      Ce local est réservé pendant la signature du contrat, mais ne vous est pas encore officiellement attribué. Consultez « Mes documents administratifs » pour vérifier les signatures requises.
                    </p>
                  )}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                    <div className="p-4 rounded-xl bg-slate-800/40 border border-slate-800">
                      <p className="text-xs uppercase text-slate-400 mb-1 flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-amber-400" /> Local Municipal
                      </p>
                      <p className="font-bold text-white text-base">
                        {bailActif.local_nom || `Local #${bailActif.local_id}`}
                      </p>
                      <p className="text-xs text-slate-400 mt-1">
                        {bailActif.arrondissement_nom || (bailActif.arrondissement_id ? `Arrondissement n°${bailActif.arrondissement_id}` : 'Commune de Libreville')}
                      </p>
                    </div>

                    <div className="p-4 rounded-xl bg-slate-800/40 border border-slate-800">
                      <p className="text-xs uppercase text-slate-400 mb-1">Loyer Mensuel</p>
                      <p className="font-bold text-emerald-400 text-base">
                        {bailActif.loyer_mensuel} FCFA
                      </p>
                      <p className="text-xs text-slate-400 mt-1">
                        Référence : <span className="font-mono text-amber-400">{bailActif.reference_bail}</span>
                      </p>
                    </div>

                    <div className="p-4 rounded-xl bg-slate-800/40 border border-slate-800 md:col-span-2 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-xs uppercase text-slate-400 mb-1 flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-amber-400" /> Période du Contrat
                        </p>
                        <p className="font-semibold text-white">
                          Du <span className="text-amber-300">{formatDateFr(bailActif.date_debut)}</span> au{' '}
                          <span className="text-amber-300">{formatDateFr(bailActif.date_fin)}</span>
                        </p>
                      </div>
                      {bailActif.local_adresse && (
                        <p className="text-xs text-slate-300">Adresse : {bailActif.local_adresse}</p>
                      )}
                    </div>
                  </div>

                </>
              ) : (
                <div className="p-6 rounded-xl bg-slate-800/40 border border-slate-800 text-slate-300 text-sm">
                  Aucun bail actif rattaché pour l&apos;instant. Votre administrateur municipal doit valider l&apos;attribution de votre local.
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'demande' && (
          <div className="max-w-3xl mx-auto w-full animate-fade-in">
            <section className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl sm:p-8">
              <div>
                <h3 className="text-xl font-bold text-white">Demande de local municipal</h3>
                <p className="mt-1 text-sm text-slate-400">
                  Cette demande est l’étape préalable obligatoire à toute attribution. Le Super-Admin doit l’approuver avant la préparation du contrat de bail.
                </p>
              </div>

              {bailActif && (
                <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
                  Un bail est déjà {bailActif.statut === 'ACTIF' ? 'actif' : 'en cours de signature'} pour votre compte. Aucune nouvelle demande ne peut être envoyée.
                </p>
              )}

              {demandeLocal && (
                <div className={`rounded-xl border p-4 ${
                  demandeLocal.statut === 'APPROUVEE'
                    ? 'border-emerald-500/30 bg-emerald-500/10'
                    : demandeLocal.statut === 'REFUSEE'
                      ? 'border-red-500/30 bg-red-500/10'
                      : 'border-amber-500/30 bg-amber-500/10'
                }`}>
                  <p className="font-semibold text-white">
                    {demandeLocal.reference || `DL-${String(demandeLocal.id).padStart(6, '0')}`} · Demande du {formatDateFr(demandeLocal.created_at)} — {demandeLocal.statut.replace('_', ' ')}
                  </p>
                  <p className="mt-1 text-sm text-slate-300">Local souhaité : {demandeLocal.local_nom || `#${demandeLocal.local_id}`}</p>
                  {demandeLocal.categorie_activite && (
                    <p className="mt-1 text-sm text-slate-300">
                      Activité : {activitesLocal.find((activity) => activity.value === demandeLocal.categorie_activite)?.label || demandeLocal.categorie_activite}
                      {demandeLocal.activite ? ` — ${demandeLocal.activite}` : ''}
                    </p>
                  )}
                  {demandeLocal.statut === 'EN_ATTENTE' && <p className="mt-2 text-sm text-amber-200">Votre demande est en attente d’examen par la mairie. Le choix du local ne vaut pas attribution; aucun rendez-vous n’est prévu à cette étape.</p>}
                  {demandeLocal.statut === 'APPROUVEE' && !demandeLocal.bail_id && <p className="mt-2 text-sm text-emerald-200">Demande approuvée. Le Super-Admin peut maintenant préparer votre contrat de bail.</p>}
                  {demandeLocal.statut === 'APPROUVEE' && demandeLocal.bail_id && <p className="mt-2 text-sm text-emerald-200">Cette demande a déjà donné lieu à un bail.</p>}
                  {demandeLocal.statut === 'REFUSEE' && demandeLocal.motif_decision && <p className="mt-2 whitespace-pre-wrap text-sm text-red-200">Motif : {demandeLocal.motif_decision}</p>}
                  {demandeLocal.complement_requested_at && (
                    <div className="mt-4 rounded-lg border border-amber-500/30 bg-slate-950/60 p-4">
                      <p className="text-sm font-semibold text-amber-200">Complément demandé par la mairie</p>
                      <p className="mt-1 whitespace-pre-wrap text-sm text-slate-300">{demandeLocal.complement_request_note}</p>
                      {(!demandeLocal.complement_submitted_at ||
                        new Date(demandeLocal.complement_submitted_at) < new Date(demandeLocal.complement_requested_at)) ? (
                        <form onSubmit={handleComplementReply} className="mt-3 space-y-3">
                          <label className="block space-y-1 text-sm text-slate-300">
                            Votre réponse
                            <textarea value={complementReply} onChange={(event) => setComplementReply(event.target.value)} maxLength={3000} rows={3} className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3" placeholder="Répondez à la demande de complément" />
                          </label>
                          <label className="block space-y-1 text-sm text-slate-300">
                            Pièces justificatives (facultatif)
                            <input type="file" name="files" multiple accept=".pdf,.doc,.docx,.xls,.xlsx,.odt,.ods,.txt,.png,.jpg,.jpeg" className="block w-full text-xs" />
                          </label>
                          <button type="submit" className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950">Envoyer le complément</button>
                        </form>
                      ) : <p className="mt-2 text-xs text-emerald-300">Votre complément a été transmis.</p>}
                    </div>
                  )}
                </div>
              )}

              {messageDemande && <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-200">{messageDemande}</p>}
              {erreurDemande && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">{erreurDemande}</p>}

              {!bailActif && (!demandeLocal || demandeLocal.statut === 'REFUSEE' || Boolean(demandeLocal.bail_id)) && (
                <form onSubmit={handleDemandeLocalSubmit} className="space-y-4 border-t border-slate-800 pt-5">
                  <LocalDiscovery
                    locals={locauxPourDemande}
                    activities={activitesLocal}
                    activityCategory={demandeForm.categorie_activite}
                    onActivityChange={(categorie_activite) => setDemandeForm((current) => ({
                      ...current,
                      categorie_activite,
                      local_id: ''
                    }))}
                    selectedLocalId={demandeForm.local_id}
                    onSelectLocal={(local_id) => setDemandeForm((current) => ({ ...current, local_id }))}
                  />
                  {locauxPourDemande.length === 0 && <p className="text-xs text-slate-500">Aucun local n’est actuellement disponible.</p>}
                  <label className="block space-y-1.5 text-sm text-slate-300">
                    Précisez votre projet d’activité
                    <input required maxLength={150} value={demandeForm.activite} onChange={(event) => setDemandeForm({ ...demandeForm, activite: event.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-white" placeholder="Ex. vente de produits alimentaires" />
                  </label>
                  <label className="block space-y-1.5 text-sm text-slate-300">
                    Motif et présentation de votre projet
                    <textarea required maxLength={3000} rows={5} value={demandeForm.motivation} onChange={(event) => setDemandeForm({ ...demandeForm, motivation: event.target.value })} className="w-full resize-y rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-white" placeholder="Présentez votre activité et expliquez votre besoin d’un local municipal." />
                  </label>
                  <div className="flex justify-end">
                    <button type="submit" disabled={envoiDemande || !demandeForm.local_id || !demandeForm.categorie_activite} className="rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50">
                      {envoiDemande ? 'Envoi en cours…' : 'Envoyer ma demande à la mairie'}
                    </button>
                  </div>
                </form>
              )}
            </section>
          </div>
        )}

        {activeTab === 'documents' && (
          <MerchantDocuments
            bail={bailActif}
            user={user}
            onSignatureSaved={fetchDashboardData}
            onBackToInbox={documentsReturnToInbox ? () => {
              setDocumentsReturnToInbox(false);
              setActiveTab('messagerie');
            } : undefined}
          />
        )}

        {activeTab === 'paiements' && <PaymentHistory />}

        {activeTab === 'messagerie' && (
          <MunicipalInbox
            onUnreadCountChange={handleUnreadMessagesCountChange}
            onOpenDocuments={() => {
              setDocumentsReturnToInbox(true);
              setActiveTab('documents');
            }}
          />
        )}
      </main>
    </div>
  );
}