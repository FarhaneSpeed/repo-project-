import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Plus, RefreshCw } from 'lucide-react';
import { apiFetch } from '../../services/api';

const API_BASE = 'http://localhost:5000/api/v1';
const STATUS_LABELS = { PAYE: 'Payé', EN_ATTENTE: 'En attente', EN_RETARD: 'En retard' };

function getDefaultDates() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const end = new Date(year, now.getMonth() + 1, 0).getDate();
  return {
    periode_debut: `${year}-${month}-01`,
    periode_fin: `${year}-${month}-${String(end).padStart(2, '0')}`,
    date_limite: `${year}-${month}-${String(end).padStart(2, '0')}`
  };
}

const initialForm = {
  bail_id: '',
  type_facture: 'LOYER',
  libelle: 'Loyer mensuel',
  montant: '',
  ...getDefaultDates()
};

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString('fr-FR');
};

const formatAmount = (value) => `${Number(value || 0).toLocaleString('fr-FR')} FCFA`;

export default function PaymentsManagement({ selectedArrondissement = 'ALL' }) {
  const [invoices, setInvoices] = useState([]);
  const [leases, setLeases] = useState([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [form, setForm] = useState(initialForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const query = useMemo(() => {
    const params = new URLSearchParams();
    if (statusFilter !== 'ALL') params.set('statut', statusFilter);
    if (selectedArrondissement && selectedArrondissement !== 'ALL') {
      params.set('arrondissement_id', selectedArrondissement);
    }
    return params.toString();
  }, [selectedArrondissement, statusFilter]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [invoiceResponse, leaseResponse] = await Promise.all([
        apiFetch(`${API_BASE}/paiements/admin/factures${query ? `?${query}` : ''}`),
        apiFetch(`${API_BASE}/baux`)
      ]);
      const [invoiceData, leaseData] = await Promise.all([invoiceResponse.json(), leaseResponse.json()]);
      if (!invoiceResponse.ok || !invoiceData.success) throw new Error(invoiceData.message || 'Impossible de charger les paiements.');
      if (!leaseResponse.ok) throw new Error(leaseData.message || 'Impossible de charger les baux.');
      setInvoices(invoiceData.data || []);
      setLeases((leaseData.data || leaseData.baux || []).filter((lease) => lease.statut === 'ACTIF'));
    } catch (loadError) {
      setError(loadError.message || 'Impossible de charger le registre des paiements.');
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    const timerId = window.setTimeout(loadData, 0);
    return () => window.clearTimeout(timerId);
  }, [loadData]);

  const createInvoice = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await apiFetch(`${API_BASE}/paiements/admin/factures`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, montant: Number(form.montant) })
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || 'Impossible de créer l’avis.');
      setNotice(`Avis ${data.data.numero} créé.`);
      setForm({ ...initialForm, ...getDefaultDates(), bail_id: '' });
      await loadData();
    } catch (saveError) {
      setError(saveError.message || 'Impossible de créer l’avis.');
    } finally {
      setSaving(false);
    }
  };

  const exportCsv = async () => {
    setExporting(true);
    setError('');
    try {
      const response = await apiFetch(`${API_BASE}/paiements/admin/factures/export.csv${query ? `?${query}` : ''}`);
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.message || 'Impossible d’exporter les paiements.');
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = 'paiements-municipaux.csv';
      link.click();
      URL.revokeObjectURL(url);
    } catch (exportError) {
      setError(exportError.message || 'Impossible d’exporter les paiements.');
    } finally {
      setExporting(false);
    }
  };

  const summary = invoices.reduce((result, invoice) => {
    const status = invoice.statut_affiche || invoice.statut;
    result[status] = (result[status] || 0) + Number(invoice.montant || 0);
    return result;
  }, {});

  return (
    <section className="space-y-6 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-white">Suivi des paiements</h2>
          <p className="mt-1 text-sm text-slate-400">Avis d’échéance, règlements reçus et retards.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={loadData} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-200 hover:bg-slate-800 disabled:opacity-50">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Actualiser
          </button>
          <button type="button" onClick={exportCsv} disabled={exporting} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50">
            <Download className="h-4 w-4" /> {exporting ? 'Export…' : 'Exporter CSV'}
          </button>
        </div>
      </div>

      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-200">{notice}</p>}

      <div className="grid gap-3 sm:grid-cols-3">
        {[
          ['Payé', summary.PAYE || 0, 'text-emerald-300'],
          ['En attente', summary.EN_ATTENTE || 0, 'text-amber-200'],
          ['En retard', summary.EN_RETARD || 0, 'text-red-300']
        ].map(([label, amount, color]) => (
          <div key={label} className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <p className="text-xs uppercase text-slate-400">{label}</p>
            <p className={`mt-2 text-xl font-bold ${color}`}>{formatAmount(amount)}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 p-4">
            <h3 className="font-semibold text-white">Registre financier</h3>
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white">
              <option value="ALL">Tous les statuts</option>
              <option value="PAYE">Payé</option>
              <option value="EN_ATTENTE">En attente</option>
              <option value="EN_RETARD">En retard</option>
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-sm">
              <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
                <tr><th className="px-4 py-3">Avis / type</th><th className="px-4 py-3">Commerçant / local</th><th className="px-4 py-3">Échéance</th><th className="px-4 py-3">Montant</th><th className="px-4 py-3">Statut</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {invoices.map((invoice) => {
                  const status = invoice.statut_affiche || invoice.statut;
                  return (
                    <tr key={invoice.id} className="text-slate-300">
                      <td className="px-4 py-3"><span className="block font-semibold text-white">{invoice.numero}</span><span className="text-xs text-slate-400">{invoice.type_facture} · {invoice.libelle}</span></td>
                      <td className="px-4 py-3"><span className="block text-white">{[invoice.commercant_prenom, invoice.commercant_nom].filter(Boolean).join(' ')}</span><span className="text-xs text-slate-400">{invoice.local_nom || '—'} · {invoice.arrondissement_nom || '—'}</span></td>
                      <td className="px-4 py-3">{formatDate(invoice.date_limite)}</td>
                      <td className="px-4 py-3 font-semibold text-white">{formatAmount(invoice.montant)}</td>
                      <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${status === 'PAYE' ? 'bg-emerald-500/10 text-emerald-300' : status === 'EN_RETARD' ? 'bg-red-500/10 text-red-300' : 'bg-amber-500/10 text-amber-200'}`}>{STATUS_LABELS[status] || status}</span></td>
                    </tr>
                  );
                })}
                {!loading && invoices.length === 0 && <tr><td colSpan="5" className="px-4 py-10 text-center text-slate-500">Aucun avis pour ces filtres.</td></tr>}
                {loading && <tr><td colSpan="5" className="px-4 py-10 text-center text-slate-400">Chargement du registre…</td></tr>}
              </tbody>
            </table>
          </div>
        </div>

        <form onSubmit={createInvoice} className="h-fit space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div>
            <h3 className="font-semibold text-white">Émettre un avis d’échéance</h3>
            <p className="mt-1 text-xs text-slate-400">Les loyers, charges et taxes sont saisis par la mairie.</p>
          </div>
          <label className="block space-y-1 text-sm text-slate-300">Bail actif
            <select required value={form.bail_id} onChange={(event) => {
              const leaseId = event.target.value;
              const lease = leases.find((item) => String(item.id) === leaseId);
              setForm({
                ...form,
                bail_id: leaseId,
                montant: form.type_facture === 'LOYER' ? String(lease?.loyer_mensuel || '') : form.montant
              });
            }} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white">
              <option value="">Choisir un bail</option>
              {leases.map((lease) => <option key={lease.id} value={lease.id}>{lease.reference_bail || `Bail #${lease.id}`} · {lease.local_nom || `Local #${lease.local_id}`} · {[lease.commercant_prenom, lease.commercant_nom].filter(Boolean).join(' ')}</option>)}
            </select>
            {!leases.length && <span className="block text-xs text-amber-200">Aucun bail actif disponible.</span>}
          </label>
          <label className="block space-y-1 text-sm text-slate-300">Type
            <select value={form.type_facture} onChange={(event) => {
              const type = event.target.value;
              const selectedLease = leases.find((lease) => String(lease.id) === String(form.bail_id));
              setForm({
                ...form,
                type_facture: type,
                libelle: type === 'LOYER' ? 'Loyer mensuel' : type === 'CHARGES' ? 'Charges' : 'Taxe d’occupation',
                montant: type === 'LOYER' ? String(selectedLease?.loyer_mensuel || '') : ''
              });
            }} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white">
              <option value="LOYER">Loyer</option><option value="CHARGES">Charges</option><option value="TAXE_OCCUPATION">Taxe d’occupation</option>
            </select>
          </label>
          <label className="block space-y-1 text-sm text-slate-300">Libellé
            <input required maxLength={200} value={form.libelle} onChange={(event) => setForm({ ...form, libelle: event.target.value })} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white" />
          </label>
          <label className="block space-y-1 text-sm text-slate-300">Montant (FCFA)
            <input required min="1" step="1" type="number" readOnly={form.type_facture === 'LOYER'} value={form.montant} onChange={(event) => setForm({ ...form, montant: event.target.value })} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white read-only:text-slate-400" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1 text-sm text-slate-300">Période début
              <input required type="date" value={form.periode_debut} onChange={(event) => setForm({ ...form, periode_debut: event.target.value })} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-white" />
            </label>
            <label className="block space-y-1 text-sm text-slate-300">Période fin
              <input required type="date" value={form.periode_fin} onChange={(event) => setForm({ ...form, periode_fin: event.target.value })} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-white" />
            </label>
          </div>
          <label className="block space-y-1 text-sm text-slate-300">Date limite de paiement
            <input required type="date" value={form.date_limite} onChange={(event) => setForm({ ...form, date_limite: event.target.value })} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white" />
          </label>
          <button type="submit" disabled={saving || !leases.length} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50">
            <Plus className="h-4 w-4" /> {saving ? 'Création…' : 'Créer l’avis'}
          </button>
        </form>
      </div>
    </section>
  );
}
