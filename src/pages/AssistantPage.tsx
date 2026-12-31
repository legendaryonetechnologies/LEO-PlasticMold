import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkles, Send, ArrowRight, ShieldCheck } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { calcDispatchTotals, getLotStockKg, getMaintenanceFlag } from '../lib/calculations';
import { formatCurrency, formatNumber } from '../lib/format';
import { Button, Card, PageHeader, inputClass } from '../components/ui/Primitives';

interface AssistantReply {
  id: string;
  question: string;
  answer: string;
  filterExplanation: string;
  items: { label: string; meta: string; to: string }[];
  abstained?: boolean;
}

const SUGGESTED_QUESTIONS = [
  'Which moulds are on maintenance hold or overdue?',
  'Which polymer lots are low stock or quarantined?',
  'How many work orders are currently in production?',
  'Which inspection batches are pending review or on hold?',
  'What is the outstanding invoice balance?',
  'Summarize total recorded cycles and rejects.',
];

export const AssistantPage: React.FC = () => {
  const db = useAppStore((s) => s.db);
  const session = useAppStore((s) => s.session);
  const navigate = useNavigate();

  const [input, setInput] = useState('');
  const [history, setHistory] = useState<AssistantReply[]>([]);

  const branchOk = (branchId: string) =>
    session.activeBranchId === 'ALL' || branchId === session.activeBranchId;
  const branchLabel =
    session.activeBranchId === 'ALL'
      ? 'All Branches'
      : db.branches.find((b) => b.id === session.activeBranchId)?.name || session.activeBranchId;

  const answerQuestion = (rawQ: string) => {
    const q = rawQ.trim();
    if (!q) return;
    const lower = q.toLowerCase();

    let reply: AssistantReply = {
      id: `${Date.now()}`,
      question: q,
      answer: '',
      filterExplanation: `Scope: ${branchLabel} • Evaluated strictly against local stored records.`,
      items: [],
    };

    if (lower.includes('mould') || lower.includes('maintenance') || lower.includes('overdue') || lower.includes('hold')) {
      const matches = db.moulds.filter(
        (m) =>
          !m.archived &&
          branchOk(m.branchId) &&
          (m.status === 'Maintenance Hold' ||
            m.status === 'Under Repair' ||
            getMaintenanceFlag(m.maintenanceDate) === 'overdue')
      );
      reply.answer =
        matches.length > 0
          ? `Found ${matches.length} mould record${matches.length === 1 ? '' : 's'} on Maintenance Hold, Under Repair, or with an overdue maintenance date.`
          : 'No moulds are currently on maintenance hold, under repair, or overdue in this branch scope.';
      reply.filterExplanation += ' Rule: status ∈ {Maintenance Hold, Under Repair} OR maintenanceDate < today.';
      reply.items = matches.map((m) => ({
        label: `${m.mouldId} — ${m.productName}`,
        meta: `${m.status} • Due ${m.maintenanceDate}`,
        to: `/moulds?focus=${m.id}`,
      }));
    } else if (lower.includes('polymer') || lower.includes('lot') || lower.includes('low stock') || lower.includes('quarantin') || lower.includes('material')) {
      const threshold = db.settings.lowStockThresholdKg;
      const matches = db.materialLots.filter(
        (l) => !l.archived && branchOk(l.branchId) && (l.status === 'Quarantined' || getLotStockKg(l) < threshold)
      );
      reply.answer =
        matches.length > 0
          ? `Found ${matches.length} polymer lot${matches.length === 1 ? '' : 's'} that are Quarantined or below the ${threshold} kg low-stock threshold.`
          : `All active polymer lots are above ${threshold} kg and unquarantined.`;
      reply.filterExplanation += ` Rule: status = Quarantined OR stockOnHandKg < ${threshold}.`;
      reply.items = matches.map((l) => ({
        label: `${l.batchNo} — ${l.gradeLabel}`,
        meta: `${l.status} • ${formatNumber(getLotStockKg(l), 1)} kg on hand`,
        to: `/materials?focus=${l.id}`,
      }));
    } else if (lower.includes('work order') || lower.includes('in production') || lower.includes('schedule')) {
      const matches = db.workOrders.filter(
        (w) => !w.archived && branchOk(w.branchId) && (lower.includes('in production') ? w.status === 'In Production' : !['Completed', 'Cancelled'].includes(w.status))
      );
      reply.answer = `Found ${matches.length} matching work order${matches.length === 1 ? '' : 's'} in ${branchLabel}.`;
      reply.filterExplanation += lower.includes('in production')
        ? ' Rule: status = In Production.'
        : ' Rule: status ∉ {Completed, Cancelled}.';
      reply.items = matches.slice(0, 8).map((w) => ({
        label: `${w.workOrderNo} — ${w.customer}`,
        meta: `${w.status} • ${w.sku} • ${formatNumber(w.targetQty)} ${w.unit}`,
        to: `/orders?focus=${w.id}`,
      }));
    } else if (lower.includes('inspection') || lower.includes('qc') || lower.includes('pending')) {
      const matches = db.inspections.filter(
        (i) => !i.archived && branchOk(i.branchId) && ['Pending Review', 'Hold', 'Rework Logged'].includes(i.releaseStatus)
      );
      reply.answer =
        matches.length > 0
          ? `${matches.length} inspection batch${matches.length === 1 ? ' is' : 'es are'} currently awaiting review, on hold, or in rework.`
          : 'No inspection batches are pending review or on hold.';
      reply.filterExplanation += ' Rule: releaseStatus ∈ {Pending Review, Hold, Rework Logged}.';
      reply.items = matches.map((i) => ({
        label: `${i.batchRef} (${i.workOrderRef})`,
        meta: `${i.releaseStatus} • ${formatNumber(i.inspectedQty)} pcs inspected`,
        to: `/inspection?focus=${i.id}`,
      }));
    } else if (lower.includes('invoice') || lower.includes('balance') || lower.includes('outstanding') || lower.includes('dispatch') || lower.includes('paid')) {
      const active = db.dispatches.filter((d) => !d.archived && d.status !== 'Voided' && branchOk(d.branchId));
      const outstanding = active.reduce((s, d) => s + calcDispatchTotals(d).balanceDue, 0);
      const unpaid = active.filter((d) => calcDispatchTotals(d).balanceDue > 0.01);
      reply.answer = `Total outstanding balance across ${unpaid.length} open demo invoice${unpaid.length === 1 ? '' : 's'} is ${formatCurrency(outstanding, db.settings.currencySymbol)}.`;
      reply.filterExplanation += ' Rule: dispatch status ≠ Voided AND balanceDue > 0.';
      reply.items = unpaid.map((d) => ({
        label: `${d.invoiceNo} — ${d.customer}`,
        meta: `Balance ${formatCurrency(calcDispatchTotals(d).balanceDue, db.settings.currencySymbol)} (${d.status})`,
        to: `/dispatch?focus=${d.id}`,
      }));
    } else if (lower.includes('cycle') || lower.includes('reject') || lower.includes('output') || lower.includes('yield')) {
      const logs = db.shiftLogs.filter((l) => !l.archived && l.status !== 'Voided' && branchOk(l.branchId));
      const cycles = logs.reduce((s, l) => s + l.enteredCycleCount, 0);
      const pcs = logs.reduce((s, l) => s + l.actualPieces, 0);
      const rej = logs.reduce((s, l) => s + l.rejectQty, 0);
      reply.answer = `Across ${logs.length} active shift logs: ${formatNumber(cycles)} entered cycles, ${formatNumber(pcs)} actual pieces, and ${formatNumber(rej)} rejects.`;
      reply.filterExplanation += ' Rule: aggregated sum over non-archived, non-voided shiftLogs.';
      reply.items = logs.slice(0, 5).map((l) => ({
        label: `${l.refCode} (${l.workOrderRef})`,
        meta: `${l.enteredCycleCount} cycles • ${formatNumber(l.actualPieces)} pcs • ${l.rejectQty} rej`,
        to: `/production`,
      }));
    } else {
      reply.abstained = true;
      reply.answer =
        'I cannot answer that question. This simulated local assistant only supports deterministic lookups over stored LEO PlasticMold records (mould holds, polymer stock, work orders, QC queue, recorded cycles/rejects, and outstanding invoices). It does not provide predictions, process settings, or external AI answers.';
      reply.filterExplanation = 'Abstained safely — no matching rule selector for this query.';
    }

    setHistory((prev) => [reply, ...prev]);
    setInput('');
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Local Assistant Demo"
        subtitle="Deterministic rule-based query helper reading directly from your browser's stored records."
        badge="Simulated local assistant — no external AI"
      />

      <Card className="p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs text-graphite-600 dark:text-graphite-300">
          <ShieldCheck className="h-4 w-4 text-limeaccent-600 shrink-0" />
          <span>
            Active scope: <strong>{branchLabel}</strong>. Zero external models, API calls, or automatic record mutations.
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            answerQuestion(input);
          }}
          className="flex gap-2"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about moulds on hold, low stock lots, work orders, QC queue, cycles, or invoices…"
            className={inputClass}
          />
          <Button type="submit" variant="primary">
            <Send className="h-4 w-4" /> Ask
          </Button>
        </form>

        <div className="flex flex-wrap gap-1.5">
          {SUGGESTED_QUESTIONS.map((sq) => (
            <button
              key={sq}
              onClick={() => answerQuestion(sq)}
              className="text-xs px-2.5 py-1.5 rounded-lg bg-graphite-100 dark:bg-graphite-800 hover:bg-electric-50 dark:hover:bg-electric-900/30 hover:text-electric-700 dark:hover:text-electric-300 border border-graphite-200 dark:border-graphite-700 transition-colors"
            >
              {sq}
            </button>
          ))}
        </div>
      </Card>

      {history.length === 0 ? (
        <Card className="p-10 text-center">
          <Sparkles className="h-8 w-8 text-electric-500 mx-auto mb-2 opacity-80" />
          <h3 className="text-sm font-semibold text-graphite-900 dark:text-white">Pick a suggested question above</h3>
          <p className="text-xs text-graphite-500 mt-1">
            Responses display verified counts, applied filter logic, and links straight to the matching records.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {history.map((r) => (
            <Card key={r.id} className="p-4 space-y-2.5">
              <div className="text-xs font-semibold text-electric-600 dark:text-electric-400">
                Q: {r.question}
              </div>
              <p className={`text-sm ${r.abstained ? 'text-amber-700 dark:text-amber-300' : 'text-graphite-900 dark:text-white'}`}>
                {r.answer}
              </p>
              <div className="text-[11px] font-mono text-graphite-500 bg-graphite-50 dark:bg-graphite-800/60 px-2.5 py-1.5 rounded">
                {r.filterExplanation}
              </div>
              {r.items.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  {r.items.map((item, idx) => (
                    <button
                      key={idx}
                      onClick={() => navigate(item.to)}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-graphite-200 dark:border-graphite-800 hover:border-electric-400 text-left text-xs transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-graphite-900 dark:text-white truncate">{item.label}</div>
                        <div className="text-[11px] text-graphite-500 truncate">{item.meta}</div>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 text-electric-500 shrink-0" />
                    </button>
                  ))}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};
