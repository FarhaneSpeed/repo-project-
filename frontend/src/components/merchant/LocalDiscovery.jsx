import { useEffect, useMemo } from 'react';
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import { Building2, MapPin, Ruler } from 'lucide-react';

const API_BASE = 'http://localhost:5000';
const LIBREVILLE_CENTER = [0.3901, 9.4536];

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

const isMappable = (local) => (
  local.lat !== null && local.lat !== undefined && local.lat !== '' &&
  local.lng !== null && local.lng !== undefined && local.lng !== '' &&
  Number.isFinite(Number(local.lat)) && Number.isFinite(Number(local.lng))
);

function SelectedLocalView({ local }) {
  const map = useMap();

  useEffect(() => {
    if (local && isMappable(local)) {
      map.flyTo([Number(local.lat), Number(local.lng)], Math.max(map.getZoom(), 15), { duration: 0.5 });
    }
  }, [local, map]);

  return null;
}

function LocalBoundsView({ locals }) {
  const map = useMap();

  useEffect(() => {
    const coordinates = locals.map((local) => [Number(local.lat), Number(local.lng)]);
    if (coordinates.length > 1) {
      map.fitBounds(L.latLngBounds(coordinates), { padding: [28, 28], maxZoom: 14 });
    } else if (coordinates.length === 1) {
      map.setView(coordinates[0], 14);
    }
  }, [locals, map]);

  return null;
}

