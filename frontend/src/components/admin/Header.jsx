import { Bell, MapPin, UserCircle } from 'lucide-react';

export default function Header({ user, selectedArrondissement, setSelectedArrondissement, onProfileClick, onMessagesClick, unreadMessagesCount = 0 }) {
  const isMunicipalAgent = String(user?.role || '').toUpperCase() === 'AGENT_MUNICIPAL';
  const arrondissementNames = {
    1: '1er Arrondissement',
    2: '2e Arrondissement',
    3: '3e Arrondissement',
    4: '4e Arrondissement',
    5: '5e Arrondissement',
    6: '6e Arrondissement'
  };

  return (
    <header className="bg-slate-900 border-b border-slate-800 h-20 px-8 flex items-center justify-between text-white">
      <div aria-hidden="true" />

      <div className="flex items-center gap-6">
        <div className="flex items-center gap-2 bg-slate-800 px-3 py-2 rounded-xl border border-slate-700">
          <MapPin className="w-4 h-4 text-amber-500" />
          {isMunicipalAgent ? (
            <span className="text-sm font-medium text-white">
              {arrondissementNames[user?.arrondissement_id] || `Arrondissement n°${user?.arrondissement_id}`}
            </span>
          ) : (
            <select
              id="arrondissement-select"
              name="arrondissement"
              value={selectedArrondissement}
              onChange={(e) => setSelectedArrondissement(e.target.value)}
              className="bg-transparent border-none outline-none text-sm text-white cursor-pointer"
            >
              <option value="ALL" className="bg-slate-900">🌐 Vue d'ensemble (Commune)</option>
              <option value="1" className="bg-slate-900">1er Arrondissement</option>
              <option value="2" className="bg-slate-900">2e Arrondissement</option>
              <option value="3" className="bg-slate-900">3e Arrondissement</option>
              <option value="4" className="bg-slate-900">4e Arrondissement</option>
              <option value="5" className="bg-slate-900">5e Arrondissement</option>
              <option value="6" className="bg-slate-900">6e Arrondissement</option>
            </select>
          )}
        </div>

        {!isMunicipalAgent && <button
          type="button"
          onClick={onMessagesClick}
          aria-label={`Ouvrir la messagerie municipale, ${unreadMessagesCount} message${unreadMessagesCount === 1 ? '' : 's'} non lu${unreadMessagesCount === 1 ? '' : 's'} par les commerçants`}
          title="Ouvrir la messagerie municipale"
          className="relative p-2 rounded-xl bg-slate-800 hover:bg-slate-700 transition text-slate-300 hover:text-white"
        >
          <Bell className="w-5 h-5" />
          {unreadMessagesCount > 0 && (
            <span className="absolute -right-2 -top-2 flex h-4 min-w-4 animate-pulse items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-bold leading-none text-white ring-2 ring-slate-900">
              {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
            </span>
          )}
        </button>}

        {!isMunicipalAgent && <button
          type="button"
          onClick={onProfileClick}
          aria-label="Modifier mon profil Super-Admin"
          title="Modifier mon profil"
          className="flex items-center gap-3 rounded-xl border-l border-slate-800 pl-4 text-left transition hover:bg-slate-800/60 focus:outline-none focus:ring-2 focus:ring-amber-500"
        >
          <div className="relative flex h-10 w-10 items-center justify-center overflow-hidden rounded-full border border-amber-500/30 bg-amber-500/10 font-bold text-amber-500">
            {user?.profile_photo_url ? (
              <img src={`http://localhost:5000${user.profile_photo_url}`} alt="" className="h-full w-full object-cover" />
            ) : (
              <UserCircle className="h-6 w-6" />
            )}
            <span
              className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-slate-900 bg-emerald-500"
              title="En ligne"
            />
          </div>
          <div>
            <p className="text-sm font-semibold text-white">{[user?.prenom, user?.nom].filter(Boolean).join(' ') || 'Super Admin'}</p>
            <p className="text-xs text-amber-400">{user?.role || 'SUPER_ADMIN'} · Mon profil</p>
          </div>
        </button>}
      </div>
    </header>
  );
}