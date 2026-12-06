import { useEffect, useState } from 'react';
import { RefreshCw, Users } from 'lucide-react';
import { apiFetch } from '../../services/api';

const formatLastSeen = (lastSeen) => {
  if (!lastSeen) return 'Jamais connecté';

  const date = new Date(lastSeen);
  if (Number.isNaN(date.getTime())) return 'Activité inconnue';

  const elapsedSeconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  const relativeTime = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' });

  if (elapsedSeconds < 60) return `Vu ${relativeTime.format(-elapsedSeconds, 'second')}`;
  if (elapsedSeconds < 3600) return `Vu ${relativeTime.format(-Math.floor(elapsedSeconds / 60), 'minute')}`;
  if (elapsedSeconds < 86400) return `Vu ${relativeTime.format(-Math.floor(elapsedSeconds / 3600), 'hour')}`;
  return `Vu ${relativeTime.format(-Math.floor(elapsedSeconds / 86400), 'day')}`;
};

export default function UserPresence({ selectedArrondissement }) {
  const [users, setUsers] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  const fetchUsers = async () => {
    setIsLoading(true);
    setErrorMessage('');
    try {
      const response = await apiFetch('http://localhost:5000/api/v1/utilisateurs', {
        headers: { 'Content-Type': 'application/json' }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Impossible de charger la présence des utilisateurs.');

      const userList = data.data || data;
      if (!Array.isArray(userList)) throw new Error('Réponse invalide lors du chargement des utilisateurs.');
      setUsers(userList);
    } catch (error) {
      console.error('Erreur chargement de la présence des utilisateurs :', error);
      setErrorMessage('Impossible de charger la présence des utilisateurs.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const initialFetch = window.setTimeout(fetchUsers, 0);
    const refreshInterval = window.setInterval(fetchUsers, 60 * 1000);

    return () => {
      window.clearTimeout(initialFetch);
      window.clearInterval(refreshInterval);
    };
  }, []);

  const visibleUsers = users
    .filter((user) => !user.archived_at)
    .filter((user) => selectedArrondissement === 'ALL' || String(user.arrondissement_id) === String(selectedArrondissement))
    .sort((a, b) => Number(b.is_online) - Number(a.is_online) || new Date(b.last_seen || 0) - new Date(a.last_seen || 0));
  const onlineCount = visibleUsers.filter((user) => Number(user.is_online) === 1).length;

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-xl" aria-labelledby="user-presence-title">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-2 text-emerald-400">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <h3 id="user-presence-title" className="font-bold text-white">Présence des utilisateurs</h3>
            <p className="text-xs text-slate-400">
              {selectedArrondissement === 'ALL' ? 'Tous les arrondissements' : `Arrondissement n°${selectedArrondissement}`}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
            {onlineCount} en ligne
          </span>
          <span className="text-xs text-slate-400">{visibleUsers.length} compte(s)</span>
          <button
            type="button"
            onClick={fetchUsers}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-300 transition hover:bg-slate-800 disabled:cursor-wait disabled:opacity-50"
            title="Actualiser la présence"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
        </div>
      </div>

      {errorMessage ? (
        <p role="alert" className="rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {errorMessage}
        </p>
      ) : isLoading && users.length === 0 ? (
        <p className="py-4 text-center text-sm text-slate-400">Chargement de la présence…</p>
      ) : visibleUsers.length === 0 ? (
        <p className="py-4 text-center text-sm text-slate-400">Aucun utilisateur pour cet arrondissement.</p>
      ) : (
        <div className="grid max-h-60 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 xl:grid-cols-3">
          {visibleUsers.map((presenceUser) => {
            const isOnline = Number(presenceUser.is_online) === 1;
            const name = [presenceUser.prenom, presenceUser.nom].filter(Boolean).join(' ') || presenceUser.email;
            return (
              <div key={presenceUser.id} className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-100">{name}</p>
                  <p className="truncate text-[11px] text-slate-500">
                    {presenceUser.role || presenceUser.type_entite || 'Utilisateur'} · Arr. {presenceUser.arrondissement_id ?? '—'}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${isOnline ? 'text-emerald-400' : 'text-slate-400'}`}>
                    <span className={`h-2 w-2 rounded-full ${isOnline ? 'bg-emerald-500' : 'bg-slate-600'}`} />
                    {isOnline ? 'En ligne' : 'Hors ligne'}
                  </span>
                  <p className="text-[10px] text-slate-500">{formatLastSeen(presenceUser.last_seen)}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
