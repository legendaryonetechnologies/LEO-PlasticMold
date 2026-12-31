import React, { useState } from 'react';
import { MessageSquareText, Copy, Send, CheckCircle2, Info } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { can, ROLES } from '../lib/permissions';
import { formatDateTime } from '../lib/format';
import type { CommTemplate } from '../types/domain';
import { AccessDenied, Button, Card, Field, PageHeader, StatusBadge, inputClass } from '../components/ui/Primitives';

export const CommunicationsPage: React.FC = () => {
  const db = useAppStore((s) => s.db);
  const session = useAppStore((s) => s.session);
  const addCommMessage = useAppStore((s) => s.addCommMessage);
  const updateCommStatus = useAppStore((s) => s.updateCommStatus);
  const addToast = useAppStore((s) => s.addToast);

  const [channel, setChannel] = useState<'WhatsApp Demo' | 'Local Reminder'>('WhatsApp Demo');
  const [eventType, setEventType] = useState<CommTemplate['eventType']>('Invoice Posted');
  const [recipientAlias, setRecipientAlias] = useState('Customer Dispatch Desk (Demo)');
  const [relatedRef, setRelatedRef] = useState(db.dispatches[0]?.invoiceNo || 'WO-2026-101');
  const [message, setMessage] = useState(
    'DEMO NOTICE: Invoice LPM-INV-2601 posted for 10,000 pcs. This is a simulated local message preview — no external message sent.'
  );

  if (!can(session.activeRole, 'communications', 'view')) {
    return <AccessDenied moduleName="Communications Demo" roleLabel={ROLES[session.activeRole].label} />;
  }

  const applyTemplate = (tpl: CommTemplate) => {
    setEventType(tpl.eventType);
    const filled = tpl.body
      .replace('{{ref}}', relatedRef || 'REF-001')
      .replace('{{detail}}', `${new Date().toLocaleDateString('en-IN')}`);
    setMessage(filled);
  };

  const handleSave = (status: 'Draft' | 'Simulated Sent') => {
    if (!recipientAlias.trim() || !message.trim()) {
      addToast({ type: 'error', title: 'Recipient alias and message are required' });
      return;
    }
    const branchId = session.activeBranchId === 'ALL' ? db.branches[0]?.id || 'BR-CHN' : session.activeBranchId;
    addCommMessage({
      branchId,
      recipientAlias,
      channel,
      eventType,
      relatedRef,
      message,
      status,
    });
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      addToast({ type: 'success', title: 'Copied draft to clipboard' });
    } catch {
      addToast({ type: 'info', title: 'Select text manually to copy' });
    }
  };

  const visibleMessages = db.communications.filter(
    (c) => session.activeBranchId === 'ALL' || c.branchId === session.activeBranchId
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="Communications Workspace"
        subtitle="WhatsApp notification demo & local reminders. Strictly simulated — never sends real messages or connects to WhatsApp."
        badge="Simulated Only"
      />

      <div className="p-3 rounded-xl bg-electric-50 dark:bg-electric-950/40 border border-electric-200 dark:border-electric-800 text-xs text-electric-800 dark:text-electric-200 flex items-start gap-2.5">
        <Info className="h-4 w-4 shrink-0 mt-0.5" />
        <span>
          <strong>WhatsApp notification demo:</strong> Drafts are stored locally in browser storage with fictional recipient aliases only.
          No external APIs, phone credentials, or real message delivery exist in this frontend-only demonstration.
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-4 space-y-3.5">
          <h3 className="text-sm font-semibold text-graphite-900 dark:text-white flex items-center gap-2">
            <MessageSquareText className="h-4 w-4 text-electric-600" />
            Draft Preview Composer
          </h3>

          <div className="flex flex-wrap gap-1.5">
            {db.settings.templates.map((tpl) => (
              <button
                key={tpl.id}
                onClick={() => applyTemplate(tpl)}
                className="text-[11px] px-2.5 py-1 rounded-md bg-graphite-100 dark:bg-graphite-800 hover:bg-graphite-200 dark:hover:bg-graphite-700 text-graphite-700 dark:text-graphite-200 transition-colors"
              >
                {tpl.name}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Channel">
              <select value={channel} onChange={(e) => setChannel(e.target.value as 'WhatsApp Demo' | 'Local Reminder')} className={inputClass}>
                <option value="WhatsApp Demo">WhatsApp notification demo</option>
                <option value="Local Reminder">Local Reminder</option>
              </select>
            </Field>
            <Field label="Event Type">
              <select value={eventType} onChange={(e) => setEventType(e.target.value as CommTemplate['eventType'])} className={inputClass}>
                <option value="Work Order Scheduled">Work Order Scheduled</option>
                <option value="Maintenance Due">Maintenance Due</option>
                <option value="Inspection Released">Inspection Released</option>
                <option value="Invoice Posted">Invoice Posted</option>
                <option value="Payment Follow-up">Payment Follow-up</option>
              </select>
            </Field>
            <Field label="Recipient Alias (Fictional)" required>
              <input value={recipientAlias} onChange={(e) => setRecipientAlias(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Related Reference">
              <input value={relatedRef} onChange={(e) => setRelatedRef(e.target.value)} className={inputClass} />
            </Field>
          </div>

          <Field label="Message Body" required>
            <textarea rows={4} value={message} onChange={(e) => setMessage(e.target.value)} className={inputClass} />
          </Field>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button variant="outline" size="sm" onClick={handleCopy}>
              <Copy className="h-3.5 w-3.5" /> Copy Draft
            </Button>
            <Button variant="secondary" size="sm" onClick={() => handleSave('Draft')}>
              Save Draft
            </Button>
            <Button variant="primary" size="sm" onClick={() => handleSave('Simulated Sent')}>
              <Send className="h-3.5 w-3.5" /> Mark Simulated Sent
            </Button>
          </div>
        </Card>

        <Card className="p-4 flex flex-col">
          <h3 className="text-sm font-semibold text-graphite-900 dark:text-white mb-3">
            Local Notification Log ({visibleMessages.length})
          </h3>
          <div className="space-y-2.5 overflow-y-auto max-h-[420px]">
            {visibleMessages.map((msg) => (
              <div key={msg.id} className="p-3 rounded-lg border border-graphite-200 dark:border-graphite-800 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-graphite-900 dark:text-white truncate">{msg.recipientAlias}</span>
                  <StatusBadge status={msg.status} />
                </div>
                <div className="text-[11px] text-graphite-500 flex items-center gap-2">
                  <span>{msg.channel}</span>
                  <span>•</span>
                  <span className="font-mono">{msg.relatedRef}</span>
                </div>
                <p className="text-graphite-700 dark:text-graphite-300 bg-graphite-50 dark:bg-graphite-800/60 p-2 rounded">
                  {msg.message}
                </p>
                <div className="flex items-center justify-between text-[10px] text-graphite-400">
                  <span>{formatDateTime(msg.createdAt)}</span>
                  {msg.status === 'Draft' && (
                    <button
                      onClick={() => updateCommStatus(msg.id, 'Simulated Sent')}
                      className="text-electric-600 dark:text-electric-400 hover:underline font-medium"
                    >
                      Mark Simulated Sent
                    </button>
                  )}
                  {msg.status === 'Simulated Sent' && (
                    <button
                      onClick={() => updateCommStatus(msg.id, 'Acknowledged')}
                      className="text-limeaccent-700 dark:text-limeaccent-400 hover:underline font-medium inline-flex items-center gap-1"
                    >
                      <CheckCircle2 className="h-3 w-3" /> Acknowledge
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
};