function photoUrl(photo) {
  const value = typeof photo === 'string' ? photo : photo?.url || photo?.path || '';
  if (!value) return '';
  if (/^https?:\/\//i.test(value)) return value;
  return `${API_BASE}/${String(value).replace(/\\/g, '/').replace(/^\/+/, '')}`;
}

function formatAmount(value) {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  const amount = Number(value);
  return Number.isFinite(amount)
    ? new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(amount).replace(/[\u00a0\u202f]/g, ' ')
    : null;
}

function formatRent(value) {
  const amount = formatAmount(value);
  return amount === null ? 'Loyer non renseigné' : `${amount} FCFA / mois`;
}

function formatLocalType(value) {
  const labels = {
    COMMERCE: 'Commerce',
    BUREAU: 'Bureau',
    MAGASIN: 'Magasin',
    MARCHE: 'Espace marché'
  };
  return labels[String(value || '').toUpperCase()] || value || 'Type non renseigné';
}

function formatSurface(local) {
  const surface = Number(local.superficie) ||
    (Number(local.longueur) > 0 && Number(local.largeur) > 0
      ? Number(local.longueur) * Number(local.largeur)
      : 0);
  return surface > 0 ? `${surface.toLocaleString('fr-FR')} m²` : 'Surface non renseignée';
}

export default function LocalDiscovery({
  locals,
  activities,
  activityCategory,
  onActivityChange,
  selectedLocalId,
  onSelectLocal
}) {
  const compatibleLocals = useMemo(() => (
    activityCategory
      ? locals.filter((local) => (local.activites_compatibles || []).includes(activityCategory))
      : []
  ), [activityCategory, locals]);
  const mappedLocals = useMemo(() => compatibleLocals.filter(isMappable), [compatibleLocals]);
  const selectedLocal = compatibleLocals.find((local) => String(local.id) === String(selectedLocalId));
  const activityLabel = activities.find((activity) => activity.value === activityCategory)?.label;

  return (
    <section className="space-y-4">
      <label className="block space-y-1.5 text-sm text-slate-300">
        Quel type d’activité souhaitez-vous exercer ?
        <select
          required
          value={activityCategory}
          onChange={(event) => onActivityChange(event.target.value)}
          className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-white"
        >
          <option value="">Choisissez une catégorie d’activité</option>
          {activities.map((activity) => (
            <option key={activity.value} value={activity.value}>{activity.label}</option>
          ))}
        </select>
      </label>

      <div className="rounded-xl border border-slate-700 bg-slate-950/60 p-3 text-sm text-slate-300">
        Vous pouvez choisir uniquement un local dont les activités autorisées ont été confirmées par la mairie. Les autres restent visibles à titre indicatif, mais doivent d’abord être vérifiés par un administrateur.
      </div>

      {!activityCategory ? (
        <p className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-sm text-slate-400">
          Choisissez d’abord votre activité pour afficher les locaux adaptés.
        </p>
      ) : compatibleLocals.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-sm text-slate-400">
          Aucun local disponible n’est actuellement proposé pour cette catégorie d’activité.
        </p>
      ) : (
        <>
          <div className="overflow-hidden rounded-2xl border border-slate-700">
            <MapContainer
              center={mappedLocals.length ? [Number(mappedLocals[0].lat), Number(mappedLocals[0].lng)] : LIBREVILLE_CENTER}
              zoom={mappedLocals.length ? 14 : 12}
              scrollWheelZoom={false}
              style={{ width: '100%', height: '300px' }}
            >
              <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
              <LocalBoundsView locals={mappedLocals} />
              <SelectedLocalView local={selectedLocal} />
              {mappedLocals.map((local) => (
                <Marker
                  key={local.id}
                  position={[Number(local.lat), Number(local.lng)]}
                  eventHandlers={{
                    click: () => {
                      if (local.activites_autorisees_configurees) onSelectLocal(String(local.id));
                    }
                  }}
                >
                  <Popup>
                    <strong>{local.nom}</strong>
                    <br />
                    {local.arrondissement_nom || `Arrondissement ${local.arrondissement_id}`}
                    <br />
                    {formatRent(local.loyer)}
                    <br />
                    {local.activites_autorisees_configurees ? (
                      <button type="button" onClick={() => onSelectLocal(String(local.id))}>
                        Choisir ce local
                      </button>
                    ) : 'Usages à confirmer par la mairie'}
                  </Popup>
                </Marker>
              ))}
            </MapContainer>
          </div>
          {mappedLocals.length < compatibleLocals.length && (
            <p className="text-xs text-slate-500">
              Certains locaux n’ont pas encore de coordonnées cartographiques; ils restent consultables ci-dessous.
            </p>
          )}

          <div className="grid gap-3 md:grid-cols-2">
            {compatibleLocals.map((local) => {
              const isSelected = String(local.id) === String(selectedLocalId);
              const firstPhoto = (local.photos || []).map(photoUrl).find(Boolean);
              return (
                <button
                  key={local.id}
                  type="button"
                  onClick={() => onSelectLocal(String(local.id))}
                  disabled={!local.activites_autorisees_configurees}
                  aria-pressed={isSelected}
                  className={`overflow-hidden rounded-xl border text-left transition ${
                    isSelected
                      ? 'border-amber-400 bg-amber-500/10 ring-1 ring-amber-400'
                      : local.activites_autorisees_configurees
                        ? 'border-slate-700 bg-slate-950/60 hover:border-slate-500'
                        : 'cursor-not-allowed border-slate-800 bg-slate-950/40 opacity-75'
                  }`}
                >
                  {firstPhoto ? (
                    <img src={firstPhoto} alt={`Vue du local ${local.nom}`} className="h-36 w-full object-cover" />
                  ) : (
                    <div className="flex h-28 items-center justify-center bg-slate-800/80 text-slate-500">
                      <Building2 className="h-9 w-9" aria-hidden="true" />
                      <span className="sr-only">Aucune photo renseignée</span>
                    </div>
                  )}
                  <div className="space-y-2 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <span className="font-semibold text-white">{local.nom}</span>
                      <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${
                        local.activites_autorisees_configurees
                          ? 'bg-emerald-500/10 text-emerald-300'
                          : 'bg-amber-500/10 text-amber-200'
                      }`}>
                        {local.activites_autorisees_configurees ? 'Usage autorisé' : 'À confirmer'}
                      </span>
                    </div>
                    <p className="flex items-center gap-1.5 text-sm text-slate-300">
                      <MapPin className="h-4 w-4 shrink-0 text-amber-400" />
                      {local.adresse || local.arrondissement_nom || `Arrondissement ${local.arrondissement_id}`}
                    </p>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
                      <span>{formatLocalType(local.type_local)}</span>
                      <span className="inline-flex items-center gap-1">
                        <Ruler className="h-3.5 w-3.5" />{formatSurface(local)}
                      </span>
                      <span>{formatRent(local.loyer)}</span>
                    </div>
                    <p className="text-xs text-slate-300">
                      Activité choisie : <span className="font-medium text-emerald-300">{activityLabel}</span>
                    </p>
                    {local.description && (
                      <p className="line-clamp-3 text-sm text-slate-400">{local.description}</p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
