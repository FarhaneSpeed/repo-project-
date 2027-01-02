import communeName from '../../services/commune';
import { useState, useEffect, useRef, useCallback } from 'react';
import Sidebar from '../../components/admin/Sidebar';
import Header from '../../components/admin/Header';
import KpiCards from '../../components/admin/KpiCards';
import MapManagement from '../../components/admin/MapManagement';
import BauxManagement from '../../components/admin/BauxManagement';
import UsersManagement from '../../components/admin/UsersManagement';
import MunicipalMessaging from '../../components/admin/MunicipalMessaging';
import SuperAdminProfile from '../../components/admin/SuperAdminProfile';
import AgentWorkspace from '../../components/admin/AgentWorkspace';
import PaymentsManagement from '../../components/admin/PaymentsManagement';
import { AlertTriangle, FileText, CheckCircle, ArrowUpRight, GripVertical } from 'lucide-react';
import { apiFetch } from '../../services/api';

const MIN_SIDEBAR_WIDTH = 220;
const MAX_SIDEBAR_WIDTH = 420;
const DEFAULT_SIDEBAR_WIDTH = 260;

export default function SuperAdminDashboard({ user, onLogout, onUserUpdated }) {
  const isMunicipalAgent = String(user?.role || '').toUpperCase() === 'AGENT_MUNICIPAL';
  const [activeTab, setActiveTab] = useState(isMunicipalAgent ? 'agent' : 'dashboard');
  const [selectedArrondissement, setSelectedArrondissement] = useState(
    isMunicipalAgent ? String(user?.arrondissement_id || '') : 'ALL'
  );
  const [sidebarWidth, setSidebarWidth] = useState(DEFAULT_SIDEBAR_WIDTH);
  const [isResizing, setIsResizing] = useState(false);
  const [expiringLeases, setExpiringLeases] = useState([]);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
  const [isProfileOpen, setIsProfileOpen] = useState(false);

  const startXRef = useRef(0);
  const startWidthRef = useRef(DEFAULT_SIDEBAR_WIDTH);

  const handleMouseMove = useCallback(
    (e) => {
      if (!isResizing) return;
      const delta = e.clientX - startXRef.current;
      const nextWidth = Math.min(
        MAX_SIDEBAR_WIDTH,
        Math.max(MIN_SIDEBAR_WIDTH, startWidthRef.current + delta)
      );
      setSidebarWidth(nextWidth);
    },
    [isResizing]
  );

  const handleMouseUp = useCallback(() => {
    if (!isResizing) return;
    setIsResizing(false);
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
  }, [isResizing]);

  useEffect(() => {
    if (!isResizing) return;
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing, handleMouseMove, handleMouseUp]);

  const startResizing = (e) => {
    e.preventDefault();
    startXRef.current = e.clientX;
    startWidthRef.current = sidebarWidth;
    setIsResizing(true);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  };

  const refreshUnreadMessagesCount = useCallback(async () => {
    try {
      const response = await apiFetch('http://localhost:5000/api/v1/messagerie/admin/messages/unread-count');
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Impossible de vérifier les messages non lus.');
      setUnreadMessagesCount(Number(data.unreadCount) || 0);
    } catch (error) {
      console.error('Erreur actualisation des messages non lus :', error);
    }
  }, []);

  const handleUnreadMessagesCountChange = useCallback((count) => {
    setUnreadMessagesCount(Number(count) || 0);
  }, []);

  useEffect(() => {
    if (isMunicipalAgent) return undefined;
    const timerId = window.setTimeout(refreshUnreadMessagesCount, 0);
    const intervalId = window.setInterval(refreshUnreadMessagesCount, 20000);
    return () => {
      window.clearTimeout(timerId);
      window.clearInterval(intervalId);
    };
  }, [isMunicipalAgent, refreshUnreadMessagesCount]);

  useEffect(() => {
    let isMounted = true;
    const fetchExpiringLeases = async () => {
      try {
        const res = await apiFetch('http://localhost:5000/api/v1/baux', {
          headers: { 'Content-Type': 'application/json' }
        });
        if (!res.ok || !isMounted) return;
        const json = await res.json();
        const list = json.data || json.baux || [];
        const now = new Date();
        const threshold = new Date();
        threshold.setMonth(threshold.getMonth() + 3);

        const soon = list
          .filter((b) => {
            if (!b.date_fin || b.statut === 'RESILIE') return false;
            if (
              selectedArrondissement !== 'ALL' &&
              String(b.arrondissement_id) !== String(selectedArrondissement)
            ) {
              return false;
            }
            const end = new Date(b.date_fin);
            return !Number.isNaN(end.getTime()) && end >= now && end <= threshold;
          })
          .map((b) => ({
            id: b.id,
            local: b.local_nom || b.reference_bail || `Local #${b.local_id}`,
            arrondissement:
              b.arrondissement_nom ||
              (b.arrondissement_id ? `Arrondissement n°${b.arrondissement_id}` : '—'),
            commercant:
              [b.commercant_prenom, b.commercant_nom].filter(Boolean).join(' ') ||
              `Commerçant #${b.commercant_id}`,
            echeance: new Date(b.date_fin).toLocaleDateString('fr-FR')
          }));

        if (isMounted) setExpiringLeases(soon);
      } catch (err) {
        console.error('Erreur chargement alertes fin de bail :', err);
      }
    };

    fetchExpiringLeases();
    return () => {
      isMounted = false;
    };
  }, [selectedArrondissement, activeTab]);

  return (
    <div className="flex h-screen bg-slate-950 font-sans overflow-hidden">
      {/* Barre latérale étirable (non rétractable) */}
      <div
        style={{ width: `${sidebarWidth}px`, minWidth: `${MIN_SIDEBAR_WIDTH}px`, maxWidth: `${MAX_SIDEBAR_WIDTH}px` }}
        className="relative flex-shrink-0 h-screen overflow-hidden flex"
      >
        <div className="flex-1 h-full overflow-y-auto">
          <Sidebar
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            onLogout={onLogout}
            user={user}
            unreadMessagesCount={unreadMessagesCount}
            isOpen={true}
            setIsOpen={() => {}}
            width={sidebarWidth}
          />
        </div>

        {/* Poignée d'étirement verticale */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Redimensionner la barre latérale"
          title="Glisser pour étirer ou réduire la largeur de la barre latérale"
          onMouseDown={startResizing}
          className={`w-1.5 h-full cursor-col-resize flex items-center justify-center transition-colors ${
            isResizing ? 'bg-amber-500' : 'bg-slate-800/70 hover:bg-amber-500/70'
          }`}
        >
          <GripVertical className="w-3 h-3 text-slate-500 pointer-events-none" />
        </div>
      </div>

      <div className="flex-1 flex flex-col h-screen overflow-hidden min-w-0">
        <Header
          user={user}
          selectedArrondissement={selectedArrondissement}
          setSelectedArrondissement={(arrondissementId) => {
            if (!isMunicipalAgent) setSelectedArrondissement(arrondissementId);
          }}
          onProfileClick={() => setIsProfileOpen(true)}
          onMessagesClick={() => setActiveTab('messagerie')}
          unreadMessagesCount={unreadMessagesCount}
        />

        <main className="flex-1 overflow-y-auto p-8 bg-slate-950 text-slate-100">
          {activeTab === 'dashboard' && (
            <div className="space-y-8 animate-fade-in">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-white">Tableau de Bord Administratif</h2>
                  <p className="text-sm text-slate-400 mt-1">
                    Suivi en temps réel des locaux municipaux et des baux commerciaux {selectedArrondissement === 'ALL' ? `(Commune de ${communeName()})` : `(Arrondissement n°${selectedArrondissement})`}.
                  </p>
                </div>
              </div>

              <KpiCards selectedArrondissement={selectedArrondissement} />

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-6">
                  <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-xl bg-red-500/10 text-red-400">
                        <AlertTriangle className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="font-bold text-white text-base">Alertes de Fin de Bail (&lt; 3 mois)</h3>
                        <p className="text-xs text-slate-400">Renouvellements ou libérations imminentes</p>
                      </div>
                    </div>
                    <span className="text-xs font-medium bg-red-500/10 text-red-400 px-3 py-1 rounded-full border border-red-500/20">
                      {expiringLeases.length} {expiringLeases.length > 1 ? 'alertes actives' : 'alerte active'}
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="text-xs uppercase text-slate-400 border-b border-slate-800">
                        <tr>
                          <th className="pb-3 font-semibold">Local / Référence</th>
                          <th className="pb-3 font-semibold">Locataire</th>
                          <th className="pb-3 font-semibold">Échéance</th>
                          <th className="pb-3 font-semibold">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {expiringLeases.length > 0 ? (
                          expiringLeases.map((lease, idx) => (
                            <tr key={lease.id ?? idx} className="hover:bg-slate-800/40 transition">
                              <td className="py-4 font-medium text-white">
                                {lease.local}
                                <span className="block text-xs text-slate-400">{lease.arrondissement}</span>
                              </td>
                              <td className="py-4 text-slate-300">{lease.commercant}</td>
                              <td className="py-4">
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-500/10 text-amber-400 border border-amber-500/20">
                                  {lease.echeance}
                                </span>
                              </td>
                              <td className="py-4">
                                <button
                                  type="button"
                                  onClick={() => setActiveTab('baux')}
                                  className="text-amber-400 hover:text-amber-300 text-xs font-semibold flex items-center gap-1"
                                >
                                  Gérer <ArrowUpRight className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan="4" className="py-8 text-center text-slate-500 text-sm">
                              Aucune alerte de fin de bail enregistrée.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 flex flex-col justify-between">
                  <div>
                    <h3 className="font-bold text-white text-base mb-2">Conformité du Cahier des Charges</h3>
                    <p className="text-xs text-slate-400 mb-6">Modules actifs intégrés dans cette version :</p>

                    <ul className="space-y-3 text-sm">
                      <li className="flex items-center gap-3 text-slate-300">
                        <CheckCircle className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                        <span>Statistiques en temps réel</span>
                      </li>
                      <li className="flex items-center gap-3 text-slate-300">
                        <CheckCircle className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                        <span>Filtre par arrondissement</span>
                      </li>
                      <li className="flex items-center gap-3 text-slate-300">
                        <CheckCircle className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                        <span>Alertes baux &lt; 3 mois</span>
                      </li>
                      <li className="flex items-center gap-3 text-slate-300">
                        <CheckCircle className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                        <span>Suivi des attributions</span>
                      </li>
                    </ul>
                  </div>

                  <div className="mt-6 pt-6 border-t border-slate-800">
                    <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs">
                      ✨ Le module cartographique SIG et la gestion des contrats types peuvent être consultés via les onglets dédiés dans la barre latérale.
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Affichage de la Carte SIG & Locaux */}
          {(activeTab === 'map' || activeTab === 'SIG' || activeTab === 'carte') && (
            <MapManagement
              selectedArrondissement={selectedArrondissement}
              user={user}
            />
          )}

          {/* Affichage du Suivi des Baux & Attributions */}
          {activeTab === 'baux' && (
            <BauxManagement user={user} />
          )}

          {activeTab === 'paiements' && !isMunicipalAgent && (
            <PaymentsManagement selectedArrondissement={selectedArrondissement} />
          )}

          {activeTab === 'agent' && isMunicipalAgent && (
            <AgentWorkspace user={user} />
          )}

          {activeTab === 'agent_review' && !isMunicipalAgent && (
            <AgentWorkspace user={user} />
          )}

          {/* Affichage de la Gestion des Utilisateurs */}
          {!isMunicipalAgent && (activeTab === 'users' || activeTab === 'utilisateurs') && (
            <UsersManagement
              user={user}
              selectedArrondissement={selectedArrondissement}
            />
          )}

          {!isMunicipalAgent && activeTab === 'messagerie' && (
            <MunicipalMessaging onUnreadCountChange={handleUnreadMessagesCountChange} />
          )}

          {activeTab !== 'dashboard' &&
            activeTab !== 'map' &&
            activeTab !== 'SIG' &&
            activeTab !== 'carte' &&
            activeTab !== 'baux' &&
            activeTab !== 'paiements' &&
            activeTab !== 'agent' &&
            activeTab !== 'agent_review' &&
            activeTab !== 'users' &&
            activeTab !== 'messagerie' &&
            activeTab !== 'utilisateurs' && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center">
              <FileText className="w-12 h-12 text-amber-500 mx-auto mb-4" />
              <h3 className="text-xl font-bold text-white">Module en cours de chargement</h3>
              <p className="text-slate-400 text-sm mt-2">
                La vue <span className="text-amber-400 font-semibold uppercase">{activeTab}</span> est prête à être connectée à vos endpoints backend existants.
              </p>
            </div>
          )}
        </main>
      </div>
      {isProfileOpen && (
        <SuperAdminProfile
          onClose={() => setIsProfileOpen(false)}
          onUpdated={(updatedUser) => onUserUpdated?.({ ...user, ...updatedUser })}
        />
      )}
    </div>
  );
}