import React, { useState } from 'react';
import {
  Building2,
  Download,
  Upload,
  RotateCcw,
  Shield,
  Save,
  Plus,
  AlertTriangle,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { can, ROLE_LIST, ROLES } from '../lib/permissions';
import { downloadJson } from '../lib/exporters';
import { formatDateTime } from '../lib/format';
import { AccessDenied, Button, Card, Field, Modal, PageHeader, StatusBadge, inputClass } from '../components/ui/Primitives';
import { BrandLogo } from '../components/ui/BrandLogo';

type SettingsTab = 'profile' | 'branches' | 'roles' | 'audit' | 'data';

export const SettingsPage: React.FC = () => {
  const db = useAppStore((s) => s.db);
  const session = useAppStore((s) => s.session);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const upsertBranch = useAppStore((s) => s.upsertBranch);
  const upsertMachine = useAppStore((s) => s.upsertMachine);
  const restoreDatabase = useAppStore((s) => s.restoreDatabase);
  const resetDemoData = useAppStore((s) => s.resetDemoData);
  const addToast = useAppStore((s) => s.addToast);

  const [tab, setTab] = useState<SettingsTab>('profile');
  const [profile, setProfile] = useState({
    companyName: db.settings.companyName,
    gstinPlaceholder: db.settings.gstinPlaceholder,
    address: db.settings.address,
    currencySymbol: db.settings.currencySymbol,
    defaultTaxLabel: db.settings.defaultTaxLabel,
    defaultTaxRatePercent: String(db.settings.defaultTaxRatePercent),
    lowStockThresholdKg: String(db.settings.lowStockThresholdKg),
    dateFormat: db.settings.dateFormat,
    workingHoursLabel: db.settings.workingHoursLabel,
    invoicePrefix: db.settings.invoicePrefix,
    workOrderPrefix: db.settings.workOrderPrefix,
  });

  const [newBranch, setNewBranch] = useState({ code: '', name: '', city: '', state: 'Tamil Nadu' });
  const [newMachine, setNewMachine] = useState({
    code: '',
    label: '',
    branchId: db.branches[0]?.id || 'BR-CHN',
    tonnageLabel: '160T Class (Label)',
    bay: 'Bay C1',
    status: 'Idle' as const,
  });

  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  if (!can(session.activeRole, 'settings', 'view')) {
    return <AccessDenied moduleName="Settings & Administration" roleLabel={ROLES[session.activeRole].label} />;
  }

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings({
      ...profile,
      defaultTaxRatePercent: Number(profile.defaultTaxRatePercent) || 0,
      lowStockThresholdKg: Number(profile.lowStockThresholdKg) || 100,
    });
  };

  const handleBackup = () => {
    downloadJson(`leo-plasticmold-backup-${new Date().toISOString().slice(0, 10)}.json`, db);
    addToast({ type: 'success', title: 'JSON backup downloaded' });
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = restoreDatabase(parsed);
      if (!res.ok) {
        addToast({ type: 'error', title: 'Restore rejected (existing data preserved)', message: res.error });
      }
    } catch {
      addToast({ type: 'error', title: 'Invalid JSON backup file (existing data preserved)' });
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Settings & Local Administration"
        subtitle="Company branding, multi-branch & machine configuration, demo roles matrix, audit log and JSON backup/restore."
        badge="System"
      />

      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(
          [
            ['profile', 'Company & Policies'],
            ['branches', 'Branches & Machines'],
            ['roles', 'Demo Roles Matrix'],
            ['audit', `Audit Log (${db.activities.length})`],
            ['data', 'Backup & Reset'],
          ] as [SettingsTab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap border transition-colors ${
              tab === key
                ? 'bg-graphite-900 text-limeaccent-400 border-graphite-900 dark:bg-electric-600 dark:text-white dark:border-electric-600'
                : 'bg-white dark:bg-graphite-900 text-graphite-600 dark:text-graphite-300 border-graphite-200 dark:border-graphite-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'profile' && (
        <Card className="p-5">
          <div className="flex items-center justify-between flex-wrap gap-3 pb-4 mb-4 border-b border-graphite-200 dark:border-graphite-800">
            <BrandLogo invertText={false} />
            <div className="text-right text-xs text-graphite-500">
              <div>Official Website: <a href="https://www.legendaryone.in" target="_blank" rel="noreferrer" className="text-electric-600 hover:underline">legendaryone.in</a></div>
              <div>Tagline: {db.settings.tagline}</div>
            </div>
          </div>

          <form onSubmit={handleSaveProfile} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="Company Name (Printable Header)">
              <input value={profile.companyName} onChange={(e) => setProfile({ ...profile, companyName: e.target.value })} className={inputClass} />
            </Field>
            <Field label="GSTIN Demo Placeholder">
              <input value={profile.gstinPlaceholder} onChange={(e) => setProfile({ ...profile, gstinPlaceholder: e.target.value })} className={inputClass} />
            </Field>
            <div className="md:col-span-2">
              <Field label="Factory Address">
                <input value={profile.address} onChange={(e) => setProfile({ ...profile, address: e.target.value })} className={inputClass} />
              </Field>
            </div>
            <Field label="Currency Symbol">
              <input value={profile.currencySymbol} onChange={(e) => setProfile({ ...profile, currencySymbol: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Date Format">
              <select value={profile.dateFormat} onChange={(e) => setProfile({ ...profile, dateFormat: e.target.value as typeof profile.dateFormat })} className={inputClass}>
                <option value="dd MMM yyyy">dd MMM yyyy (31 Dec 2026)</option>
                <option value="dd/MM/yyyy">dd/MM/yyyy (31/12/2026)</option>
                <option value="yyyy-MM-dd">yyyy-MM-dd (2026-12-31)</option>
              </select>
            </Field>
            <Field label="Default Tax Label (Demo)">
              <input value={profile.defaultTaxLabel} onChange={(e) => setProfile({ ...profile, defaultTaxLabel: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Default Tax Rate % (User-entered)">
              <input type="number" step="0.1" value={profile.defaultTaxRatePercent} onChange={(e) => setProfile({ ...profile, defaultTaxRatePercent: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Low Stock Threshold (kg)">
              <input type="number" min="1" value={profile.lowStockThresholdKg} onChange={(e) => setProfile({ ...profile, lowStockThresholdKg: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Working Hours / Shift Policy">
              <input value={profile.workingHoursLabel} onChange={(e) => setProfile({ ...profile, workingHoursLabel: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Invoice Prefix">
              <input value={profile.invoicePrefix} onChange={(e) => setProfile({ ...profile, invoicePrefix: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Work Order Prefix">
              <input value={profile.workOrderPrefix} onChange={(e) => setProfile({ ...profile, workOrderPrefix: e.target.value })} className={inputClass} />
            </Field>
            <div className="md:col-span-2 flex justify-end pt-2">
              <Button type="submit" variant="primary">
                <Save className="h-4 w-4" /> Save Settings
              </Button>
            </div>
          </form>
        </Card>
      )}

      {tab === 'branches' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card className="p-4 space-y-3">
            <h3 className="text-sm font-semibold text-graphite-900 dark:text-white flex items-center gap-2">
              <Building2 className="h-4 w-4 text-electric-600" /> Branches / Sites ({db.branches.length})
            </h3>
            <div className="space-y-2">
              {db.branches.map((b) => (
                <div key={b.id} className="flex items-center justify-between p-2.5 rounded-lg border border-graphite-200 dark:border-graphite-800 text-xs">
                  <div>
                    <div className="font-semibold text-graphite-900 dark:text-white">{b.code} — {b.name}</div>
                    <div className="text-graphite-500">{b.city}, {b.state}</div>
                  </div>
                  <StatusBadge status={b.active ? 'Active' : 'Archived'} />
                </div>
              ))}
            </div>
            <div className="pt-3 border-t border-graphite-200 dark:border-graphite-800 grid grid-cols-2 gap-2">
              <input placeholder="Code (e.g. MDU-03)" value={newBranch.code} onChange={(e) => setNewBranch({ ...newBranch, code: e.target.value })} className={`${inputClass} py-1.5 text-xs`} />
              <input placeholder="Branch Name" value={newBranch.name} onChange={(e) => setNewBranch({ ...newBranch, name: e.target.value })} className={`${inputClass} py-1.5 text-xs`} />
              <input placeholder="City" value={newBranch.city} onChange={(e) => setNewBranch({ ...newBranch, city: e.target.value })} className={`${inputClass} py-1.5 text-xs`} />
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  const res = upsertBranch({ ...newBranch, active: true });
                  if (res.ok) setNewBranch({ code: '', name: '', city: '', state: 'Tamil Nadu' });
                }}
              >
                <Plus className="h-3.5 w-3.5" /> Add Branch
              </Button>
            </div>
          </Card>

          <Card className="p-4 space-y-3">
            <h3 className="text-sm font-semibold text-graphite-900 dark:text-white">
              Machine Resources ({db.machines.length})
            </h3>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {db.machines.map((m) => (
                <div key={m.id} className="flex items-center justify-between p-2.5 rounded-lg border border-graphite-200 dark:border-graphite-800 text-xs">
                  <div>
                    <div className="font-mono font-bold text-graphite-900 dark:text-white">{m.code} <span className="font-sans font-normal text-graphite-500">— {m.tonnageLabel}</span></div>
                    <div className="text-graphite-500">{m.label} ({db.branches.find((b) => b.id === m.branchId)?.code})</div>
                  </div>
                  <StatusBadge status={m.status} />
                </div>
              ))}
            </div>
            <div className="pt-3 border-t border-graphite-200 dark:border-graphite-800 grid grid-cols-2 gap-2">
              <input placeholder="Code (e.g. IM-160G)" value={newMachine.code} onChange={(e) => setNewMachine({ ...newMachine, code: e.target.value })} className={`${inputClass} py-1.5 text-xs`} />
              <input placeholder="Display Label" value={newMachine.label} onChange={(e) => setNewMachine({ ...newMachine, label: e.target.value })} className={`${inputClass} py-1.5 text-xs`} />
              <select value={newMachine.branchId} onChange={(e) => setNewMachine({ ...newMachine, branchId: e.target.value })} className={`${inputClass} py-1.5 text-xs`}>
                {db.branches.map((b) => <option key={b.id} value={b.id}>{b.code}</option>)}
              </select>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  const res = upsertMachine(newMachine);
                  if (res.ok) setNewMachine({ ...newMachine, code: '', label: '' });
                }}
              >
                <Plus className="h-3.5 w-3.5" /> Add Machine
              </Button>
            </div>
          </Card>
        </div>
      )}

      {tab === 'roles' && (
        <Card className="p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg p-3">
            <Shield className="h-4 w-4 shrink-0" />
            <span><strong>Demo roles — not secure authentication.</strong> Switch roles anytime from the header dropdown to preview role-gated navigation and actions.</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse min-w-[780px]">
              <thead>
                <tr className="bg-graphite-50 dark:bg-graphite-950/70 border-b border-graphite-200 dark:border-graphite-800 text-[10px] uppercase text-graphite-500">
                  <th className="py-2 px-3">Role</th>
                  <th className="py-2 px-3">Default Demo User</th>
                  <th className="py-2 px-3">Description</th>
                  <th className="py-2 px-3">Accessible Modules</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-graphite-100 dark:divide-graphite-800">
                {ROLE_LIST.map((r) => (
                  <tr key={r.id} className={session.activeRole === r.id ? 'bg-electric-50/50 dark:bg-electric-950/20' : ''}>
                    <td className="py-2.5 px-3 font-semibold text-graphite-900 dark:text-white whitespace-nowrap">{r.label}</td>
                    <td className="py-2.5 px-3 whitespace-nowrap">{r.defaultUser}</td>
                    <td className="py-2.5 px-3 text-graphite-600 dark:text-graphite-300">{r.description}</td>
                    <td className="py-2.5 px-3 font-mono text-[10px] text-graphite-500">
                      {Object.keys(r.modules).join(', ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'audit' && (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse min-w-[740px]">
              <thead>
                <tr className="bg-graphite-50 dark:bg-graphite-950/70 border-b border-graphite-200 dark:border-graphite-800 text-[10px] uppercase text-graphite-500">
                  <th className="py-2 px-4">Timestamp</th>
                  <th className="py-2 px-3">Module</th>
                  <th className="py-2 px-3">Action</th>
                  <th className="py-2 px-3">Ref</th>
                  <th className="py-2 px-3">Actor</th>
                  <th className="py-2 px-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-graphite-100 dark:divide-graphite-800">
                {db.activities.slice(0, 60).map((a) => (
                  <tr key={a.id}>
                    <td className="py-2 px-4 whitespace-nowrap text-graphite-500">{formatDateTime(a.timestamp)}</td>
                    <td className="py-2 px-3 uppercase text-[10px] font-semibold text-graphite-500">{a.module}</td>
                    <td className="py-2 px-3 font-medium text-graphite-900 dark:text-white">{a.action}</td>
                    <td className="py-2 px-3 font-mono text-electric-600 dark:text-electric-400">{a.entityRef}</td>
                    <td className="py-2 px-3">{a.actor}</td>
                    <td className="py-2 px-4 text-graphite-600 dark:text-graphite-300">{a.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'data' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card className="p-5 space-y-3">
            <h3 className="text-sm font-semibold text-graphite-900 dark:text-white">JSON Backup & Restore</h3>
            <p className="text-xs text-graphite-500 dark:text-graphite-400">
              Export your complete local dataset or restore a previously saved JSON snapshot. Failed validation preserves existing records.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" size="sm" onClick={handleBackup}>
                <Download className="h-3.5 w-3.5" /> Download Backup
              </Button>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-graphite-300 dark:border-graphite-700 hover:bg-graphite-100 dark:hover:bg-graphite-800 cursor-pointer">
                <Upload className="h-3.5 w-3.5" /> Restore JSON
                <input type="file" accept=".json" onChange={handleRestoreFile} className="hidden" />
              </label>
            </div>
            <div className="text-[11px] text-graphite-400 pt-2 border-t border-graphite-100 dark:border-graphite-800">
              Schema v{db.schemaVersion} • Last saved: {formatDateTime(db.lastSavedAt)}
            </div>
          </Card>

          <Card className="p-5 space-y-3 border-rose-200 dark:border-rose-900/50">
            <h3 className="text-sm font-semibold text-rose-700 dark:text-rose-400 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4" /> Reset Demo Data
            </h3>
            <p className="text-xs text-graphite-500 dark:text-graphite-400">
              Replaces all local browser edits with the original interconnected LEO PlasticMold demo fixtures.
            </p>
            <Button variant="danger" size="sm" onClick={() => setResetConfirmOpen(true)}>
              <RotateCcw className="h-3.5 w-3.5" /> Reset Demo Data
            </Button>
          </Card>
        </div>
      )}

      <Modal
        open={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        title="Confirm Reset Demo Data"
        subtitle="This will clear all records you created or edited in localStorage."
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="outline" onClick={() => setResetConfirmOpen(false)}>Cancel</Button>
            <Button
              variant="danger"
              onClick={() => {
                resetDemoData();
                setResetConfirmOpen(false);
              }}
            >
              Yes, Reset Everything
            </Button>
          </>
        }
      >
        <p className="text-xs text-graphite-600 dark:text-graphite-300">
          Recommended: download a JSON backup first if you want to keep your current test records.
        </p>
      </Modal>
    </div>
  );
};
