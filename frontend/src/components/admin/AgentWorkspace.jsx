import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../../services/api';

const API = 'http://localhost:5000/api/v1';

async function readJson(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.success === false) {
    throw new Error(data.message || `Erreur HTTP ${response.status}`);
  }
  return data;
}

function ActionButton({ children, onClick, tone = 'amber', disabled = false, type = 'button' }) {
  const styles = {
    amber: 'bg-amber-500 text-slate-950 hover:bg-amber-400',
    slate: 'bg-slate-800 text-slate-200 hover:bg-slate-700',
    red: 'bg-red-500/15 text-red-300 hover:bg-red-500/25'
  };
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={`rounded-lg px-3 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${styles[tone]}`}
    >
      {children}
    </button>
  );
}

export default function AgentWorkspace({ user }) {
  const isAgent = String(user?.role || '').toUpperCase() === 'AGENT_MUNICIPAL';
  const [section, setSection] = useState(isAgent ? 'overview' : 'review');
  const [dashboard, setDashboard] = useState(null);
  const [demands, setDemands] = useState([]);
  const [leases, setLeases] = useState([]);
  const [locals, setLocals] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [proposals, setProposals] = useState({ resiliations: [], modifications_locaux: [] });
  const [audit, setAudit] = useState([]);
  const [selectedDemand, setSelectedDemand] = useState(null);
  const [demandDetails, setDemandDetails] = useState(null);
  const [selectedLocal, setSelectedLocal] = useState(null);
  const [localDossier, setLocalDossier] = useState(null);
  const [avis, setAvis] = useState('FAVORABLE');
  const [motifAvis, setMotifAvis] = useState('');
  const [noteInterne, setNoteInterne] = useState('');
  const [complement, setComplement] = useState('');
  const [fieldComments, setFieldComments] = useState('');
  const [fieldType, setFieldType] = useState('ENTREE');
  const [anomaly, setAnomaly] = useState('');
  const [anomalyType, setAnomalyType] = useState('DEGRADATION');
  const [terminationLeaseId, setTerminationLeaseId] = useState(null);
  const [terminationMotif, setTerminationMotif] = useState('');
  const [proposalDescription, setProposalDescription] = useState('');
  const [notice, setNotice] = useState({ modele: 'DOSSIER_A_JOUR', commercant_id: '', local_id: '' });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadWorkspace = useCallback(async () => {
    try {
      setError('');
      const requests = [
        apiFetch(`${API}/commercant/demandes-locaux`),
        apiFetch(`${API}/baux`),
        apiFetch(`${API}/locaux`),
        apiFetch(`${API}/agent/notifications`)
      ];
      if (isAgent) requests.push(apiFetch(`${API}/agent/dashboard`));
      else requests.push(apiFetch(`${API}/agent/propositions`), apiFetch(`${API}/agent/audit`));

      const responses = await Promise.all(requests);
      const parsed = await Promise.all(responses.map(readJson));
      setDemands(parsed[0].data || []);
      setLeases(parsed[1].data || []);
      setLocals(parsed[2].data || []);
      setNotifications(parsed[3].data || []);
      if (isAgent) setDashboard(parsed[4].data || null);
      else {
        setProposals(parsed[4].data || { resiliations: [], modifications_locaux: [] });
        setAudit(parsed[5].data || []);
      }
    } catch (loadError) {
      setError(loadError.message);
    }
  }, [isAgent]);

  useEffect(() => {
    const timerId = window.setTimeout(loadWorkspace, 0);
    return () => window.clearTimeout(timerId);
  }, [loadWorkspace]);

  const request = async (path, options = {}, successMessage = 'Action enregistrée.') => {
    try {
      setError('');
      const data = await readJson(await apiFetch(`${API}${path}`, options));
      setMessage(data.message || successMessage);
      await loadWorkspace();
      if (selectedDemand) await openDemand(selectedDemand.id);
      if (selectedLocal) await openLocal(selectedLocal.id);
      return true;
    } catch (requestError) {
      setError(requestError.message);
      return false;
    }
  };

  const openDemand = async (id) => {
    try {
      const data = await readJson(await apiFetch(`${API}/agent/demandes/${id}`));
      setSelectedDemand(data.data.demande);
      setDemandDetails(data.data);
      setSection('demands');
    } catch (loadError) {
      setError(loadError.message);
    }
  };

  const openLocal = async (local) => {
    try {
      const data = await readJson(await apiFetch(`${API}/agent/locaux/${local.id}/dossier`));
      setSelectedLocal(data.data.local);
      setLocalDossier(data.data);
      setNotice((previous) => ({ ...previous, local_id: String(local.id) }));
      setSection('locals');
    } catch (loadError) {
      setError(loadError.message);
    }
  };

  const postForm = async (event, endpoint, fields, onSuccess) => {
    event.preventDefault();
    const form = event.currentTarget;
    const body = new FormData();
    for (const [key, value] of Object.entries(fields)) {
      if (value !== undefined && value !== null) body.append(key, value);
    }
    form.querySelectorAll('input[type="file"]').forEach((input) => {
      Array.from(input.files || []).forEach((file) => body.append('files', file));
    });
    const ok = await request(endpoint, { method: 'POST', body });
    if (ok) {
      form.reset();
      onSuccess?.();
    }
  };

  const downloadDocument = async (id, name) => {
    try {
      const response = await apiFetch(`${API}/agent/documents/${id}`);
      if (!response.ok) throw new Error('Téléchargement du document refusé.');
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = name || `document-${id}`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (downloadError) {
      setError(downloadError.message);
    }
  };

  const exportCsv = async () => {
    try {
      const response = await apiFetch(`${API}/agent/rapports.csv`);
      if (!response.ok) throw new Error('Impossible de télécharger le rapport.');
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = 'rapport-arrondissement.csv';
      link.click();
      URL.revokeObjectURL(url);
    } catch (downloadError) {
      setError(downloadError.message);
    }
  };

  const decideProposal = async (kind, id, decision) => {
    const motif = decision === 'REFUSER'
      ? window.prompt('Motif du refus (obligatoire) :')
      : '';
    if (decision === 'REFUSER' && !motif?.trim()) return;
    await request(`/agent/propositions/${kind}/${id}/decision`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision, motif })
    });
  };

  const sections = isAgent
    ? ['overview', 'demands', 'leases', 'locals', 'notifications', 'audit']
    : ['review', 'demands', 'notifications', 'audit'];
  const labels = {
    overview: 'Vue d’ensemble',
    demands: 'Instruction des demandes',
    leases: 'Suivi des baux',
    locals: 'Terrain et locaux',
    notifications: 'Notifications',
    audit: 'Journal d’audit',
    review: 'Propositions à valider'
  };

  return (
    <div className="space-y-5 text-slate-100">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold">{isAgent ? 'Espace agent municipal' : 'Suivi des actions des agents'}</h2>
          <p className="mt-1 text-sm text-slate-400">
            {isAgent ? `Arrondissement ${user?.arrondissement_id} · Les avis d’instruction restent consultatifs.` : 'Les décisions finales restent réservées au Super-Admin.'}
          </p>
        </div>
        {isAgent && <ActionButton onClick={exportCsv}>Exporter le rapport CSV</ActionButton>}
      </header>

      <nav className="flex flex-wrap gap-2" aria-label="Sections de l’espace agent">
        {sections.map((key) => (
          <ActionButton key={key} tone={section === key ? 'amber' : 'slate'} onClick={() => setSection(key)}>
            {labels[key]}
          </ActionButton>
        ))}
      </nav>
      {error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
      {message && <p role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-200">{message}</p>}

      {section === 'overview' && isAgent && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {[
            ['Demandes en attente', dashboard?.demandes_en_attente ?? '—'],
            ['Baux à signer', dashboard?.baux_en_attente_signature?.length ?? '—'],
            ['Échéances proches', dashboard?.echeances_proches?.length ?? '—'],
            ['Locaux vacants', dashboard?.locaux_vacants?.length ?? '—']
          ].map(([label, value]) => (
            <article key={label} className="rounded-xl border border-slate-800 bg-slate-900 p-5">
              <p className="text-xs uppercase text-slate-400">{label}</p>
              <p className="mt-2 text-3xl font-bold text-amber-400">{value}</p>
            </article>
          ))}
          <section className="rounded-xl border border-slate-800 bg-slate-900 p-5 md:col-span-2">
            <h3 className="mb-3 font-semibold">Baux attendant une signature</h3>
            {(dashboard?.baux_en_attente_signature || []).map((lease) => (
              <p key={lease.id} className="border-t border-slate-800 py-2 text-sm text-slate-300">
                {lease.local_nom} · {lease.reference_bail} · Admin {lease.signature_admin ? 'signé' : 'à signer'} / commerçant {lease.signature_commercant ? 'signé' : 'à signer'}
              </p>
            ))}
            {!dashboard?.baux_en_attente_signature?.length && <p className="text-sm text-slate-500">Aucun bail en attente.</p>}
          </section>
          <section className="rounded-xl border border-slate-800 bg-slate-900 p-5 md:col-span-2">
            <h3 className="mb-3 font-semibold">Prochaines échéances</h3>
            {(dashboard?.echeances_proches || []).map((lease) => (
              <p key={lease.id} className="border-t border-slate-800 py-2 text-sm text-slate-300">
                {lease.local_nom} · {lease.commercant_prenom} {lease.commercant_nom} · {String(lease.date_fin).slice(0, 10)}
              </p>
            ))}
            {!dashboard?.echeances_proches?.length && <p className="text-sm text-slate-500">Aucune échéance dans les trois prochains mois.</p>}
          </section>
        </div>
      )}

      {section === 'demands' && (
        <div className="grid gap-5 xl:grid-cols-[minmax(260px,1fr)_2fr]">
          <section className="space-y-2">
            {demands.map((demand) => (
              <button key={demand.id} type="button" onClick={() => openDemand(demand.id)}
                className={`w-full rounded-xl border p-4 text-left ${selectedDemand?.id === demand.id ? 'border-amber-500 bg-amber-500/10' : 'border-slate-800 bg-slate-900'}`}>
                <span className="block font-semibold">{demand.commercant_prenom} {demand.commercant_nom}</span>
                <span className="mt-1 block text-xs text-slate-500">{demand.reference}</span>
                <span className="mt-1 block text-xs text-slate-400">{demand.local_nom} · {demand.statut.replace('_', ' ')}</span>
                {demand.complement_requested_at && (!demand.complement_submitted_at || new Date(demand.complement_submitted_at) < new Date(demand.complement_requested_at)) &&
                  <span className="mt-2 inline-block rounded bg-amber-500/15 px-2 py-1 text-[10px] text-amber-300">Complément demandé</span>}
              </button>
            ))}
            {!demands.length && <p className="rounded-xl bg-slate-900 p-5 text-sm text-slate-400">Aucune demande dans votre arrondissement.</p>}
          </section>
          {demandDetails ? (
            <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-5">
              <div>
                <h3 className="text-lg font-bold">{demandDetails.demande.reference} · {demandDetails.demande.local_nom} · {demandDetails.demande.commercant_id}</h3>
                <p className="mt-1 text-sm text-slate-400">
                  {demandDetails.demande.categorie_activite_label
                    ? `${demandDetails.demande.categorie_activite_label} — `
                    : ''}{demandDetails.demande.activite} · {demandDetails.demande.statut}
                </p>
                <p className="mt-2 whitespace-pre-wrap text-sm text-slate-300">{demandDetails.demande.motivation}</p>
              </div>
              {isAgent && demandDetails.demande.statut === 'EN_ATTENTE' && (
                <>
                  <form onSubmit={(event) => {
                    event.preventDefault();
                    request(`/agent/demandes/${selectedDemand.id}/avis`, {
                      method: 'POST', headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ avis, motif: motifAvis })
                    }).then((ok) => { if (ok) setMotifAvis(''); });
                  }} className="grid gap-2 rounded-lg border border-slate-800 p-4 md:grid-cols-[180px_1fr_auto]">
                    <select value={avis} onChange={(event) => setAvis(event.target.value)} className="rounded bg-slate-950 p-2 text-sm">
                      <option value="FAVORABLE">Avis favorable</option>
                      <option value="DEFAVORABLE">Avis défavorable</option>
                      <option value="AVEC_RESERVE">Avec réserve</option>
                    </select>
                    <input value={motifAvis} onChange={(event) => setMotifAvis(event.target.value)} required maxLength={5000} placeholder="Motif de l’avis consultatif" className="rounded bg-slate-950 p-2 text-sm" />
                    <ActionButton onClick={(event) => event.currentTarget.closest('form').requestSubmit()}>Enregistrer l’avis</ActionButton>
                  </form>
                  <form onSubmit={(event) => {
                    event.preventDefault();
                    request(`/agent/demandes/${selectedDemand.id}/notes`, {
                      method: 'POST', headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ note: noteInterne })
                    }).then((ok) => { if (ok) setNoteInterne(''); });
                  }} className="flex gap-2">
                    <input value={noteInterne} onChange={(event) => setNoteInterne(event.target.value)} required maxLength={5000} placeholder="Note interne (administration uniquement)" className="min-w-0 flex-1 rounded bg-slate-950 p-2 text-sm" />
                    <ActionButton onClick={(event) => event.currentTarget.closest('form').requestSubmit()}>Ajouter</ActionButton>
                  </form>
                  <form onSubmit={(event) => {
                    event.preventDefault();
                    request(`/agent/demandes/${selectedDemand.id}/complement`, {
                      method: 'POST', headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ note: complement })
                    }).then((ok) => { if (ok) setComplement(''); });
                  }} className="flex gap-2">
                    <input value={complement} onChange={(event) => setComplement(event.target.value)} required maxLength={3000} placeholder="Demander un complément au commerçant" className="min-w-0 flex-1 rounded bg-slate-950 p-2 text-sm" />
                    <ActionButton tone="slate" onClick={(event) => event.currentTarget.closest('form').requestSubmit()}>Demander</ActionButton>
                  </form>
                  <form onSubmit={(event) => postForm(event, `/agent/demandes/${selectedDemand.id}/documents`, {})} className="flex flex-wrap items-center gap-2">
                    <input type="file" name="files" multiple accept=".pdf,.doc,.docx,.xls,.xlsx,.odt,.ods,.txt,.png,.jpg,.jpeg" className="max-w-full text-xs text-slate-300" />
                    <ActionButton type="submit" tone="slate">Ajouter des pièces</ActionButton>
                  </form>
                </>
              )}
              <div className="grid gap-3 md:grid-cols-2">
                <div>
                  <h4 className="mb-2 text-xs font-bold uppercase text-slate-400">Avis d’instruction</h4>
                  {demandDetails.avis.map((item) => <p key={item.id} className="mb-2 rounded bg-slate-950 p-3 text-xs"><b>{item.avis}</b> — {item.motif}</p>)}
                  {!demandDetails.avis.length && <p className="text-xs text-slate-500">Aucun avis ajouté.</p>}
                </div>
                <div>
                  <h4 className="mb-2 text-xs font-bold uppercase text-slate-400">Notes internes</h4>
                  {demandDetails.notes.map((item) => <p key={item.id} className="mb-2 rounded bg-slate-950 p-3 text-xs">{item.note}</p>)}
                  {!demandDetails.notes.length && <p className="text-xs text-slate-500">Aucune note interne.</p>}
                </div>
              </div>
              <div>
                <h4 className="mb-2 text-xs font-bold uppercase text-slate-400">Pièces du dossier</h4>
                {demandDetails.documents.map((doc) => (
                  <div key={doc.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 py-2 text-xs">
                    <button type="button" className="text-amber-300 underline" onClick={() => downloadDocument(doc.id, doc.original_name)}>{doc.original_name}</button>
                    <span>{doc.verification_status}{doc.verification_note ? ` · ${doc.verification_note}` : ''}</span>
                    {doc.verification_status === 'A_VERIFIER' && (
                      <span className="flex gap-1">
                        <ActionButton onClick={() => request(`/agent/documents/${doc.id}/verification`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ statut: 'CONFORME' }) })}>Conforme</ActionButton>
                        <ActionButton tone="slate" onClick={() => {
                          const note = window.prompt('Précisez le complément nécessaire :');
                          if (note?.trim()) request(`/agent/documents/${doc.id}/verification`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ statut: 'A_COMPLETER', note }) });
                        }}>À compléter</ActionButton>
                      </span>
                    )}
                  </div>
                ))}
                {!demandDetails.documents.length && <p className="text-xs text-slate-500">Aucune pièce jointe.</p>}
              </div>
            </section>
          ) : <p className="rounded-xl bg-slate-900 p-5 text-sm text-slate-400">Sélectionnez une demande pour l’instruire. Votre avis ne remplace pas la décision du Super-Admin.</p>}
        </div>
      )}

      {section === 'leases' && isAgent && (
        <div className="space-y-3">
          {leases.map((lease) => (
            <article key={lease.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4">
              <div>
                <h3 className="font-semibold">{lease.reference_bail} · {lease.local_nom}</h3>
                <p className="mt-1 text-xs text-slate-400">
                  {lease.commercant_prenom} {lease.commercant_nom} · {lease.statut} · signatures mairie/commerçant : {lease.signature_admin ? 'oui' : 'non'}/{lease.signature_commercant ? 'oui' : 'non'}
                </p>
                {lease.statut === 'ACTIF' && <p className="mt-1 text-xs text-slate-400">Échéance : {String(lease.date_fin || '—').slice(0, 10)}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                {lease.statut === 'EN_ATTENTE' && (!lease.signature_admin || !lease.signature_commercant) &&
                  <ActionButton onClick={() => request(`/agent/baux/${lease.id}/relance-signature`, { method: 'POST' })}>Relancer la signature</ActionButton>}
                {lease.statut === 'ACTIF' &&
                  <ActionButton tone="red" onClick={() => {
                    if (terminationLeaseId === lease.id) {
                      setTerminationLeaseId(null);
                      setTerminationMotif('');
                    } else {
                      setTerminationLeaseId(lease.id);
                      setTerminationMotif('');
                    }
                  }}>{terminationLeaseId === lease.id ? 'Annuler la proposition' : 'Proposer une résiliation'}</ActionButton>}
                <form onSubmit={(event) => postForm(event, `/agent/baux/${lease.id}/documents`, {})} className="flex items-center gap-2">
                  <input aria-label="Annexe au bail" type="file" name="files" multiple className="max-w-40 text-[10px]" />
                  <ActionButton type="submit" tone="slate">Joindre</ActionButton>
                </form>
              </div>
              {terminationLeaseId === lease.id && (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    const motif = terminationMotif.trim();
                    if (motif.length < 10 || motif.length > 2000) return;
                    request(`/agent/baux/${lease.id}/proposition-resiliation`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ motif })
                    }).then((ok) => {
                      if (ok) {
                        setTerminationLeaseId(null);
                        setTerminationMotif('');
                      }
                    });
                  }}
                  className="w-full space-y-2 rounded-lg border border-red-500/30 bg-slate-950/50 p-3"
                >
                  <label htmlFor={`termination-motif-${lease.id}`} className="block text-sm font-semibold text-slate-200">
                    Motif motivé de la proposition de résiliation
                  </label>
                  <textarea
                    id={`termination-motif-${lease.id}`}
                    value={terminationMotif}
                    onChange={(event) => setTerminationMotif(event.target.value)}
                    required
                    minLength={10}
                    maxLength={2000}
                    rows={4}
                    placeholder="Décrivez les raisons de la proposition (10 à 2 000 caractères)."
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm text-slate-100 outline-none focus:border-red-400"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-slate-500">{terminationMotif.trim().length}/2 000 caractères (minimum 10)</span>
                    <ActionButton type="submit" tone="red" disabled={terminationMotif.trim().length < 10 || terminationMotif.trim().length > 2000}>
                      Envoyer la proposition
                    </ActionButton>
                  </div>
                </form>
              )}
            </article>
          ))}
          {!leases.length && <p className="rounded-xl bg-slate-900 p-5 text-sm text-slate-400">Aucun bail dans cet arrondissement.</p>}
        </div>
      )}

      {section === 'locals' && isAgent && (
        <div className="grid gap-5 xl:grid-cols-[minmax(250px,1fr)_2fr]">
          <section className="space-y-2">
            {locals.map((local) => (
              <button key={local.id} type="button" onClick={() => openLocal(local)}
                className={`w-full rounded-xl border p-4 text-left ${selectedLocal?.id === local.id ? 'border-amber-500 bg-amber-500/10' : 'border-slate-800 bg-slate-900'}`}>
                <span className="block font-semibold">{local.nom}</span>
                <span className="mt-1 block text-xs text-slate-400">{local.adresse} · {local.statut}</span>
              </button>
            ))}
          </section>
          {selectedLocal && localDossier ? (
            <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><h3 className="text-lg font-bold">{selectedLocal.nom}</h3><p className="text-xs text-slate-400">{selectedLocal.statut}</p></div>
                {selectedLocal.statut === 'MAINTENANCE'
                  ? <ActionButton tone="slate" onClick={() => request(`/agent/locaux/${selectedLocal.id}/maintenance`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'TERMINER' }) })}>Terminer la maintenance</ActionButton>
                  : <ActionButton onClick={() => request(`/agent/locaux/${selectedLocal.id}/maintenance`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'DEMARRER' }) })}>Passer en maintenance</ActionButton>}
              </div>
              <form onSubmit={(event) => postForm(event, `/agent/locaux/${selectedLocal.id}/etats-lieux`, { type: fieldType, commentaires: fieldComments })}
                className="space-y-2 rounded-lg border border-slate-800 p-3">
                <h4 className="text-sm font-semibold">État des lieux</h4>
                <div className="flex flex-wrap gap-2">
                  <select value={fieldType} onChange={(event) => setFieldType(event.target.value)} className="rounded bg-slate-950 p-2 text-xs">
                    <option value="ENTREE">Entrée</option><option value="SORTIE">Sortie</option>
                  </select>
                  <input type="file" accept="image/*" multiple className="text-xs" />
                </div>
                <textarea value={fieldComments} onChange={(event) => setFieldComments(event.target.value)} required maxLength={10000} placeholder="Observations et commentaires" className="w-full rounded bg-slate-950 p-2 text-sm" />
                <ActionButton type="submit">Enregistrer l’état des lieux</ActionButton>
              </form>
              <form onSubmit={(event) => {
                event.preventDefault();
                request(`/agent/locaux/${selectedLocal.id}/signalements`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: anomalyType, description: anomaly }) }).then((ok) => { if (ok) setAnomaly(''); });
              }} className="space-y-2 rounded-lg border border-slate-800 p-3">
                <h4 className="text-sm font-semibold">Signaler une anomalie</h4>
                <select value={anomalyType} onChange={(event) => setAnomalyType(event.target.value)} className="rounded bg-slate-950 p-2 text-xs">
                  <option value="OCCUPE_SANS_BAIL">Occupé sans bail</option><option value="USAGE_NON_CONFORME">Usage non conforme</option><option value="DEGRADATION">Dégradation</option><option value="AUTRE">Autre</option>
                </select>
                <textarea value={anomaly} onChange={(event) => setAnomaly(event.target.value)} required maxLength={5000} placeholder="Décrire les faits observés" className="w-full rounded bg-slate-950 p-2 text-sm" />
                <ActionButton type="submit" tone="red">Envoyer le signalement</ActionButton>
              </form>
              <form onSubmit={(event) => {
                event.preventDefault();
                const changements = {};
                if (proposalDescription.trim()) changements.description = proposalDescription.trim();
                postForm(event, `/agent/locaux/${selectedLocal.id}/propositions`, { changements: JSON.stringify(changements) }, () => setProposalDescription(''));
              }} className="space-y-2 rounded-lg border border-slate-800 p-3">
                <h4 className="text-sm font-semibold">Proposer une modification de la fiche</h4>
                <textarea value={proposalDescription} onChange={(event) => setProposalDescription(event.target.value)} maxLength={5000} placeholder="Nouvelle description (facultative si vous joignez des photos)" className="w-full rounded bg-slate-950 p-2 text-sm" />
                <input type="file" accept="image/*" multiple className="text-xs" />
                <ActionButton type="submit" tone="slate">Soumettre à validation</ActionButton>
              </form>
              <form onSubmit={(event) => {
                event.preventDefault();
                request('/agent/avis-commercants', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(notice) });
              }} className="grid gap-2 rounded-lg border border-slate-800 p-3 md:grid-cols-3">
                <h4 className="text-sm font-semibold md:col-span-3">Avis à partir d’un modèle</h4>
                <select value={notice.modele} onChange={(event) => setNotice({ ...notice, modele: event.target.value })} className="rounded bg-slate-950 p-2 text-xs">
                  <option value="DOSSIER_A_JOUR">Dossier à mettre à jour</option><option value="VISITE_LOCALE">Visite du local</option>
                </select>
                <select value={notice.commercant_id} onChange={(event) => setNotice({ ...notice, commercant_id: event.target.value })} required className="rounded bg-slate-950 p-2 text-xs">
                  <option value="">Commerçant</option>
                  {[...new Map([...leases, ...demands].filter((row) => String(row.local_id) === String(selectedLocal.id)).map((row) => [row.commercant_id, row])).values()].map((row) => <option key={row.commercant_id} value={row.commercant_id}>{row.commercant_prenom} {row.commercant_nom}</option>)}
                </select>
                <ActionButton type="submit">Envoyer l’avis</ActionButton>
              </form>
              <div>
                <h4 className="mb-2 text-sm font-semibold">Historique terrain</h4>
                {localDossier.etats_lieux.map((item) => <p key={item.id} className="border-t border-slate-800 py-2 text-xs">{item.type} · {String(item.created_at).slice(0, 10)} · {item.commentaires}</p>)}
                {localDossier.signalements.map((item) => <p key={`s-${item.id}`} className="border-t border-slate-800 py-2 text-xs text-red-200">{item.type.replace(/_/g, ' ')} · {item.description}</p>)}
              </div>
            </section>
          ) : <p className="rounded-xl bg-slate-900 p-5 text-sm text-slate-400">Sélectionnez un local pour consulter son dossier et enregistrer les actions de terrain.</p>}
        </div>
      )}

      {section === 'review' && !isAgent && (
        <div className="space-y-4">
          {[...(proposals.resiliations || []).map((item) => ({ ...item, type: 'resiliation' })),
            ...(proposals.modifications_locaux || []).map((item) => ({ ...item, type: 'locaux' }))].map((proposal) => (
            <article key={`${proposal.type}-${proposal.id}`} className="rounded-xl border border-slate-800 bg-slate-900 p-5">
              <h3 className="font-bold">{proposal.type === 'resiliation' ? 'Proposition de résiliation' : 'Modification de local'} · {proposal.local_nom}</h3>
              <p className="mt-1 text-xs text-slate-400">Agent : {proposal.agent_prenom} {proposal.agent_nom} · {proposal.arrondissement_nom}</p>
              <p className="mt-3 whitespace-pre-wrap text-sm text-slate-300">{proposal.motif || JSON.stringify(JSON.parse(proposal.changements || '{}'), null, 2)}</p>
              <div className="mt-4 flex gap-2">
                <ActionButton onClick={() => decideProposal(proposal.type, proposal.id, 'APPROUVER')}>Approuver</ActionButton>
                <ActionButton tone="red" onClick={() => decideProposal(proposal.type, proposal.id, 'REFUSER')}>Refuser</ActionButton>
              </div>
            </article>
          ))}
          {!proposals.resiliations?.length && !proposals.modifications_locaux?.length &&
            <p className="rounded-xl bg-slate-900 p-5 text-sm text-slate-400">Aucune proposition en attente.</p>}
        </div>
      )}

      {section === 'notifications' && (
        <div className="space-y-2">
          {notifications.map((item) => (
            <article key={item.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4">
              <div><h3 className="font-semibold">{item.title}</h3><p className="mt-1 whitespace-pre-wrap text-sm text-slate-300">{item.body}</p><p className="mt-2 text-xs text-slate-500">{String(item.created_at).slice(0, 16)}</p></div>
              {!item.read_at && <ActionButton tone="slate" onClick={() => request(`/agent/notifications/${item.id}/lu`, { method: 'PUT' }, 'Notification marquée comme lue.')}>Marquer comme lu</ActionButton>}
            </article>
          ))}
          {!notifications.length && <p className="rounded-xl bg-slate-900 p-5 text-sm text-slate-400">Aucune notification.</p>}
        </div>
      )}

      {section === 'audit' && (
        <div className="space-y-2">
          {audit.map((entry) => (
            <article key={entry.id} className="rounded-xl border border-slate-800 bg-slate-900 p-4">
              <p className="font-semibold">{entry.action} · {entry.entity_type} #{entry.entity_id}</p>
              <p className="mt-1 text-xs text-slate-400">{entry.prenom} {entry.nom} · {entry.arrondissement_nom} · {String(entry.created_at).slice(0, 16)}</p>
              <details className="mt-2 text-xs">
                <summary className="cursor-pointer text-amber-300">Avant / après</summary>
                <pre className="mt-2 overflow-auto rounded bg-slate-950 p-3 text-slate-300">{JSON.stringify({ avant: entry.before_data, apres: entry.after_data }, null, 2)}</pre>
              </details>
            </article>
          ))}
          {!audit.length && <p className="rounded-xl bg-slate-900 p-5 text-sm text-slate-400">Aucune action enregistrée.</p>}
        </div>
      )}
    </div>
  );
}
