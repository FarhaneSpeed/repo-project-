import { useState, useEffect } from 'react';
import { UserPlus, Users, Mail, Phone, MapPin, Trash2, X, ArchiveRestore, Pencil } from 'lucide-react';
import { apiFetch } from '../../services/api';
import UserPresence from './UserPresence';

const isMerchantUser = (targetUser) =>
  String(targetUser.role || '').toUpperCase() === 'COMMERCANT' ||
  String(targetUser.type_entite || '').toUpperCase() === 'COMMERCANT';

const isMunicipalAgent = (targetUser) =>
  String(targetUser.role || '').toUpperCase() === 'AGENT_MUNICIPAL';

export default function UsersManagement({ user, selectedArrondissement }) {
  const [utilisateurs, setUtilisateurs] = useState([]);
  const [showCommercantModal, setShowCommercantModal] = useState(false);
  const [showAgentModal, setShowAgentModal] = useState(false);
  const [editingAgent, setEditingAgent] = useState(null);
  const [accountView, setAccountView] = useState('active');

  const userRole = user?.role || user?.type_entite;
  const isSuperAdmin =
    userRole === 'SUPER_ADMIN' ||
    userRole === 'ADMIN' ||
    user?.email === 'superadmin@mairie.ga';

  const [commercantForm, setCommercantForm] = useState({
    nom: '',
    prenom: '',
    email: '',
    telephone: '',
    password: '',
    arrondissement_id: user?.arrondissement_id || '1',
    type_entite: 'COMMERCANT'
  });
  const [agentForm, setAgentForm] = useState({
    nom: '',
    prenom: '',
    email: '',
    telephone: '',
    adresse: '',
    mot_de_passe: '',
    arrondissement_id: '1'
  });

  const fetchUtilisateurs = async () => {
    try {
      const response = await apiFetch('http://localhost:5000/api/v1/utilisateurs', {
        headers: { 'Content-Type': 'application/json' }
      });
      const data = await response.json();
      if (data.success || Array.isArray(data.data || data)) {
        setUtilisateurs(data.data || data);
      }
    } catch (error) {
      console.error('Erreur chargement utilisateurs :', error);
    }
  };

  useEffect(() => {
    const initialFetch = window.setTimeout(fetchUtilisateurs, 0);

    return () => {
      window.clearTimeout(initialFetch);
    };
  }, []);

  const handleCreateCommercant = async (e) => {
    e.preventDefault();
    try {
      const response = await apiFetch('http://localhost:5000/api/v1/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...commercantForm,
          role: 'COMMERCANT',
          type_entite: 'COMMERCANT'
        })
      });
      const data = await response.json();
      if (response.ok && data.success) {
        alert(`✅ Compte commerçant créé ! Identifiant : ${commercantForm.email}`);
        setShowCommercantModal(false);
        setCommercantForm({
          nom: '',
          prenom: '',
          email: '',
          telephone: '',
          password: '',
          arrondissement_id: user?.arrondissement_id || '1',
          type_entite: 'COMMERCANT'
        });
        fetchUtilisateurs();
      } else {
        alert(`❌ ${data.message || 'Erreur lors de la création du compte'}`);
      }
    } catch (error) {
      console.error('Erreur création commerçant :', error);
      alert('❌ Erreur de connexion avec le serveur.');
    }
  };

  const openAgentModal = (targetAgent = null) => {
    setEditingAgent(targetAgent);
    setAgentForm(targetAgent
      ? {
          nom: targetAgent.nom || '',
          prenom: targetAgent.prenom || '',
          email: targetAgent.email || '',
          telephone: targetAgent.telephone || '',
          adresse: targetAgent.adresse || '',
          mot_de_passe: '',
          arrondissement_id: String(targetAgent.arrondissement_id || '1')
        }
      : {
          nom: '',
          prenom: '',
          email: '',
          telephone: '',
          adresse: '',
          mot_de_passe: '',
          arrondissement_id: '1'
        });
    setShowAgentModal(true);
  };

  const handleSaveAgent = async (e) => {
    e.preventDefault();
    const isEditing = Boolean(editingAgent);
    const url = isEditing
      ? `http://localhost:5000/api/v1/utilisateurs/${editingAgent.id}/agent`
      : 'http://localhost:5000/api/v1/utilisateurs/agents';
    const payload = { ...agentForm };
    if (isEditing) delete payload.mot_de_passe;

    try {
      const response = await apiFetch(url, {
        method: isEditing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const responseBody = await response.text();
      let data;
      try {
        data = responseBody ? JSON.parse(responseBody) : {};
      } catch {
        if (response.status === 404) {
          alert('❌ Route de création introuvable. Redémarrez le backend depuis le dossier backend pour charger les nouvelles routes.');
          return;
        }
        throw new Error(`Le backend a renvoyé une réponse invalide (HTTP ${response.status}).`);
      }
      if (!response.ok || !data.success) {
        alert(`❌ ${data.message || 'Impossible d’enregistrer cet agent.'}`);
        return;
      }

      alert(`✅ ${data.message}`);
      setShowAgentModal(false);
      setEditingAgent(null);
      fetchUtilisateurs();
    } catch (error) {
      console.error('Erreur enregistrement agent municipal :', error);
      alert(`❌ ${error.message || 'Erreur de connexion lors de l’enregistrement de l’agent.'}`);
    }
  };

  const handleDeleteAgent = async (targetAgent) => {
    const name = [targetAgent.prenom, targetAgent.nom].filter(Boolean).join(' ') || targetAgent.email;
    if (Number(user?.id) === Number(targetAgent.id)) {
      alert('Vous ne pouvez pas supprimer votre propre compte.');
      return;
    }
    if (!window.confirm(`Supprimer définitivement le compte de l’agent "${name}" ?\nLa suppression sera refusée si son compte est lié à des dossiers, contrats ou messages historiques.`)) return;

    try {
      const response = await apiFetch(`http://localhost:5000/api/v1/utilisateurs/${targetAgent.id}/agent`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' }
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        alert(`❌ ${data.message || 'Impossible de supprimer cet agent.'}`);
        return;
      }
      alert(`✅ ${data.message}`);
      fetchUtilisateurs();
    } catch (error) {
      console.error('Erreur suppression agent municipal :', error);
      alert('❌ Erreur de connexion lors de la suppression de l’agent.');
    }
  };

  const handleDeleteUser = async (targetUser) => {
    const targetId = targetUser.id;
    const nomComplet =
      [targetUser.prenom, targetUser.nom].filter(Boolean).join(' ') ||
      targetUser.email ||
      `#${targetId}`;

    if (!targetId) {
      alert('❌ Alerte : Identifiant utilisateur introuvable.');
      return;
    }

    if (user?.id && Number(user.id) === Number(targetId)) {
      alert('⚠️ Alerte : Vous ne pouvez pas supprimer votre propre compte connecté.');
      return;
    }

    const isMerchant = isMerchantUser(targetUser);
    const confirmed = window.confirm(
      isMerchant
        ? `SUPPRESSION OU ARCHIVAGE DU COMPTE\n\nConfirmer le traitement du compte de "${nomComplet}" ?\nUn bail actif ou déjà signé bloque l’opération. Un bail en attente sans signature sera annulé et son local libéré si aucun autre bail ne l’occupe. Le compte sera supprimé s’il n’a aucun historique à conserver ; sinon, il sera archivé et son historique restera disponible.`
        : `⚠️ ALERTE DE SUPPRESSION\n\nVoulez-vous vraiment supprimer définitivement l'utilisateur "${nomComplet}" (${targetUser.email || ''}) ?\nCette action est irréversible.`
    );
    if (!confirmed) return;

    try {
      const response = await apiFetch(`http://localhost:5000/api/v1/utilisateurs/${targetId}${isMerchant ? '/archive' : ''}`, {
        method: isMerchant ? 'PATCH' : 'DELETE',
        headers: { 'Content-Type': 'application/json' }
      });
      const data = await response.json();

      if (response.ok && (data.success ?? true)) {
        const cancelledDrafts = Number(data.data?.cancelled_unsigned_drafts || 0);
        const resultMessage = data.data?.action === 'deleted'
          ? 'Compte commerçant supprimé définitivement : aucun historique ne devait être conservé.'
          : data.data?.action === 'archived'
            ? 'Compte commerçant archivé : son historique est conservé.'
            : 'Utilisateur supprimé.';
        const draftMessage = cancelledDrafts > 0
          ? `\n${cancelledDrafts} bail${cancelledDrafts === 1 ? '' : 's'} en attente sans signature annulé${cancelledDrafts === 1 ? '' : 's'}.`
          : '';
        alert(`✅ ${isMerchant ? resultMessage : `Utilisateur supprimé : "${nomComplet}".`}${draftMessage}`);
        fetchUtilisateurs();
      } else {
        alert(`❌ Alerte : ${data.message || 'Impossible de supprimer cet utilisateur.'}`);
      }
    } catch (error) {
      console.error('Erreur suppression utilisateur :', error);
      alert('❌ Alerte : Erreur de connexion avec le serveur lors de la suppression.');
    }
  };

  const handleRestoreMerchant = async (targetUser) => {
    const nomComplet = [targetUser.prenom, targetUser.nom].filter(Boolean).join(' ') || targetUser.email;
    if (!window.confirm(`Désarchiver le compte de "${nomComplet}" ? Le commerçant pourra de nouveau se connecter.`)) return;

    try {
      const response = await apiFetch(`http://localhost:5000/api/v1/utilisateurs/${targetUser.id}/restore`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' }
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        alert(`❌ ${data.message || 'Impossible de désarchiver ce compte.'}`);
        return;
      }
      alert(`✅ Le compte de "${nomComplet}" est désarchivé.`);
      fetchUtilisateurs();
    } catch (error) {
      console.error('Erreur désarchivage commerçant :', error);
      alert('❌ Erreur de connexion lors du désarchivage.');
    }
  };

  const handlePermanentDeleteMerchant = async (targetUser) => {
    const nomComplet = [targetUser.prenom, targetUser.nom].filter(Boolean).join(' ') || targetUser.email;
    if (Number(targetUser.lease_count) > 0) {
      alert('Suppression impossible : ce compte possède encore un contrat de bail dans son historique. Supprimez d’abord le contrat depuis la gestion des baux.');
      return;
    }
    const confirmed = window.confirm(
      `SUPPRESSION DÉFINITIVE\n\nSupprimer définitivement le compte archivé de "${nomComplet}" et ses données restantes ?\nCette action est irréversible. Aucun contrat de bail ne doit subsister. Les dossiers, demandes, messages et fichiers associés seront également supprimés.`
    );
    if (!confirmed) return;

    try {
      const response = await apiFetch(`http://localhost:5000/api/v1/utilisateurs/${targetUser.id}/permanent`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' }
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        alert(`❌ ${data.message || 'Impossible de supprimer définitivement ce compte.'}`);
        return;
      }
      alert(`✅ Le compte archivé de "${nomComplet}" et ses données restantes ont été supprimés définitivement.`);
      fetchUtilisateurs();
    } catch (error) {
      console.error('Erreur suppression définitive du commerçant :', error);
      alert('❌ Erreur de connexion lors de la suppression définitive.');
    }
  };

  const handlePurgeClosedLeases = async (targetUser) => {
    const nomComplet = [targetUser.prenom, targetUser.nom].filter(Boolean).join(' ') || targetUser.email;
    const closedLeaseCount = Number(targetUser.closed_lease_count || 0);
    if (closedLeaseCount === 0 || Number(targetUser.open_lease_count) > 0) {
      alert('La purge nécessite au moins un bail clôturé et aucun bail actif ou en attente.');
      return;
    }
    const confirmed = window.confirm(
      `PURGE DES CONTRATS CLÔTURÉS\n\nSupprimer définitivement les ${closedLeaseCount} contrat(s) résilié(s) ou expiré(s) du commerçant "${nomComplet}" ?\nLes signatures et le contenu de ces contrats seront effacés. Les messages municipaux associés seront conservés, mais détachés des contrats.\nCette opération est irréversible.`
    );
    if (!confirmed) return;

    try {
      const response = await apiFetch(`http://localhost:5000/api/v1/utilisateurs/${targetUser.id}/closed-leases`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' }
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        alert(`❌ ${data.message || 'Impossible de purger les contrats clôturés.'}`);
        return;
      }
      alert(`✅ ${data.message}`);
      fetchUtilisateurs();
    } catch (error) {
      console.error('Erreur purge des contrats clôturés :', error);
      alert('❌ Erreur de connexion lors de la purge des contrats.');
    }
  };

  const visibleUsers = utilisateurs.filter((item) => {
    const archived = Boolean(item.archived_at);
    if (accountView === 'archived') return archived && isMerchantUser(item);
    return !archived;
  });
  const archivedMerchantsCount = utilisateurs.filter((item) => item.archived_at && isMerchantUser(item)).length;

  return (
    <div className="space-y-6 text-white">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Gestion des Utilisateurs</h2>
          <p className="text-sm text-slate-400 mt-1">
            Gestion des agents municipaux et des comptes commerçants de la commune
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowCommercantModal(true)}
            className="bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-400 px-4 py-2.5 rounded-xl text-sm font-semibold transition flex items-center gap-2"
          >
            <UserPlus className="w-4 h-4" />
            <span>Nouveau Compte Commerçant</span>
          </button>
          <button
            type="button"
            onClick={() => openAgentModal()}
            className="bg-amber-500 hover:bg-amber-400 text-slate-950 px-4 py-2.5 rounded-xl text-sm font-semibold transition flex items-center gap-2"
          >
            <UserPlus className="w-4 h-4" />
            <span>Nouvel Agent Municipal</span>
          </button>
        </div>
      </div>

      <UserPresence selectedArrondissement={selectedArrondissement} />

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Comptes utilisateurs">
        <button
          type="button"
          role="tab"
          aria-selected={accountView === 'active'}
          onClick={() => setAccountView('active')}
          className={`rounded-xl border px-4 py-2 text-sm font-semibold transition ${
            accountView === 'active' ? 'border-amber-500 bg-amber-500/10 text-amber-300' : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-white'
          }`}
        >
          Comptes actifs
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={accountView === 'archived'}
          onClick={() => setAccountView('archived')}
          className={`rounded-xl border px-4 py-2 text-sm font-semibold transition ${
            accountView === 'archived' ? 'border-amber-500 bg-amber-500/10 text-amber-300' : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-white'
          }`}
        >
          Comptes archivés ({archivedMerchantsCount})
        </button>
      </div>

      {accountView === 'archived' && (
        <p className="text-sm text-slate-400">
          Les comptes archivés peuvent être réactivés. Les baux résiliés ou expirés peuvent d’abord être purgés séparément ; les messages associés sont conservés. Le compte ne peut être supprimé définitivement qu’après la purge de tous ses baux.
        </p>
      )}

      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-800/70 text-slate-400 text-xs uppercase tracking-wider border-b border-slate-800">
                <th className="p-4">Utilisateur</th>
                <th className="p-4">Contact</th>
                <th className="p-4">Rôle / Type</th>
                <th className="p-4">Arrondissement</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 text-sm">
              {visibleUsers.length > 0 ? (
                visibleUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-800/40 transition">
                    <td className="p-4 font-semibold text-white">
                      {u.prenom} {u.nom}
                    </td>
                    <td className="p-4 text-xs text-slate-300 space-y-1">
                      <div className="flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5 text-slate-400" /> {u.email}
                      </div>
                      {u.telephone && (
                        <div className="flex items-center gap-1.5 text-slate-400">
                          <Phone className="w-3.5 h-3.5 text-slate-500" /> {u.telephone}
                        </div>
                      )}
                    </td>
                    <td className="p-4">
                      <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20">
                        {u.role || u.type_entite}
                      </span>
                      {u.archived_at && (
                        <span className="ml-2 inline-flex rounded-full border border-slate-600 bg-slate-800 px-2.5 py-1 text-[10px] font-bold text-slate-300">
                          ARCHIVÉ
                        </span>
                      )}
                    </td>
                    <td className="p-4 text-xs text-slate-300">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" /> Arr. {u.arrondissement_id ?? '—'}
                      </span>
                    </td>
                    <td className="p-4 text-right">
                      {isMunicipalAgent(u) ? (
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => openAgentModal(u)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1.5 text-xs font-semibold text-sky-300 transition hover:bg-sky-500/20"
                            title="Modifier le profil et l’arrondissement de l’agent"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span>Modifier</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteAgent(u)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-xs font-semibold text-red-300 transition hover:bg-red-500/20"
                            title="Supprimer l’agent si aucun historique ne le référence"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Supprimer</span>
                          </button>
                        </div>
                      ) : accountView === 'archived' ? (
                        <div className="flex flex-wrap justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => handleRestoreMerchant(u)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
                            title="Désarchiver ce compte"
                          >
                            <ArchiveRestore className="h-3.5 w-3.5" />
                            <span>Désarchiver</span>
                          </button>
                          {Number(u.lease_count) === 0 ? (
                            <button
                              type="button"
                              onClick={() => handlePermanentDeleteMerchant(u)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-xs font-semibold text-red-300 transition hover:bg-red-500/20"
                              title="Supprimer définitivement ce compte et les données associées"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Supprimer définitivement</span>
                            </button>
                          ) : Number(u.closed_lease_count) > 0 && Number(u.open_lease_count) === 0 ? (
                            <button
                              type="button"
                              onClick={() => handlePurgeClosedLeases(u)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/20"
                              title="Purger séparément les contrats résiliés ou expirés"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Purger les baux clos ({u.closed_lease_count})</span>
                            </button>
                          ) : (
                            <span className="self-center text-xs text-slate-500" title="Les baux actifs ou en attente doivent d’abord être clôturés">
                              Bail actif/en attente ({u.open_lease_count})
                            </span>
                          )}
                        </div>
                      ) : Number(user?.id) === Number(u.id) ? (
                        <span className="text-xs text-slate-500">Compte connecté</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleDeleteUser(u)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-400 border border-red-500/30 text-xs font-semibold transition"
                          title={isMerchantUser(u) ? 'Supprimer ou archiver selon les baux et l’historique' : 'Supprimer cet utilisateur'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{isMerchantUser(u) ? 'Traiter le compte' : 'Supprimer'}</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="5" className="p-10 text-center text-slate-400">
                    <Users className="w-10 h-10 mx-auto mb-2 text-slate-600" />
                    <p className="text-sm font-medium">
                      {accountView === 'archived' ? 'Aucun compte commerçant archivé.' : 'Aucun utilisateur trouvé.'}
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL : CRÉER UN COMPTE COMMERÇANT */}
      {showCommercantModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-lg p-4 overflow-y-auto animate-fade-in"
          onClick={() => setShowCommercantModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-commercant-title"
            className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-lg p-6 shadow-2xl shadow-black/80 my-8 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 mb-1">
              <h3 id="create-commercant-title" className="text-lg font-bold">Créer un Compte Attributaire (Commerçant)</h3>
              <button
                type="button"
                onClick={() => setShowCommercantModal(false)}
                aria-label="Fermer le formulaire"
                title="Fermer"
                className="w-9 h-9 shrink-0 rounded-xl bg-red-600/20 hover:bg-red-600 text-red-500 hover:text-white border border-red-500/40 flex items-center justify-center transition"
              >
                <X className="w-5 h-5 stroke-[2.5]" />
              </button>
            </div>
            <p className="text-xs text-slate-400 mb-4">Ce compte permettra au commerçant d'accéder à son portail.</p>

            <form onSubmit={handleCreateCommercant} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="com-nom" className="block text-xs text-slate-400 uppercase mb-1">Nom</label>
                  <input
                    id="com-nom"
                    type="text"
                    required
                    value={commercantForm.nom}
                    onChange={(e) => setCommercantForm({ ...commercantForm, nom: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label htmlFor="com-prenom" className="block text-xs text-slate-400 uppercase mb-1">Prénom</label>
                  <input
                    id="com-prenom"
                    type="text"
                    required
                    value={commercantForm.prenom}
                    onChange={(e) => setCommercantForm({ ...commercantForm, prenom: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="com-email" className="block text-xs text-slate-400 uppercase mb-1">Email de connexion</label>
                  <input
                    id="com-email"
                    type="email"
                    required
                    value={commercantForm.email}
                    onChange={(e) => setCommercantForm({ ...commercantForm, email: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label htmlFor="com-phone" className="block text-xs text-slate-400 uppercase mb-1">Téléphone</label>
                  <input
                    id="com-phone"
                    type="text"
                    value={commercantForm.telephone}
                    onChange={(e) => setCommercantForm({ ...commercantForm, telephone: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="com-pass" className="block text-xs text-slate-400 uppercase mb-1">Mot de passe provisoire</label>
                  <input
                    id="com-pass"
                    type="password"
                    required
                    value={commercantForm.password}
                    onChange={(e) => setCommercantForm({ ...commercantForm, password: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label htmlFor="com-arr" className="block text-xs text-slate-400 uppercase mb-1">Arrondissement</label>
                  <select
                    id="com-arr"
                    disabled={!isSuperAdmin}
                    value={commercantForm.arrondissement_id}
                    onChange={(e) => setCommercantForm({ ...commercantForm, arrondissement_id: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white"
                  >
                    <option value="1">1er Arrondissement</option>
                    <option value="2">2e Arrondissement</option>
                    <option value="3">3e Arrondissement</option>
                    <option value="4">4e Arrondissement</option>
                    <option value="5">5e Arrondissement</option>
                    <option value="6">6e Arrondissement</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-800">
                <button type="button" onClick={() => setShowCommercantModal(false)} className="px-4 py-2 rounded-xl bg-slate-800 text-sm">
                  Annuler
                </button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-amber-500 text-slate-950 font-semibold text-sm">
                  Créer le compte
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showAgentModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-lg p-4 overflow-y-auto animate-fade-in"
          onClick={() => setShowAgentModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="agent-modal-title"
            className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-lg p-6 shadow-2xl shadow-black/80 my-8 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 mb-1">
              <h3 id="agent-modal-title" className="text-lg font-bold">
                {editingAgent ? 'Modifier un agent municipal' : 'Créer un agent municipal'}
              </h3>
              <button
                type="button"
                onClick={() => setShowAgentModal(false)}
                aria-label="Fermer le formulaire"
                title="Fermer"
                className="w-9 h-9 shrink-0 rounded-xl bg-red-600/20 hover:bg-red-600 text-red-500 hover:text-white border border-red-500/40 flex items-center justify-center transition"
              >
                <X className="w-5 h-5 stroke-[2.5]" />
              </button>
            </div>
            <p className="text-xs text-slate-400 mb-4">
              L’agent sera limité aux données de l’arrondissement choisi.
              {editingAgent && ' Un changement d’affectation lui demandera de se reconnecter.'}
            </p>

            <form onSubmit={handleSaveAgent} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="agent-nom" className="block text-xs text-slate-400 uppercase mb-1">Nom</label>
                  <input
                    id="agent-nom"
                    type="text"
                    required
                    value={agentForm.nom}
                    onChange={(e) => setAgentForm({ ...agentForm, nom: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label htmlFor="agent-prenom" className="block text-xs text-slate-400 uppercase mb-1">Prénom</label>
                  <input
                    id="agent-prenom"
                    type="text"
                    value={agentForm.prenom}
                    onChange={(e) => setAgentForm({ ...agentForm, prenom: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="agent-email" className="block text-xs text-slate-400 uppercase mb-1">Email de connexion</label>
                  <input
                    id="agent-email"
                    type="email"
                    required
                    value={agentForm.email}
                    onChange={(e) => setAgentForm({ ...agentForm, email: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label htmlFor="agent-phone" className="block text-xs text-slate-400 uppercase mb-1">Téléphone</label>
                  <input
                    id="agent-phone"
                    type="text"
                    value={agentForm.telephone}
                    onChange={(e) => setAgentForm({ ...agentForm, telephone: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="agent-address" className="block text-xs text-slate-400 uppercase mb-1">Adresse</label>
                <input
                  id="agent-address"
                  type="text"
                  value={agentForm.adresse}
                  onChange={(e) => setAgentForm({ ...agentForm, adresse: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white"
                />
              </div>

              {!editingAgent && (
                <div>
                  <label htmlFor="agent-password" className="block text-xs text-slate-400 uppercase mb-1">Mot de passe provisoire</label>
                  <input
                    id="agent-password"
                    type="password"
                    required
                    minLength="8"
                    value={agentForm.mot_de_passe}
                    onChange={(e) => setAgentForm({ ...agentForm, mot_de_passe: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white"
                  />
                </div>
              )}

              <div>
                <label htmlFor="agent-arrondissement" className="block text-xs text-slate-400 uppercase mb-1">Arrondissement d’affectation</label>
                <select
                  id="agent-arrondissement"
                  required
                  value={agentForm.arrondissement_id}
                  onChange={(e) => setAgentForm({ ...agentForm, arrondissement_id: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white"
                >
                  <option value="1">1er Arrondissement</option>
                  <option value="2">2e Arrondissement</option>
                  <option value="3">3e Arrondissement</option>
                  <option value="4">4e Arrondissement</option>
                  <option value="5">5e Arrondissement</option>
                  <option value="6">6e Arrondissement</option>
                </select>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-800">
                <button type="button" onClick={() => setShowAgentModal(false)} className="px-4 py-2 rounded-xl bg-slate-800 text-sm">
                  Annuler
                </button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-amber-500 text-slate-950 font-semibold text-sm">
                  {editingAgent ? 'Enregistrer' : 'Créer le compte'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}