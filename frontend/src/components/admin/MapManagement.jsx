import { useState, useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polygon, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import { MapPin, Building2, Plus, Trash2, Edit3, Filter, X, Ruler, Maximize2 } from 'lucide-react';
import { apiFetch } from '../../services/api';

const ACTIVITY_OPTIONS = [
  { value: 'COMMERCE_DETAIL', label: 'Commerce de détail' },
  { value: 'ALIMENTATION_RESTAURATION', label: 'Alimentation et restauration' },
  { value: 'SERVICES_BUREAU', label: 'Services et activités de bureau' },
  { value: 'ARTISANAT', label: 'Artisanat et petite production' },
  { value: 'STOCKAGE_GROS', label: 'Stockage et commerce de gros' }
];

const DEFAULT_ACTIVITIES_BY_TYPE = {
  COMMERCE: ['COMMERCE_DETAIL', 'ALIMENTATION_RESTAURATION', 'SERVICES_BUREAU', 'ARTISANAT'],
  BUREAU: ['SERVICES_BUREAU'],
  MAGASIN: ['COMMERCE_DETAIL', 'ALIMENTATION_RESTAURATION', 'ARTISANAT', 'STOCKAGE_GROS'],
  MARCHE: ['COMMERCE_DETAIL', 'ALIMENTATION_RESTAURATION', 'ARTISANAT']
};

const defaultActivitiesForType = (type) => DEFAULT_ACTIVITIES_BY_TYPE[type] || [];

// Correction des icônes par défaut de Leaflet sous React
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

const ARRONDISSEMENTS_BOUNDS = {
  '1': {
    name: '1er Arrondissement (Nord-Ouest / Côtière)',
    center: [0.4150, 9.4400],
    zoom: 13,
    color: '#3b82f6',
    polygon: [
      [0.4350, 9.4200], [0.4450, 9.4500], [0.4100, 9.4700], [0.3950, 9.4500], [0.4100, 9.4300]
    ]
  },
  '2': {
    name: '2e Arrondissement (Centre-Nord / Administratif)',
    center: [0.3950, 9.4520],
    zoom: 14,
    color: '#10b981',
    polygon: [
      [0.4100, 9.4300], [0.3950, 9.4500], [0.3850, 9.4400], [0.3800, 9.4600], [0.4000, 9.4650]
    ]
  },
  '3': {
    name: '3e Arrondissement (Centre / Populaire & Mont-Bouët)',
    center: [0.3850, 9.4550],
    zoom: 14,
    color: '#f59e0b',
    polygon: [
      [0.3950, 9.4500], [0.3900, 9.4700], [0.3700, 9.4650], [0.3750, 9.4450]
    ]
  },
  '4': {
    name: '4e Arrondissement (Centre-Est / Glass & Awèndjè)',
    center: [0.3900, 9.4700],
    zoom: 14,
    color: '#8b5cf6',
    polygon: [
      [0.4000, 9.4650], [0.3800, 9.4600], [0.3700, 9.4850], [0.3900, 9.4900]
    ]
  },
  '5': {
    name: '5e Arrondissement (Sud / Oloumi & Lalala)',
    center: [0.3500, 9.4700],
    zoom: 13,
    color: '#ef4444',
    polygon: [
      [0.3750, 9.4450], [0.3700, 9.4650], [0.3300, 9.4800], [0.3350, 9.4500]
    ]
  },
  '6': {
    name: '6e Arrondissement (Nord-Est / Nzeng-Ayong & Melen)',
    center: [0.4100, 9.4900],
    zoom: 13,
    color: '#06b6d4',
    polygon: [
      [0.4350, 9.4700], [0.4400, 9.5100], [0.3900, 9.5150], [0.3900, 9.4900]
    ]
  }
};

const ARRONDISSEMENTS_CENTERS = {
  '1': { center: [0.4150, 9.4400], zoom: 13 },
  '2': { center: [0.3950, 9.4520], zoom: 14 },
  '3': { center: [0.3850, 9.4550], zoom: 14 },
  '4': { center: [0.3900, 9.4700], zoom: 14 },
  '5': { center: [0.3500, 9.4700], zoom: 13 },
  '6': { center: [0.4100, 9.4900], zoom: 13 },
};

const formatSuperficie = (longueur, largeur, existingSuperficie) => {
  const l = parseFloat(longueur);
  const w = parseFloat(largeur);
  if (!Number.isNaN(l) && !Number.isNaN(w) && l >= 0 && w >= 0) {
    return (l * w).toFixed(2);
  }
  if (existingSuperficie !== undefined && existingSuperficie !== null && existingSuperficie !== '') {
    const num = parseFloat(existingSuperficie);
    return Number.isNaN(num) ? '' : num.toFixed(2);
  }
  return '';
};

function MapViewController({ selectedArrondissement }) {
  const map = useMap();
  useEffect(() => {
    if (selectedArrondissement && ARRONDISSEMENTS_BOUNDS[selectedArrondissement]) {
      const zone = ARRONDISSEMENTS_BOUNDS[selectedArrondissement];
      map.setView(zone.center, zone.zoom);
    } else if (selectedArrondissement === 'ALL') {
      map.setView([0.3901, 9.4536], 12);
    }
  }, [selectedArrondissement, map]);
  return null;
}

function ModalMapController({ arrondissement_id }) {
  const map = useMap();
  useEffect(() => {
    if (ARRONDISSEMENTS_CENTERS[arrondissement_id]) {
      const { center, zoom } = ARRONDISSEMENTS_CENTERS[arrondissement_id];
      map.setView(center, zoom);
    }
  }, [arrondissement_id, map]);
  return null;
}

function ClickableMapSelector({ onSelect }) {
  useMapEvents({
    click(event) {
      onSelect(event.latlng.lat, event.latlng.lng);
    }
  });
  return null;
}

export default function MapManagement({ selectedArrondissement, user }) {
  const canManageLocals = ['SUPER_ADMIN', 'ADMIN'].includes(String(user?.role || '').toUpperCase());
  const [locaux, setLocaux] = useState([]);
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [showModal, setShowModal] = useState(false);
  const [editingLocal, setEditingLocal] = useState(null);

  const [formData, setFormData] = useState({
    nom: '',
    arrondissement_id: '1',
    type_local: 'COMMERCE',
    statut: 'DISPONIBLE',
    loyer: '',
    longueur: '',
    largeur: '',
    superficie: '',
    activites_autorisees: [],
    activites_autorisees_configurees: false,
    lat: 0.4150,
    lng: 9.4400
  });

  useEffect(() => {
    fetchLocauxFromDB();
  }, []);

  useEffect(() => {
    if (!showModal) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setShowModal(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showModal]);

  async function fetchLocauxFromDB() {
    try {
      const response = await apiFetch('http://localhost:5000/api/v1/locaux', {
        headers: { 'Content-Type': 'application/json' }
      });
      const data = await response.json();
      if (data.success) {
        const validLocaux = (data.data || data).filter(l => l.lat != null && l.lng != null);
        setLocaux(validLocaux);
      }
    } catch (error) {
      console.error("Erreur lors de la récupération des locaux :", error);
    }
  }

  const filteredLocals = locaux.filter(item => {
    const matchArr = selectedArrondissement === 'ALL' || String(item.arrondissement_id) === String(selectedArrondissement);
    const matchStatus = filterStatus === 'ALL' || item.statut === filterStatus;
    return matchArr && matchStatus;
  });

  const handleOpenAdd = () => {
    setEditingLocal(null);
    setFormData({
      nom: '',
      arrondissement_id: '1',
      type_local: 'COMMERCE',
      statut: 'DISPONIBLE',
      loyer: '',
      longueur: '',
      largeur: '',
      superficie: '',
      activites_autorisees: [],
      activites_autorisees_configurees: false,
      lat: 0.4150,
      lng: 9.4400
    });
    setShowModal(true);
  };

  const handleOpenEdit = (local) => {
    const l = local.longueur ?? '';
    const w = local.largeur ?? '';
    setEditingLocal(local.id || local._id);
    setFormData({
      ...local,
      arrondissement_id: String(local.arrondissement_id || local.arrondissement || '1'),
      type_local: local.type_local || 'COMMERCE',
      longueur: l,
      largeur: w,
      superficie: formatSuperficie(l, w, local.superficie),
      activites_autorisees: Array.isArray(local.activites_autorisees)
        ? local.activites_autorisees
        : defaultActivitiesForType(local.type_local || 'COMMERCE'),
      lat: local.lat ?? 0.4150,
      lng: local.lng ?? 9.4400
    });
    setShowModal(true);
  };

  const handleDimensionChange = (field, rawValue) => {
    setFormData((prev) => {
      const next = { ...prev, [field]: rawValue };
      next.superficie = formatSuperficie(next.longueur, next.largeur, '');
      return next;
    });
  };

  const handleDelete = async (id) => {
    if (window.confirm("Êtes-vous sûr de vouloir supprimer définitivement ce local ?")) {
      try {
        const response = await apiFetch(`http://localhost:5000/api/v1/locaux/${id}`, {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' }
        });
        if (response.ok) {
          fetchLocauxFromDB();
        }
      } catch (error) {
        console.error("Erreur lors de la suppression :", error);
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const url = editingLocal
        ? `http://localhost:5000/api/v1/locaux/${editingLocal}`
        : 'http://localhost:5000/api/v1/locaux';

      const method = editingLocal ? 'PUT' : 'POST';
      const payload = {
        ...formData,
        longueur: formData.longueur !== '' ? parseFloat(formData.longueur) : null,
        largeur: formData.largeur !== '' ? parseFloat(formData.largeur) : null,
        superficie: formData.superficie !== '' ? parseFloat(formData.superficie) : null
      };

      const response = await apiFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (response.ok) {
        fetchLocauxFromDB();
        setShowModal(false);
      } else {
        const errData = await response.json();
        console.error("Erreur renvoyée par le serveur :", errData.message);
      }
    } catch (error) {
      console.error("Erreur réseau lors de l'enregistrement :", error);
    }
  };

  const modalLat = Number(formData.lat) || 0.4150;
  const modalLng = Number(formData.lng) || 9.4400;

  return (
    <div className="space-y-6 animate-fade-in text-white relative">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Carte SIG & Gestion des Locaux</h2>
          <p className="text-sm text-slate-400 mt-1">
            {selectedArrondissement === 'ALL'
              ? "Base de données spatiale - Commune de Libreville"
              : `Focus géographique sur le ${ARRONDISSEMENTS_BOUNDS[selectedArrondissement]?.name}`}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 p-1.5 rounded-xl">
            <Filter className="w-4 h-4 text-amber-500 ml-2" />
            <label htmlFor="map-status-filter" className="sr-only">Filtrer par statut</label>
            <select
              id="map-status-filter"
              name="mapStatusFilter"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="bg-transparent border-none outline-none text-sm text-white cursor-pointer px-2 py-1"
            >
              <option value="ALL" className="bg-slate-900">Tous les statuts</option>
              <option value="OCCUPE" className="bg-slate-900">Occupés</option>
              <option value="DISPONIBLE" className="bg-slate-900">Disponibles</option>
              <option value="RETARD" className="bg-slate-900">En retard</option>
            </select>
          </div>

          {canManageLocals && (
            <button
              onClick={handleOpenAdd}
              className="bg-amber-500 hover:bg-amber-400 text-slate-950 px-4 py-2.5 rounded-xl text-sm font-semibold transition flex items-center gap-2 shadow-lg shadow-amber-500/20"
            >
              <Plus className="w-4 h-4" /> <span>Enregistrer un local</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-4 min-h-[500px] flex flex-col relative overflow-hidden shadow-xl">
          <div className="flex-1 w-full h-[450px] rounded-xl overflow-hidden z-10 border border-slate-800">
            <MapContainer
              center={[0.3901, 9.4536]}
              zoom={12}
              style={{ width: '100%', height: '100%', background: '#0f1117' }}
            >
              <TileLayer
                attribution='&copy; OpenStreetMap contributors'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              <MapViewController selectedArrondissement={selectedArrondissement} />

              {Object.entries(ARRONDISSEMENTS_BOUNDS).map(([key, zone]) => {
                const isSelected = selectedArrondissement === 'ALL' || selectedArrondissement === key;
                if (!isSelected) return null;
                return (
                  <Polygon
                    key={key}
                    positions={zone.polygon}
                    pathOptions={{
                      color: zone.color,
                      weight: selectedArrondissement === key ? 3 : 1.5,
                      dashArray: '4, 4',
                      fillColor: zone.color,
                      fillOpacity: 0.12
                    }}
                  >
                    <Popup>
                      <div className="text-slate-900 p-1 font-sans">
                        <p className="font-bold text-sm" style={{ color: zone.color }}>{zone.name}</p>
                        <p className="text-xs text-gray-600 mt-1">Zone administrative délimitée</p>
                      </div>
                    </Popup>
                  </Polygon>
                );
              })}

              {filteredLocals
                .filter(loc => loc.lat != null && loc.lng != null && !isNaN(loc.lat) && !isNaN(loc.lng))
                .map((loc) => {
                  const sup = formatSuperficie(loc.longueur, loc.largeur, loc.superficie);
                  return (
                    <Marker key={loc.id || loc._id} position={[Number(loc.lat), Number(loc.lng)]}>
                      <Popup>
                        <div className="text-slate-900 p-1">
                          <p className="font-bold text-sm">{loc.nom}</p>
                          <p className="text-xs text-gray-600">Type : {loc.type_local}</p>
                          <p className="text-xs text-gray-600">Arrondissement : {loc.arrondissement_id || loc.arrondissement}</p>
                          {sup && (
                            <p className="text-xs text-gray-600">Superficie : {sup} m²</p>
                          )}
                          <p className="text-xs text-gray-600 font-semibold mt-1">Loyer : {loc.loyer}</p>
                          <span className={`inline-block mt-2 px-2 py-0.5 rounded text-[10px] font-bold ${
                            loc.statut === 'OCCUPE' ? 'bg-emerald-100 text-emerald-800' :
                            loc.statut === 'DISPONIBLE' ? 'bg-blue-100 text-blue-800' : 'bg-red-100 text-red-800'
                          }`}>
                            {loc.statut}
                          </span>
                        </div>
                      </Popup>
                    </Marker>
                  );
                })}
            </MapContainer>
          </div>
          <p className="text-xs text-slate-400 mt-3 text-center">
            {locaux.length === 0
              ? "⚠️ Aucun local enregistré dans la base de données. Cliquez sur '+ Enregistrer un local' pour commencer."
              : `📍 ${filteredLocals.length} local(aux) affiché(s) depuis la base de données.`}
          </p>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 flex flex-col justify-between">
          <div>
            <h3 className="font-bold text-white text-base mb-4 flex items-center gap-2">
              <Building2 className="w-5 h-5 text-amber-500" /> Registre des Locaux ({filteredLocals.length})
            </h3>

            <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
              {filteredLocals.length > 0 ? (
                filteredLocals.map((loc) => {
                  const sup = formatSuperficie(loc.longueur, loc.largeur, loc.superficie);
                  return (
                    <div key={loc.id || loc._id} className="p-3.5 rounded-xl bg-slate-800/60 border border-slate-700/50 hover:border-amber-500/40 transition">
                      <div className="flex items-start justify-between">
                        <div>
                          <p className="font-semibold text-white text-sm">{loc.nom}</p>
                          <p className="text-xs text-slate-400 mt-0.5">
                            {loc.type_local} • Arr. {loc.arrondissement_id || loc.arrondissement}
                            {sup ? ` • ${sup} m²` : ''}
                          </p>
                        </div>
                        <span className="text-amber-400 font-semibold text-xs">{loc.loyer}</span>
                      </div>

                      <div className="flex items-center justify-between mt-3 pt-3 border-t border-slate-700/50">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          loc.statut === 'OCCUPE' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' :
                          loc.statut === 'DISPONIBLE' ? 'bg-blue-500/10 text-blue-400 border border-blue-500/20' : 'bg-red-500/10 text-red-400 border border-red-500/20'
                        }`}>
                          {loc.statut}
                        </span>

                        {canManageLocals && (
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => handleOpenEdit(loc)}
                              className="p-1.5 rounded-lg bg-slate-700/50 hover:bg-amber-500/20 text-slate-300 hover:text-amber-400 transition"
                              title="Modifier"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDelete(loc.id || loc._id)}
                              className="p-1.5 rounded-lg bg-slate-700/50 hover:bg-red-500/20 text-slate-300 hover:text-red-400 transition"
                              title="Supprimer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="text-center py-12">
                  <Building2 className="w-10 h-10 text-slate-600 mx-auto mb-3" />
                  <p className="text-sm text-slate-400 font-medium">Aucune donnée enregistrée</p>
                  <p className="text-xs text-slate-500 mt-1">Utilisez le bouton d'ajout pour peupler le registre.</p>
                </div>
              )}
            </div>
          </div>

          <div className="mt-4 pt-4 border-t border-slate-800">
            <button className="w-full bg-slate-800 hover:bg-slate-700 text-amber-400 py-2.5 rounded-xl text-sm font-semibold transition border border-slate-700">
              Exporter les données (CSV / SIG)
            </button>
          </div>
        </div>
      </div>

      {/* Modale centrée avec arrière-plan flouté et croix rouge de fermeture */}
      {showModal && (
        <div
          onClick={() => setShowModal(false)}
          className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-950/85 backdrop-blur-lg p-4 animate-fade-in"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="local-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-2xl max-h-[calc(100dvh-2rem)] flex flex-col shadow-2xl shadow-black/80 overflow-hidden"
          >
            {/* En-tête avec croix rouge "X" */}
            <div className="sticky top-0 z-20 flex shrink-0 items-center justify-between gap-4 px-6 py-4 border-b border-slate-800 bg-slate-900">
              <h3 id="local-modal-title" className="text-lg font-bold text-white">
                {editingLocal ? 'Modifier les informations du local' : 'Enregistrer un nouveau local'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                aria-label="Fermer le formulaire"
                title="Fermer (Échap)"
                className="shrink-0 w-10 h-10 rounded-full bg-red-600 text-white border-2 border-red-300 flex items-center justify-center transition hover:bg-red-700 hover:scale-105 cursor-pointer shadow-lg shadow-red-950/40"
              >
                <X className="w-5 h-5 stroke-[2.5]" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="min-h-0 flex-1 overflow-y-auto p-6 space-y-4">
              <div>
                <label htmlFor="local-nom" className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">Nom / Référence du Local</label>
                <input
                  type="text"
                  id="local-nom"
                  name="nom"
                  required
                  value={formData.nom}
                  onChange={(e) => setFormData({ ...formData, nom: e.target.value })}
                  placeholder="Ex: Boutique Marché Lalala - #B09"
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white outline-none focus:border-amber-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="local-type" className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">Type de Local</label>
                  <select
                    id="local-type"
                    name="type_local"
                    value={formData.type_local}
                    onChange={(e) => setFormData({
                      ...formData,
                      type_local: e.target.value,
                      activites_autorisees: formData.activites_autorisees.filter((activity) =>
                        defaultActivitiesForType(e.target.value).includes(activity))
                    })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white outline-none focus:border-amber-500"
                  >
                    <option value="COMMERCE">Commerce</option>
                    <option value="BUREAU">Bureau</option>
                    <option value="MAGASIN">Magasin</option>
                    <option value="MARCHE">Espace Marché</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="local-statut" className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">Statut</label>
                  <select
                    id="local-statut"
                    name="statut"
                    value={formData.statut}
                    onChange={(e) => setFormData({ ...formData, statut: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white outline-none focus:border-amber-500"
                  >
                    <option value="DISPONIBLE">Disponible</option>
                    {editingLocal && (
                      <>
                        <option value="OCCUPE">Occupé</option>
                        <option value="RETARD">En retard de paiement</option>
                      </>
                    )}
                  </select>
                </div>
              </div>

              <fieldset className="space-y-3 rounded-xl border border-slate-700 bg-slate-800/50 p-4">
                <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-amber-400">
                  Activités autorisées pour ce local
                </legend>
                <p className="text-xs text-slate-400">
                  Cochez uniquement les usages confirmés par la mairie. Le type du local fixe les activités possibles; cette liste peut en restreindre davantage l’usage.
                </p>
                {editingLocal && !formData.activites_autorisees_configurees && (
                  <p className="rounded-lg bg-amber-500/10 p-3 text-xs text-amber-200">
                    Les choix précochés sont une suggestion basée sur le type de ce local. Vérifiez-les avant d’enregistrer pour déclarer ses usages autorisés.
                  </p>
                )}
                <div className="grid gap-2 sm:grid-cols-2">
                  {ACTIVITY_OPTIONS.map((activity) => (
                    <label key={activity.value} className="flex items-center gap-2 text-sm text-slate-200">
                      <input
                        type="checkbox"
                        checked={formData.activites_autorisees.includes(activity.value)}
                        disabled={!defaultActivitiesForType(formData.type_local).includes(activity.value)}
                        onChange={(event) => setFormData((current) => ({
                          ...current,
                          activites_autorisees: event.target.checked
                            ? [...current.activites_autorisees, activity.value]
                            : current.activites_autorisees.filter((value) => value !== activity.value)
                        }))}
                        className="h-4 w-4 accent-amber-500 disabled:cursor-not-allowed disabled:opacity-40"
                      />
                      <span className={!defaultActivitiesForType(formData.type_local).includes(activity.value) ? 'text-slate-500' : ''}>
                        {activity.label}
                      </span>
                    </label>
                  ))}
                </div>
                {formData.activites_autorisees.length === 0 && (
                  <p className="text-xs text-red-300">Autorisez au moins une activité pour rendre ce local accessible aux demandes.</p>
                )}
              </fieldset>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="local-arrondissement" className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">Arrondissement ID</label>
                  <select
                    id="local-arrondissement"
                    name="arrondissement_id"
                    value={formData.arrondissement_id}
                    onChange={(e) => setFormData({ ...formData, arrondissement_id: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white outline-none focus:border-amber-500"
                  >
                    <option value="1">1er Arrondissement</option>
                    <option value="2">2e Arrondissement</option>
                    <option value="3">3e Arrondissement</option>
                    <option value="4">4e Arrondissement</option>
                    <option value="5">5e Arrondissement</option>
                    <option value="6">6e Arrondissement</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="local-loyer" className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">Loyer Mensuel</label>
                  <input
                    type="text"
                    id="local-loyer"
                    name="loyer"
                    required
                    value={formData.loyer}
                    onChange={(e) => setFormData({ ...formData, loyer: e.target.value })}
                    placeholder="Ex: 150,000 FCFA"
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              {/* Longueur, Largeur et Superficie auto-calculée en m² */}
              <div className="p-3.5 rounded-xl bg-slate-800/50 border border-slate-700/70 space-y-2.5">
                <span className="block text-xs font-semibold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                  <Ruler className="w-4 h-4" /> Dimensions &amp; Superficie (calcul automatique)
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="local-longueur" className="block text-xs font-semibold text-slate-300 mb-1">Longueur (m)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      id="local-longueur"
                      name="longueur"
                      required
                      value={formData.longueur}
                      onChange={(e) => handleDimensionChange('longueur', e.target.value)}
                      placeholder="Ex: 6.5"
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label htmlFor="local-largeur" className="block text-xs font-semibold text-slate-300 mb-1">Largeur (m)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      id="local-largeur"
                      name="largeur"
                      required
                      value={formData.largeur}
                      onChange={(e) => handleDimensionChange('largeur', e.target.value)}
                      placeholder="Ex: 4.0"
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label htmlFor="local-superficie" className="block text-xs font-semibold text-emerald-400 mb-1 flex items-center gap-1">
                      <Maximize2 className="w-3.5 h-3.5" /> Superficie
                    </label>
                    <input
                      type="text"
                      id="local-superficie"
                      name="superficie"
                      readOnly
                      value={formData.superficie ? `${formData.superficie} m²` : '—'}
                      className="w-full bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-3.5 py-2 text-sm font-bold text-emerald-300 outline-none cursor-not-allowed"
                    />
                  </div>
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold uppercase tracking-wider text-amber-400 mb-1 flex items-center gap-1.5">
                  <MapPin className="w-4 h-4" /> Cliquez sur la carte pour positionner le local :
                </span>
                <div className="w-full h-52 rounded-xl overflow-hidden border border-slate-700 relative z-0">
                  <MapContainer
                    center={[modalLat, modalLng]}
                    zoom={14}
                    style={{ width: '100%', height: '100%' }}
                    dragging={true}
                    scrollWheelZoom={true}
                  >
                    <TileLayer
                      url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                    />
                    <ModalMapController arrondissement_id={formData.arrondissement_id} />
                    <ClickableMapSelector
                      onSelect={(lat, lng) => setFormData((previous) => ({
                        ...previous,
                        lat: parseFloat(lat.toFixed(4)),
                        lng: parseFloat(lng.toFixed(4))
                      }))}
                    />
                    <Marker position={[modalLat, modalLng]} />
                  </MapContainer>
                </div>
                <p className="text-[11px] text-slate-400 mt-1 italic">
                  💡 Le changement d'arrondissement recentre automatiquement la mini-carte sur la zone correspondante.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="local-lat" className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">Latitude GPS</label>
                  <input
                    type="number"
                    step="0.0001"
                    id="local-lat"
                    name="lat"
                    readOnly
                    value={formData.lat}
                    className="w-full bg-slate-800/80 border border-slate-700 rounded-xl px-4 py-2 text-sm text-slate-300 outline-none cursor-not-allowed"
                  />
                </div>
                <div>
                  <label htmlFor="local-lng" className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">Longitude GPS</label>
                  <input
                    type="number"
                    step="0.0001"
                    id="local-lng"
                    name="lng"
                    readOnly
                    value={formData.lng}
                    className="w-full bg-slate-800/80 border border-slate-700 rounded-xl px-4 py-2 text-sm text-slate-300 outline-none cursor-not-allowed"
                  />
                </div>
              </div>

              <div className="sticky bottom-0 flex items-center justify-end gap-3 -mx-6 -mb-6 mt-6 border-t border-slate-800 bg-slate-900 px-6 py-4">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl text-sm font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={formData.activites_autorisees.length === 0}
                  className="px-5 py-2 rounded-xl text-sm font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 transition shadow-lg shadow-amber-500/20"
                >
                  {editingLocal ? 'Mettre à jour' : 'Enregistrer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}