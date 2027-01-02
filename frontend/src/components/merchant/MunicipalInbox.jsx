import communeName from '../../services/commune';
import { useCallback, useEffect, useState } from 'react';
import { BellRing, Download, FileText, Mail, RefreshCw } from 'lucide-react';
import { apiFetch } from '../../services/api';

const API_BASE = 'http://localhost:5000/api/v1';

const formatDate = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('fr-FR');
};

const messageTypeLabels = {
  MESSAGE: 'Message',
  RAPPEL: 'Rappel',
  DOCUMENT: 'Document administratif'
};

export default function MunicipalInbox({ onOpenDocuments, onUnreadCountChange }) {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState(null);
  const [error, setError] = useState('');

  const loadMessages = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    setError('');
    try {
      const response = await apiFetch(`${API_BASE}/commercant/messages`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Impossible de charger la boîte de réception.');
      const inboxMessages = data.data || [];
      setMessages(inboxMessages);
      onUnreadCountChange?.(inboxMessages.filter((message) => !message.read_at).length);
    } catch (loadError) {
      setError(loadError.message || 'Erreur lors du chargement des messages.');
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [onUnreadCountChange]);

  useEffect(() => {
    const initialLoadId = window.setTimeout(() => loadMessages(), 0);
    const intervalId = window.setInterval(() => loadMessages(false), 30000);
    return () => {
      window.clearTimeout(initialLoadId);
      window.clearInterval(intervalId);
    };
  }, [loadMessages]);

  const markAsRead = async (message) => {
    if (message.read_at) return;
    try {
      const response = await apiFetch(`${API_BASE}/commercant/messages/${message.id}/lu`, { method: 'PUT' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Impossible de marquer ce message comme lu.');
      onUnreadCountChange?.(Math.max(
        0,
        messages.filter((item) => !item.read_at).length - 1
      ));
      setMessages((current) => current.map((item) =>
        item.id === message.id ? { ...item, read_at: item.read_at || new Date().toISOString() } : item
      ));
    } catch (readError) {
      setError(readError.message || 'Erreur lors de la mise à jour du message.');
    }
  };

  const downloadAttachment = async (attachment) => {
    setDownloadingId(attachment.id);
    setError('');
    try {
      const response = await apiFetch(`${API_BASE}/messagerie/fichiers/${attachment.id}`);
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.message || 'Impossible de télécharger ce document.');
      }
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = attachment.original_name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (downloadError) {
      setError(downloadError.message || 'Erreur lors du téléchargement du document.');
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <section className="mx-auto w-full max-w-4xl space-y-5 animate-fade-in">
      <header className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">Messagerie & Notifications</h2>
          <p className="mt-1 text-sm text-slate-400">Communications officielles de la Mairie de {communeName()}.</p>
        </div>
        <button
          type="button"
          onClick={() => loadMessages()}
          disabled={loading}
          aria-label="Actualiser les messages"
          className="rounded-xl border border-slate-700 bg-slate-800 p-3 text-slate-200 hover:bg-slate-700 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </header>

      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">{error}</p>}
      {loading ? (
        <p className="rounded-2xl border border-slate-800 bg-slate-900 p-6 text-sm text-slate-400">Chargement de votre boîte de réception…</p>
      ) : messages.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center">
          <Mail className="mx-auto mb-3 h-8 w-8 text-slate-500" />
          <p className="text-sm text-slate-300">Votre boîte de réception est vide.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {messages.map((message) => (
            <article
              key={message.id}
              className={`rounded-2xl border bg-slate-900 p-6 shadow-xl ${
                message.read_at ? 'border-slate-800' : 'border-amber-500/40'
              }`}
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-amber-400">
                      {message.message_type === 'RAPPEL' && <BellRing aria-hidden="true" className="h-3.5 w-3.5" />}
                      {messageTypeLabels[message.message_type] || 'Message'}
                    </span>
                    {!message.read_at && (
                      <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-300">
                        Nouveau
                      </span>
                    )}
                  </div>
                  <h3 className="mt-1 text-lg font-bold text-white">{message.title}</h3>
                  <p className="mt-1 text-xs text-slate-500">{formatDate(message.created_at)}</p>
                </div>
                {!message.read_at && (
                  <button
                    type="button"
                    onClick={() => markAsRead(message)}
                    className="text-left text-xs font-semibold text-amber-400 hover:text-amber-300"
                  >
                    Marquer comme lu
                  </button>
                )}
              </div>

              <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-slate-300">
                {message.bail_statut === 'RESILIE' && message.bail_motif_resiliation
                  ? `Le Super-Admin a résilié le contrat de bail.\n\nMotif de résiliation :\n${message.bail_motif_resiliation}`
                  : message.bail_signature_commercant
                    ? message.body.replace(/Consultez « Mes documents administratifs ».*$/i, 'Les signatures des deux parties sont enregistrées.')
                    : message.body}
              </p>
              {message.bail_statut === 'RESILIE' ? (
                <p className="mt-4 text-xs font-semibold text-red-300">Contrat résilié</p>
              ) : message.bail_id && (
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  {message.bail_signature_commercant ? (
                    <span className="text-xs font-semibold text-emerald-300">Contrat signé par les deux parties</span>
                  ) : (
                    <span className="text-xs font-semibold text-amber-300">Votre signature est requise</span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (!message.read_at) markAsRead(message);
                      onOpenDocuments?.();
                    }}
                    className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
                  >
                    {message.bail_signature_commercant ? 'Consulter le contrat signé' : 'Consulter et signer le contrat'}
                  </button>
                </div>
              )}
              {message.attachments?.length > 0 && (
                <div className="mt-5 space-y-2 border-t border-slate-800 pt-4">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Documents joints</h4>
                  {message.attachments.map((attachment) => (
                    <div key={attachment.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-800/60 px-4 py-3">
                      <span className="flex min-w-0 items-center gap-2 text-sm text-slate-200">
                        <FileText className="h-4 w-4 flex-shrink-0 text-amber-400" />
                        <span className="truncate">{attachment.original_name}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => downloadAttachment(attachment)}
                        disabled={downloadingId === attachment.id}
                        className="inline-flex items-center gap-2 text-xs font-semibold text-amber-400 hover:text-amber-300 disabled:opacity-50"
                      >
                        <Download className="h-4 w-4" />
                        {downloadingId === attachment.id ? 'Téléchargement…' : 'Télécharger'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
