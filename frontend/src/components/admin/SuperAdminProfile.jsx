import { useEffect, useRef, useState } from 'react';
import { Camera, LoaderCircle, Save, UserCircle, X } from 'lucide-react';
import { apiFetch } from '../../services/api';

const API_BASE = 'http://localhost:5000';

export default function SuperAdminProfile({ onClose, onUpdated }) {
  const [profile, setProfile] = useState({
    nom: '',
    prenom: '',
    email: '',
    telephone: '',
    adresse: '',
    profile_photo_url: '',
    role: '',
    arrondissement_id: '',
    arrondissement_nom: ''
  });
  const [photo, setPhoto] = useState(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [removePhoto, setRemovePhoto] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef(null);

  useEffect(() => {
    let active = true;
    const loadProfile = async () => {
      try {
        const response = await apiFetch(`${API_BASE}/api/v1/auth/profile`);
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || 'Impossible de charger votre profil.');
        if (active) setProfile(data.data);
      } catch (loadError) {
        if (active) setError(loadError.message || 'Erreur lors du chargement du profil.');
      } finally {
        if (active) setLoading(false);
      }
    };
    loadProfile();
    return () => {
      active = false;
    };
  }, []);

  const handlePhotoChange = (event) => {
    const selected = event.target.files?.[0] || null;
    if (!selected) return;
    if (!selected.type.startsWith('image/')) {
      setError('Choisissez un fichier image valide.');
      event.target.value = '';
      return;
    }
    if (selected.size > 5 * 1024 * 1024) {
      setError('La photo ne doit pas dépasser 5 Mo.');
      event.target.value = '';
      return;
    }
    setError('');
    setPhoto(selected);
    setPhotoPreview(URL.createObjectURL(selected));
    setRemovePhoto(false);
  };

  useEffect(() => {
    if (!photoPreview.startsWith('blob:')) return undefined;
    return () => URL.revokeObjectURL(photoPreview);
  }, [photoPreview]);

  const saveProfile = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');

    try {
      const formData = new FormData();
      formData.set('nom', String(profile.nom || '').trim());
      formData.set('prenom', String(profile.prenom || '').trim());
      formData.set('email', String(profile.email || '').trim());
      formData.set('telephone', String(profile.telephone || '').trim());
      formData.set('adresse', String(profile.adresse || '').trim());
      formData.set('remove_photo', String(removePhoto));
      if (photo) formData.set('photo', photo);

      const response = await apiFetch(`${API_BASE}/api/v1/auth/profile`, {
        method: 'PUT',
        body: formData
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'La mise à jour du profil a échoué.');

      onUpdated?.(data.data);
      onClose();
    } catch (saveError) {
      setError(saveError.message || 'Erreur lors de la mise à jour du profil.');
    } finally {
      setSaving(false);
    }
  };

  const previewUrl = photoPreview || (
    removePhoto || !profile.profile_photo_url ? '' : `${API_BASE}${profile.profile_photo_url}`
  );

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-slate-950/85 p-4 backdrop-blur-md"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="super-admin-profile-title"
        className="my-8 w-full max-w-2xl rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl"
      >
        <header className="mb-6 flex items-start justify-between gap-4">
          <div>
            <h2 id="super-admin-profile-title" className="text-xl font-bold text-white">Mon profil</h2>
            <p className="mt-1 text-sm text-slate-400">Gérez vos coordonnées et votre photo de profil.</p>
          </div>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Fermer" className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </header>

        {error && <p role="alert" className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-400">
            <LoaderCircle className="h-4 w-4 animate-spin" /> Chargement du profil…
          </div>
        ) : (
          <form onSubmit={saveProfile} className="space-y-5">
            <div className="flex flex-col items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-5 sm:flex-row">
              <div className="flex h-24 w-24 flex-shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-amber-500/40 bg-amber-500/10 text-amber-400">
                {previewUrl ? <img src={previewUrl} alt="Aperçu de la photo de profil" className="h-full w-full object-cover" /> : <UserCircle className="h-12 w-12" />}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                <input ref={fileInputRef} type="file" accept="image/*" onChange={handlePhotoChange} className="sr-only" />
                <button type="button" onClick={() => fileInputRef.current?.click()} className="inline-flex items-center gap-2 rounded-xl bg-slate-800 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700">
                  <Camera className="h-4 w-4 text-amber-400" /> Choisir une photo
                </button>
                {(profile.profile_photo_url || photo) && (
                  <button
                    type="button"
                    onClick={() => {
                      setPhoto(null);
                      setPhotoPreview('');
                      setRemovePhoto(true);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    className="rounded-xl px-3 py-2 text-sm text-red-300 hover:bg-red-500/10"
                  >
                    Supprimer la photo
                  </button>
                )}
                <p className="w-full text-center text-xs text-slate-500 sm:text-left">Image JPG, PNG ou autre format image — 5 Mo maximum.</p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-1.5 text-sm text-slate-300">
                Prénom
                <input required maxLength={100} value={profile.prenom || ''} onChange={(event) => setProfile({ ...profile, prenom: event.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-white outline-none focus:border-amber-500" />
              </label>
              <label className="space-y-1.5 text-sm text-slate-300">
                Nom
                <input required maxLength={100} value={profile.nom || ''} onChange={(event) => setProfile({ ...profile, nom: event.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-white outline-none focus:border-amber-500" />
              </label>
              <label className="space-y-1.5 text-sm text-slate-300">
                Adresse e-mail
                <input required type="email" maxLength={254} value={profile.email || ''} onChange={(event) => setProfile({ ...profile, email: event.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-white outline-none focus:border-amber-500" />
              </label>
              <label className="space-y-1.5 text-sm text-slate-300">
                Téléphone
                <input type="tel" maxLength={30} value={profile.telephone || ''} onChange={(event) => setProfile({ ...profile, telephone: event.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-white outline-none focus:border-amber-500" />
              </label>
              <label className="space-y-1.5 text-sm text-slate-300 sm:col-span-2">
                Adresse professionnelle
                <input maxLength={255} value={profile.adresse || ''} onChange={(event) => setProfile({ ...profile, adresse: event.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-white outline-none focus:border-amber-500" />
              </label>
              <div className="space-y-1.5 text-sm text-slate-300 sm:col-span-2">
                Rôle
                <p className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2.5 font-semibold text-amber-400">
                  {profile.role === 'AGENT_MUNICIPAL' ? 'Agent municipal' : profile.role || 'Rôle non renseigné'} — non modifiable
                </p>
              </div>
              {profile.role === 'AGENT_MUNICIPAL' && (
                <div className="space-y-1.5 text-sm text-slate-300 sm:col-span-2">
                  Arrondissement affecté
                  <p className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2.5 font-semibold text-amber-400">
                    {profile.arrondissement_nom || `Arrondissement n°${profile.arrondissement_id}`} — non modifiable
                  </p>
                </div>
              )}
            </div>

            <footer className="flex justify-end gap-3 border-t border-slate-800 pt-4">
              <button type="button" onClick={onClose} disabled={saving} className="rounded-xl bg-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-700">Annuler</button>
              <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50">
                {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {saving ? 'Enregistrement…' : 'Enregistrer'}
              </button>
            </footer>
          </form>
        )}
      </section>
    </div>
  );
}
