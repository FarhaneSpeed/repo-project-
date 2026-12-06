import { useCallback, useEffect, useRef, useState } from 'react';
import { FileText, Mail, Paperclip, RefreshCw, Send } from 'lucide-react';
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

export default function MunicipalMessaging({ onUnreadCountChange }) {
  const [recipients, setRecipients] = useState([]);
  const [messages, setMessages] = useState([]);
  const [recipientId, setRecipientId] = useState('ALL');
  const [messageType, setMessageType] = useState('MESSAGE');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const fileInputRef = useRef(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [recipientsResponse, messagesResponse] = await Promise.all([
        apiFetch(`${API_BASE}/messagerie/admin/commercants`),
        apiFetch(`${API_BASE}/messagerie/admin/messages`)
      ]);
      const [recipientsData, messagesData] = await Promise.all([
        recipientsResponse.json(),
        messagesResponse.json()
      ]);
      if (!recipientsResponse.ok) {
        throw new Error(recipientsData.message || 'Impossible de charger les commerçants.');
      }
      if (!messagesResponse.ok) {
        throw new Error(messagesData.message || 'Impossible de charger les messages envoyés.');
      }
      setRecipients(recipientsData.data || []);
      const sentMessages = messagesData.data || [];
      setMessages(sentMessages);
      onUnreadCountChange?.(sentMessages.reduce(
        (total, message) => total + Math.max(0, Number(message.recipient_count) - Number(message.read_count)),
        0
      ));
    } catch (loadError) {
      setError(loadError.message || 'Erreur lors du chargement de la messagerie.');
    } finally {
      setLoading(false);
    }
  }, [onUnreadCountChange]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => loadData(), 0);
    return () => window.clearTimeout(timeoutId);
  }, [loadData]);

  const sendMessage = async (event) => {
    event.preventDefault();
    setError('');
    setSuccess('');
    setSending(true);

    try {
      const formData = new FormData();
      formData.set('title', title.trim());
      formData.set('body', body.trim());
      formData.set('message_type', messageType);
      if (recipientId !== 'ALL') formData.set('recipient_id', recipientId);
      files.forEach((file) => formData.append('attachments', file));

      const response = await apiFetch(`${API_BASE}/messagerie/admin/messages`, {
        method: 'POST',
        body: formData
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || "L'envoi du message a échoué.");
      }

      setTitle('');
      setBody('');
      setFiles([]);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setRecipientId('ALL');
      setSuccess(data.message || 'Message envoyé avec succès.');
      await loadData();
    } catch (sendError) {
      setError(sendError.message || "Erreur lors de l'envoi du message.");
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="space-y-6 text-white">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Messagerie municipale</h2>
          <p className="text-sm text-slate-400 mt-1">
            Envoyez des informations et des documents aux comptes commerçants, avec ou sans local attribué.
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Actualiser
        </button>
      </header>

      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">{error}</p>}
      {success && <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-300">{success}</p>}

      <form onSubmit={sendMessage} className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
        <h3 className="flex items-center gap-2 font-bold text-white">
          <Send className="h-4 w-4 text-amber-400" />
          Nouveau message
        </h3>

        <div className="grid gap-4 md:grid-cols-2">
          <label className="space-y-2 text-sm text-slate-300">
            Destinataires
            <select
              value={recipientId}
              onChange={(event) => setRecipientId(event.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-white outline-none focus:border-amber-500"
            >
              <option value="ALL">Tous les commerçants ({recipients.length})</option>
              {recipients.map((recipient) => (
                <option key={recipient.id} value={recipient.id}>
                  {[recipient.prenom, recipient.nom].filter(Boolean).join(' ') || recipient.email} — {recipient.email}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-2 text-sm text-slate-300">
            Type de communication
            <select
              value={messageType}
              onChange={(event) => setMessageType(event.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-white outline-none focus:border-amber-500"
            >
              <option value="MESSAGE">Message</option>
              <option value="RAPPEL">Rappel</option>
              <option value="DOCUMENT">Document administratif</option>
            </select>
          </label>
        </div>

        <label className="block space-y-2 text-sm text-slate-300">
          Objet
          <input
            required
            maxLength={200}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-white outline-none focus:border-amber-500"
            placeholder="Ex. Formulaire administratif à compléter"
          />
        </label>

        <label className="block space-y-2 text-sm text-slate-300">
          Message
          <textarea
            required
            maxLength={10000}
            rows={5}
            value={body}
            onChange={(event) => setBody(event.target.value)}
            className="w-full resize-y rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-white outline-none focus:border-amber-500"
            placeholder="Rédigez les instructions, rappels ou informations à transmettre."
          />
        </label>

        <label className="flex cursor-pointer flex-col gap-2 rounded-xl border border-dashed border-slate-700 bg-slate-950/60 p-4 text-sm text-slate-300 hover:border-amber-500/60">
          <span className="flex items-center gap-2 font-semibold text-white">
            <Paperclip className="h-4 w-4 text-amber-400" />
            Joindre des documents (PDF, Word, Excel, texte ou image; 5 fichiers maximum, 10 Mo chacun)
          </span>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.doc,.docx,.xls,.xlsx,.odt,.ods,.txt,.png,.jpg,.jpeg"
            onChange={(event) => setFiles(Array.from(event.target.files || []))}
            className="text-xs text-slate-400 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-800 file:px-3 file:py-2 file:text-slate-200"
          />
          {files.length > 0 && <span className="text-xs text-slate-400">{files.map((file) => file.name).join(' · ')}</span>}
        </label>

        <button
          type="submit"
          disabled={sending || recipients.length === 0}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-bold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
          {sending ? 'Envoi en cours…' : 'Envoyer le message'}
        </button>
        {recipients.length === 0 && !loading && (
          <p className="text-xs text-amber-300">Aucun compte commerçant n’est disponible comme destinataire.</p>
        )}
      </form>

      <section className="space-y-4">
        <h3 className="flex items-center gap-2 text-lg font-bold">
          <Mail className="h-5 w-5 text-amber-400" />
          Messages envoyés
        </h3>
        {loading && messages.length === 0 ? (
          <p className="rounded-xl border border-slate-800 bg-slate-900 p-5 text-sm text-slate-400">Chargement des messages…</p>
        ) : messages.length === 0 ? (
          <p className="rounded-xl border border-slate-800 bg-slate-900 p-5 text-sm text-slate-400">Aucun message envoyé pour le moment.</p>
        ) : (
          <div className="space-y-3">
            {messages.map((message) => (
              <article key={message.id} className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <span className="text-xs font-semibold uppercase tracking-wide text-amber-400">
                      {messageTypeLabels[message.message_type] || 'Message'}
                    </span>
                    <h4 className="mt-1 font-bold text-white">{message.title}</h4>
                  </div>
                  <time className="text-xs text-slate-500">{formatDate(message.created_at)}</time>
                </div>
                <p className="mt-3 whitespace-pre-wrap text-sm text-slate-300">{message.body}</p>
                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-400">
                  <span>{message.recipient_count} destinataire{Number(message.recipient_count) === 1 ? '' : 's'}</span>
                  <span>{message.read_count} lecture{Number(message.read_count) === 1 ? '' : 's'}</span>
                  {(message.attachments || []).map((attachment) => (
                    <span key={attachment.id} className="inline-flex items-center gap-1">
                      <FileText className="h-3.5 w-3.5 text-amber-400" />
                      {attachment.original_name}
                    </span>
                  ))}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </section>
  );
}
