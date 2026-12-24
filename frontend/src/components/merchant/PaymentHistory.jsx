import { useCallback, useEffect, useState } from 'react';
import { CreditCard, Download, RefreshCw, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../../services/api';

const API_BASE = 'http://localhost:5000/api/v1';

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString('fr-FR');
};

const formatAmount = (value) => `${Number(value || 0).toLocaleString('fr-FR')} FCFA`;

const STATUS_LABELS = {
  PAYE: 'Payé',
  EN_ATTENTE: 'En attente',
  EN_RETARD: 'En retard'
};

export default function PaymentHistory() {
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyInvoiceId, setBusyInvoiceId] = useState(null);
  const [error, setError] = useState('');
  const [paymentReturned, setPaymentReturned] = useState(
    () => new URLSearchParams(window.location.search).get('paiement') === 'succes'
  );
  const [notice, setNotice] = useState(() => {
    const result = new URLSearchParams(window.location.search).get('paiement');
    return result === 'succes'
      ? 'Paiement transmis. La quittance sera disponible après confirmation sécurisée.'
      : result === 'annule'
        ? 'Paiement annulé. Votre avis reste disponible pour un prochain règlement.'
        : '';
  });

  const loadInvoices = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await apiFetch(`${API_BASE}/paiements/factures`);
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || 'Impossible de charger les avis.');
      setInvoices(data.data || []);
    } catch (loadError) {
      setError(loadError.message || 'Impossible de charger les avis.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timerId = window.setTimeout(loadInvoices, 0);
    const url = new URL(window.location.href);
    if (url.searchParams.has('paiement')) {
      url.searchParams.delete('paiement');
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }
    return () => window.clearTimeout(timerId);
  }, [loadInvoices]);

  const startPayment = async (invoiceId) => {
    setBusyInvoiceId(invoiceId);
    setError('');
    try {
      const response = await apiFetch(`${API_BASE}/paiements/${invoiceId}/checkout`, { method: 'POST' });
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Impossible de démarrer le paiement.');
      }
      if (data.paid) {
        setNotice('Paiement confirmé. Votre quittance est disponible.');
        setPaymentReturned(false);
        setBusyInvoiceId(null);
        await loadInvoices();
        return;
      }
      if (!data.url) throw new Error(data.message || 'Impossible de démarrer le paiement.');
      window.location.assign(data.url);
    } catch (paymentError) {
      setError(paymentError.message || 'Impossible de démarrer le paiement.');
      setBusyInvoiceId(null);
    }
  };

  const downloadReceipt = async (invoiceId) => {
    setBusyInvoiceId(invoiceId);
    setError('');
    try {
      const response = await apiFetch(`${API_BASE}/paiements/${invoiceId}/quittance`);
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.message || 'Impossible de télécharger la quittance.');
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = `quittance-${invoiceId}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (downloadError) {
      setError(downloadError.message || 'Impossible de télécharger la quittance.');
    } finally {
      setBusyInvoiceId(null);
    }
  };

  return (
    <section className="mx-auto w-full max-w-6xl space-y-6 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-white">Mes avis d’échéance</h2>
          <p className="mt-1 text-sm text-slate-400">Historique des loyers, charges et taxes d’occupation.</p>
        </div>
        <button type="button" onClick={loadInvoices} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-200 hover:bg-slate-800 disabled:opacity-50">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Actualiser
        </button>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4 text-sm text-emerald-200">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" />
        <p>Les paiements par carte sont effectués sur la page sécurisée de Stripe. Aucune donnée de carte n’est enregistrée par la mairie.</p>
      </div>
      {notice && <p role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-100">{notice}</p>}
      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">{error}</p>}

      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
              <tr>
                <th className="px-5 py-4">Avis / type</th>
                <th className="px-5 py-4">Local / période</th>
                <th className="px-5 py-4">Échéance</th>
                <th className="px-5 py-4">Montant</th>
                <th className="px-5 py-4">Statut</th>
                <th className="px-5 py-4">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {invoices.map((invoice) => {
                const status = invoice.statut_affiche || invoice.statut;
                const paid = status === 'PAYE';
                return (
                  <tr key={invoice.id} className="text-slate-300">
                    <td className="px-5 py-4">
                      <span className="block font-semibold text-white">{invoice.numero}</span>
                      <span className="text-xs text-slate-400">{invoice.type_facture} · {invoice.libelle}</span>
                    </td>
                    <td className="px-5 py-4">
                      <span className="block text-white">{invoice.local_nom || 'Local municipal'}</span>
                      <span className="text-xs text-slate-400">{formatDate(invoice.periode_debut)} – {formatDate(invoice.periode_fin)}</span>
                    </td>
                    <td className="px-5 py-4">{formatDate(invoice.date_limite)}</td>
                    <td className="px-5 py-4 font-semibold text-white">{formatAmount(invoice.montant)}</td>
                    <td className="px-5 py-4">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                        paid ? 'bg-emerald-500/10 text-emerald-300' :
                          status === 'EN_RETARD' ? 'bg-red-500/10 text-red-300' : 'bg-amber-500/10 text-amber-200'
                      }`}>{STATUS_LABELS[status] || status}</span>
                    </td>
                    <td className="px-5 py-4">
                      {paid ? (
                        <button type="button" onClick={() => downloadReceipt(invoice.id)} disabled={busyInvoiceId === invoice.id} className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50">
                          <Download className="h-4 w-4" /> Quittance PDF
                        </button>
                      ) : (
                        <button type="button" onClick={() => startPayment(invoice.id)} disabled={busyInvoiceId === invoice.id} className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50">
                          <CreditCard className="h-4 w-4" /> {busyInvoiceId === invoice.id ? 'Vérification…' : paymentReturned ? 'Vérifier le paiement' : 'Payer'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {!loading && invoices.length === 0 && (
                <tr><td colSpan="6" className="px-5 py-12 text-center text-slate-500">Aucun avis d’échéance pour le moment.</td></tr>
              )}
              {loading && <tr><td colSpan="6" className="px-5 py-12 text-center text-slate-400">Chargement des avis…</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
