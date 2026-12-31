import React, { useMemo, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Box,
  CalendarClock,
  Layers,
  Activity,
  ShieldCheck,
  Truck,
  BarChart3,
  MessageSquareText,
  Sparkles,
  Settings,
  Search,
  Bell,
  Sun,
  Moon,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
  Building2,
  UserCircle2,
  AlertTriangle,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { can, ROLE_LIST, ROLES } from '../../lib/permissions';
import type { ModuleKey, RoleId } from '../../types/domain';
import { BrandLogo } from '../ui/BrandLogo';
import { getMaintenanceFlag, getLotStockKg } from '../../lib/calculations';
import { GlobalSearchModal } from './GlobalSearchModal';
import { Toasts } from '../ui/Toasts';

interface NavItem {
  key: ModuleKey;
  label: string;
  to: string;
  icon: React.FC<{ className?: string }>;
  group: 'Operations' | 'Intelligence' | 'System';
}

const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', to: '/', icon: LayoutDashboard, group: 'Operations' },
  { key: 'moulds', label: 'Mould Registry', to: '/moulds', icon: Box, group: 'Operations' },
  { key: 'orders', label: 'Orders & Schedule', to: '/orders', icon: CalendarClock, group: 'Operations' },
  { key: 'materials', label: 'Polymer Inventory', to: '/materials', icon: Layers, group: 'Operations' },
  { key: 'production', label: 'Shift Production', to: '/production', icon: Activity, group: 'Operations' },
  { key: 'inspection', label: 'Inspection & Release', to: '/inspection', icon: ShieldCheck, group: 'Operations' },
  { key: 'dispatch', label: 'Dispatch & Costing', to: '/dispatch', icon: Truck, group: 'Operations' },
  { key: 'reports', label: 'Report Centre', to: '/reports', icon: BarChart3, group: 'Intelligence' },
  { key: 'communications', label: 'Comms Demo', to: '/communications', icon: MessageSquareText, group: 'Intelligence' },
  { key: 'assistant', label: 'Local Assistant', to: '/assistant', icon: Sparkles, group: 'Intelligence' },
  { key: 'settings', label: 'Settings', to: '/settings', icon: Settings, group: 'System' },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const db = useAppStore((s) => s.db);
  const session = useAppStore((s) => s.session);
  const switchRole = useAppStore((s) => s.switchRole);
  const switchBranch = useAppStore((s) => s.switchBranch);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  const setGlobalSearchOpen = useAppStore((s) => s.setGlobalSearchOpen);
  const location = useLocation();
  const navigate = useNavigate();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const collapsed = db.settings.sidebarCollapsed;
  const activeRoleDef = ROLES[session.activeRole];

  const allowedNav = useMemo(
    () => NAV_ITEMS.filter((item) => can(session.activeRole, item.key, 'view')),
    [session.activeRole]
  );

  // Derived real local alerts
  const alerts = useMemo(() => {
    const list: { id: string; title: string; detail: string; to: string; level: 'high' | 'warn' }[] = [];
    for (const m of db.moulds) {
      if (m.archived) continue;
      if (session.activeBranchId !== 'ALL' && m.branchId !== session.activeBranchId) continue;
      const flag = getMaintenanceFlag(m.maintenanceDate);
      if (flag === 'overdue' || m.status === 'Maintenance Hold') {
        list.push({
          id: `m-${m.id}`,
          title: `Mould hold / overdue: ${m.mouldId}`,
          detail: `${m.productName} • due ${m.maintenanceDate}`,
          to: `/moulds?focus=${m.id}`,
          level: 'high',
        });
      }
    }
    for (const l of db.materialLots) {
      if (l.archived) continue;
      if (session.activeBranchId !== 'ALL' && l.branchId !== session.activeBranchId) continue;
      const stock = getLotStockKg(l);
      if (l.status === 'Quarantined') {
        list.push({
          id: `q-${l.id}`,
          title: `Lot quarantined: ${l.batchNo}`,
          detail: `${l.gradeLabel} (${stock} kg)`,
          to: `/materials?focus=${l.id}`,
          level: 'high',
        });
      } else if (stock < db.settings.lowStockThresholdKg) {
        list.push({
          id: `ls-${l.id}`,
          title: `Low stock: ${l.batchNo}`,
          detail: `${stock} kg remaining (< ${db.settings.lowStockThresholdKg} kg)`,
          to: `/materials?focus=${l.id}`,
          level: 'warn',
        });
      }
    }
    for (const i of db.inspections) {
      if (i.archived) continue;
      if (session.activeBranchId !== 'ALL' && i.branchId !== session.activeBranchId) continue;
      if (i.releaseStatus === 'Pending Review' || i.releaseStatus === 'Hold') {
        list.push({
          id: `i-${i.id}`,
          title: `QC ${i.releaseStatus}: ${i.batchRef}`,
          detail: `${i.workOrderRef} • ${i.inspectedQty.toLocaleString('en-IN')} pcs`,
          to: `/inspection?focus=${i.id}`,
          level: i.releaseStatus === 'Hold' ? 'high' : 'warn',
        });
      }
    }
    return list;
  }, [db, session.activeBranchId]);

  const currentNav = NAV_ITEMS.find((n) => (n.to === '/' ? location.pathname === '/' : location.pathname.startsWith(n.to)));

  const renderSidebarContent = (isMobile = false) => {
    const groups: NavItem['group'][] = ['Operations', 'Intelligence', 'System'];
    const isCompact = !isMobile && collapsed;

    return (
      <div className="flex flex-col h-full bg-graphite-900 text-graphite-200 border-r border-graphite-800">
        <div className={`h-14 px-3.5 flex items-center justify-between border-b border-graphite-800 shrink-0`}>
          <BrandLogo compact={isCompact} />
          {isMobile && (
            <button
              onClick={() => setMobileOpen(false)}
              className="p-1.5 rounded-lg text-graphite-400 hover:text-white hover:bg-graphite-800"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
          {groups.map((group) => {
            const items = allowedNav.filter((i) => i.group === group);
            if (!items.length) return null;
            return (
              <div key={group}>
                {!isCompact && (
                  <div className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-widest text-graphite-500">
                    {group}
                  </div>
                )}
                <div className="space-y-0.5">
                  {items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <NavLink
                        key={item.key}
                        to={item.to}
                        end={item.to === '/'}
                        onClick={() => isMobile && setMobileOpen(false)}
                        title={isCompact ? item.label : undefined}
                        className={({ isActive }) =>
                          `flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium transition-colors ${
                            isActive
                              ? 'bg-electric-600 text-white shadow-sm'
                              : 'text-graphite-300 hover:bg-graphite-800 hover:text-white'
                          } ${isCompact ? 'justify-center' : ''}`
                        }
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        {!isCompact && <span className="truncate">{item.label}</span>}
                      </NavLink>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="p-3 border-t border-graphite-800 shrink-0 space-y-2">
          {!isCompact && (
            <div className="px-2.5 py-2 rounded-lg bg-graphite-800/70 border border-graphite-700/60">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-limeaccent-400">
                Local Demo Mode
              </div>
              <div className="text-[11px] text-graphite-400 mt-0.5 leading-snug">
                Browser persistence only. Powered by Legendary One.
              </div>
            </div>
          )}
          {!isMobile && (
            <button
              onClick={toggleSidebar}
              className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs text-graphite-400 hover:text-white hover:bg-graphite-800 transition-colors"
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? <ChevronRight className="h-4 w-4" /> : <><ChevronLeft className="h-4 w-4" /> Collapse</>}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen flex bg-graphite-50 dark:bg-graphite-950">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block sticky top-0 h-screen shrink-0 transition-all duration-200 no-print ${
          collapsed ? 'w-[68px]' : 'w-60'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex bg-graphite-950/60 no-print" onClick={() => setMobileOpen(false)}>
          <div className="w-64 h-full" onClick={(e) => e.stopPropagation()}>
            {renderSidebarContent(true)}
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-30 h-14 bg-white/95 dark:bg-graphite-900/95 backdrop-blur border-b border-graphite-200 dark:border-graphite-800 px-3 sm:px-5 flex items-center justify-between gap-2 no-print">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-1 rounded-lg text-graphite-600 dark:text-graphite-300 hover:bg-graphite-100 dark:hover:bg-graphite-800"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden sm:flex items-center gap-1.5 text-xs text-graphite-500 dark:text-graphite-400 truncate">
              <span className="font-semibold text-graphite-800 dark:text-graphite-200">LEO PlasticMold</span>
              <span>/</span>
              <span className="text-electric-600 dark:text-electric-400 font-medium truncate">
                {currentNav?.label || 'Workspace'}
              </span>
            </div>
            <button
              onClick={() => setGlobalSearchOpen(true)}
              className="flex items-center gap-2 ml-1 px-2.5 py-1.5 rounded-lg bg-graphite-100 dark:bg-graphite-800 hover:bg-graphite-200/80 dark:hover:bg-graphite-700 text-xs text-graphite-500 dark:text-graphite-400 transition-colors"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Search records…</span>
              <kbd className="hidden md:inline text-[10px] px-1.5 py-0.5 rounded bg-white dark:bg-graphite-900 border border-graphite-200 dark:border-graphite-700 font-mono">
                ⌘K
              </kbd>
            </button>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Branch Switcher */}
            <div className="hidden sm:flex items-center gap-1.5 px-2 py-1 rounded-lg bg-graphite-100 dark:bg-graphite-800 border border-graphite-200 dark:border-graphite-700">
              <Building2 className="h-3.5 w-3.5 text-graphite-500 shrink-0" />
              <select
                value={session.activeBranchId}
                onChange={(e) => switchBranch(e.target.value)}
                aria-label="Select branch site"
                className="bg-transparent text-xs font-medium text-graphite-800 dark:text-graphite-100 outline-none cursor-pointer"
              >
                <option value="ALL">All Branches</option>
                {db.branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {b.city}
                  </option>
                ))}
              </select>
            </div>

            {/* Role Switcher */}
            <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-graphite-100 dark:bg-graphite-800 border border-graphite-200 dark:border-graphite-700">
              <UserCircle2 className="h-3.5 w-3.5 text-electric-600 dark:text-electric-400 shrink-0" />
              <select
                value={session.activeRole}
                onChange={(e) => switchRole(e.target.value as RoleId)}
                aria-label="Switch demo role"
                title="Demo roles — not secure authentication"
                className="bg-transparent text-xs font-medium text-graphite-800 dark:text-graphite-100 outline-none cursor-pointer max-w-[110px] sm:max-w-none"
              >
                {ROLE_LIST.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Alerts Bell */}
            <div className="relative">
              <button
                onClick={() => setNotifOpen((v) => !v)}
                className="relative p-2 rounded-lg text-graphite-600 dark:text-graphite-300 hover:bg-graphite-100 dark:hover:bg-graphite-800"
                aria-label="Operational alerts"
              >
                <Bell className="h-4 w-4" />
                {alerts.length > 0 && (
                  <span className="absolute top-1 right-1 h-4 min-w-[16px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {alerts.length > 9 ? '9+' : alerts.length}
                  </span>
                )}
              </button>
              {notifOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setNotifOpen(false)} />
                  <div className="absolute right-0 mt-2 w-80 bg-white dark:bg-graphite-900 border border-graphite-200 dark:border-graphite-700 rounded-xl shadow-xl z-50 overflow-hidden">
                    <div className="px-3.5 py-2.5 border-b border-graphite-200 dark:border-graphite-800 flex items-center justify-between">
                      <span className="text-xs font-semibold text-graphite-900 dark:text-white">
                        Local Alerts ({alerts.length})
                      </span>
                      <span className="text-[10px] text-graphite-400">From stored data</span>
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-graphite-100 dark:divide-graphite-800">
                      {alerts.length === 0 ? (
                        <div className="p-6 text-center text-xs text-graphite-500">All clear — no active alerts.</div>
                      ) : (
                        alerts.map((a) => (
                          <button
                            key={a.id}
                            onClick={() => {
                              navigate(a.to);
                              setNotifOpen(false);
                            }}
                            className="w-full flex items-start gap-2.5 px-3.5 py-2.5 text-left hover:bg-graphite-50 dark:hover:bg-graphite-800/70"
                          >
                            <AlertTriangle
                              className={`h-4 w-4 mt-0.5 shrink-0 ${a.level === 'high' ? 'text-rose-500' : 'text-amber-500'}`}
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-graphite-900 dark:text-white truncate">{a.title}</div>
                              <div className="text-[11px] text-graphite-500 dark:text-graphite-400 truncate">{a.detail}</div>
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Theme Toggle */}
            <button
              onClick={toggleTheme}
              className="p-2 rounded-lg text-graphite-600 dark:text-graphite-300 hover:bg-graphite-100 dark:hover:bg-graphite-800"
              aria-label="Toggle light/dark theme"
            >
              {db.settings.theme === 'dark' ? <Sun className="h-4 w-4 text-limeaccent-400" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* Subtle Demo Role Strip */}
        <div className="bg-graphite-100/80 dark:bg-graphite-900/60 border-b border-graphite-200 dark:border-graphite-800/80 px-3 sm:px-5 py-1 flex items-center justify-between text-[11px] text-graphite-500 dark:text-graphite-400 no-print">
          <div className="truncate">
            Active session: <strong className="text-graphite-800 dark:text-graphite-200">{session.activeUserName}</strong>{' '}
            <span className="hidden sm:inline">({activeRoleDef.label} • Demo roles — not secure authentication)</span>
          </div>
          <div className="hidden md:flex items-center gap-2 shrink-0">
            <span>{db.settings.workingHoursLabel}</span>
            <span className="text-graphite-300 dark:text-graphite-700">|</span>
            <a
              href="https://www.legendaryone.in"
              target="_blank"
              rel="noreferrer"
              className="text-electric-600 dark:text-electric-400 hover:underline font-medium"
            >
              Powered by Legendary One
            </a>
          </div>
        </div>

        {/* Page Body */}
        <main className="flex-1 p-3 sm:p-5 lg:p-6 max-w-[1600px] w-full mx-auto">{children}</main>

        {/* Footer */}
        <footer className="px-5 py-3 border-t border-graphite-200 dark:border-graphite-800 text-[11px] text-graphite-500 dark:text-graphite-400 flex flex-col sm:flex-row items-center justify-between gap-2 no-print">
          <div>
            <strong>LEO PlasticMold</strong> • Synthetic commercial demo dataset stored locally in browser storage. No external backend or process control.
          </div>
          <div>
            Where Innovation Meets Excellence •{' '}
            <a
              href="https://www.legendaryone.in"
              target="_blank"
              rel="noreferrer"
              className="text-electric-600 dark:text-electric-400 hover:underline"
            >
              legendaryone.in
            </a>
          </div>
        </footer>
      </div>

      <GlobalSearchModal />
      <Toasts />
    </div>
  );
};
