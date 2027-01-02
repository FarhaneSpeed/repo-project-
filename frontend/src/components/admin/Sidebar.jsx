import communeName from '../../services/commune';
import { LayoutDashboard, Map, FileText, Users, LogOut, Building2, Mail, ClipboardCheck, CreditCard } from 'lucide-react';

export default function Sidebar({ activeTab, setActiveTab, onLogout, user, width = 260, unreadMessagesCount = 0 }) {
  const allMenuItems = [
    { id: 'dashboard', label: "Vue d'ensemble", icon: LayoutDashboard },
    { id: 'map', label: 'Carte SIG & Locaux', icon: Map },
    { id: 'baux', label: 'Suivi des Baux', icon: FileText },
    { id: 'paiements', label: 'Suivi des paiements', icon: CreditCard },
    { id: 'agent', label: 'Espace agent', icon: ClipboardCheck },
    { id: 'agent_review', label: 'Propositions agents', icon: ClipboardCheck },
    { id: 'users', label: 'Gestion Utilisateurs', icon: Users },
    { id: 'messagerie', label: 'Messagerie municipale', icon: Mail },
  ];
  const isMunicipalAgent = String(user?.role || '').toUpperCase() === 'AGENT_MUNICIPAL';
  const menuItems = isMunicipalAgent
    ? allMenuItems.filter((item) => ['map', 'baux', 'agent'].includes(item.id))
    : allMenuItems.filter((item) => item.id !== 'agent');

  const showLabels = width >= 170;

  return (
    <aside className="w-full h-full bg-slate-900 border-r border-slate-800 flex flex-col justify-between select-none">
      <div>
        {/* En-tête de la Sidebar */}
        <div className="p-6 flex items-center gap-3 border-b border-slate-800 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-500 flex-shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          {showLabels && (
            <div className="overflow-hidden min-w-0">
              <h1 className="text-base font-bold text-white tracking-wide truncate">Mairie de {communeName()}</h1>
              <p className="text-xs text-slate-400 truncate">Locaux Municipaux</p>
            </div>
          )}
        </div>

        {/* Liste des liens de navigation */}
        <nav className="p-4 space-y-2">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3.5 px-3.5 py-3 rounded-xl font-medium transition text-sm min-w-0 ${
                  isActive
                    ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/20 font-semibold'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                }`}
                title={!showLabels ? item.label : ''}
              >
                <span className="relative flex-shrink-0">
                  <Icon className={`w-5 h-5 ${isActive ? 'text-slate-950' : 'text-amber-500'}`} />
                  {item.id === 'messagerie' && unreadMessagesCount > 0 && (
                    showLabels
                      ? <span className="absolute -right-1 -top-1 h-2.5 w-2.5 animate-pulse rounded-full bg-red-500 ring-2 ring-slate-900" />
                      : <span className="absolute -right-2 -top-2 flex h-4 min-w-4 animate-pulse items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-bold leading-none text-white">{unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}</span>
                  )}
                </span>
                {showLabels && <span className="truncate">{item.label}</span>}
                {item.id === 'messagerie' && unreadMessagesCount > 0 && showLabels && (
                  <span className={`ml-auto rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    isActive ? 'bg-slate-950/15 text-slate-950' : 'bg-red-500/15 text-red-300'
                  }`}>
                    {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bouton de déconnexion */}
      <div className="p-4 border-t border-slate-800">
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center gap-3.5 px-3.5 py-3 rounded-xl font-medium text-red-400 hover:bg-red-500/10 hover:text-red-300 transition text-sm min-w-0"
          title={!showLabels ? 'Déconnexion' : ''}
        >
          <LogOut className="w-5 h-5 flex-shrink-0" />
          {showLabels && <span className="truncate">Déconnexion</span>}
        </button>
      </div>
    </aside>
  );
}