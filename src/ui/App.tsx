import { useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  Building2,
  FileText,
  LayoutDashboard,
  ListChecks,
  Radar,
  ScrollText,
  Server,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import { AdhicsPanel } from './AdhicsPanel';
import { AssetDetailPanel } from './AssetDetailPanel';
import { DashboardPanel } from './DashboardPanel';
import { FindingsPanel } from './FindingsPanel';
import { FirstLoginSetup } from './FirstLoginSetup';
import { LoginView } from './LoginView';
import { ReportPanel } from './ReportPanel';
import { ScanningPanel } from './ScanningPanel';
import { ScriptsPanel } from './ScriptsPanel';
import { SettingsPanel } from './SettingsPanel';
import { UserMenu } from './UserMenu';
import { CompanyLogo } from './CompanyLogo';
import { InventoryPanel } from './inventory/InventoryPanel';
import { BranchesPanel } from './setup/BranchesPanel';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { refreshBranding, refreshSession, sessionStore } from './store/app-store';
import { useStore } from './store/create-store';

type NavId =
  | 'branches'
  | 'scanning'
  | 'assets'
  | 'dashboard'
  | 'findings'
  | 'adhics'
  | 'scripts'
  | 'report'
  | 'settings';

type NavItem = { id: NavId; label: string; icon: LucideIcon; preview?: boolean };

const NAV_GROUPS: Array<{ title: string; items: NavItem[] }> = [
  { title: 'Setup', items: [{ id: 'branches', label: 'Branches & Locations', icon: Building2 }] },
  {
    title: 'Discover',
    items: [
      { id: 'scanning', label: 'Scanning', icon: Radar },
      { id: 'assets', label: 'Inventory', icon: Server },
    ],
  },
  {
    title: 'Compliance',
    items: [
      { id: 'adhics', label: 'ADHICS', icon: ShieldCheck },
      { id: 'scripts', label: 'Scripts', icon: ScrollText },
      { id: 'findings', label: 'Findings', icon: ListChecks },
      { id: 'report', label: 'Report', icon: FileText },
    ],
  },
  {
    title: 'Overview',
    items: [{ id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, preview: true }],
  },
  { title: 'Admin', items: [{ id: 'settings', label: 'Settings', icon: Settings }] },
];

const onSessionChange = () => void refreshSession();
const onCompanyChange = () => void refreshBranding();

export function App() {
  const ready = useStore(sessionStore, (state) => state.ready);
  const session = useStore(sessionStore, (state) => state.session);
  const branding = useStore(sessionStore, (state) => state.branding);
  const [view, setView] = useState<NavId>('scanning');
  const [assetDetailId, setAssetDetailId] = useState<number | null>(null);
  const [scriptControlId, setScriptControlId] = useState<string | null>(null);

  if (!ready) {
    return (
      <div className="min-h-screen bg-health-canvas p-8">
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }
  if (!session) {
    return <LoginView branding={branding} onLoggedIn={onSessionChange} />;
  }
  if (session.setupRequired) {
    return <FirstLoginSetup session={session} branding={branding} onDone={onSessionChange} />;
  }

  // Switching views is immediate: data lives in stores, so panels need no loading delay.
  const go = (next: NavId) => {
    setAssetDetailId(null);
    if (next !== 'scripts') {
      setScriptControlId(null);
    }
    setView(next);
  };
  const openScripts = (controlId: string) => {
    setScriptControlId(controlId);
    setAssetDetailId(null);
    setView('scripts');
  };

  const content =
    assetDetailId !== null ? (
      <AssetDetailPanel assetId={assetDetailId} onBack={() => setAssetDetailId(null)} onOpenScripts={openScripts} />
    ) : view === 'branches' ? (
      <BranchesPanel session={session} />
    ) : view === 'scanning' ? (
      <ScanningPanel />
    ) : view === 'assets' ? (
      <InventoryPanel session={session} />
    ) : view === 'dashboard' ? (
      <DashboardPanel onOpenAsset={setAssetDetailId} onOpenFindings={() => go('findings')} />
    ) : view === 'findings' ? (
      <FindingsPanel onOpenAsset={setAssetDetailId} />
    ) : view === 'adhics' ? (
      <AdhicsPanel session={session} onOpenScripts={openScripts} />
    ) : view === 'scripts' ? (
      <ScriptsPanel focusControlCode={scriptControlId} />
    ) : view === 'report' ? (
      <ReportPanel />
    ) : (
      <SettingsPanel session={session} onSessionRefresh={onSessionChange} onCompanyChange={onCompanyChange} />
    );

  return (
    <div className="flex h-screen bg-health-canvas text-health-text">
      <aside className="flex w-60 shrink-0 flex-col border-r border-health-border bg-health-surface">
        <div className="flex items-center gap-3 border-b border-health-border px-4 py-4">
          <CompanyLogo
            src={branding.logoDataUrl}
            className="h-10 w-10 rounded-md border border-health-border bg-health-canvas object-contain p-1"
          />
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-health-accent">NetXScan</p>
            <p className="truncate text-sm font-semibold">{branding.name.trim() || 'Network assets'}</p>
          </div>
        </div>
        <nav className="flex-1 space-y-4 overflow-y-auto px-2 py-4">
          {NAV_GROUPS.map((group) => (
            <div key={group.title}>
              <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-health-subtle">
                {group.title}
              </p>
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = view === item.id && assetDetailId === null;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => go(item.id)}
                    className={cn('app-nav-btn flex w-full items-center gap-2 text-left', active && 'app-nav-btn-active')}
                    aria-current={active ? 'page' : undefined}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="flex-1 truncate">{item.label}</span>
                    {item.preview ? (
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">Preview</span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="border-t border-health-border p-3">
          <UserMenu session={session} onLoggedOut={onSessionChange} onSessionRefresh={onSessionChange} />
        </div>
      </aside>
      <main className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[1400px] px-6 py-6">{content}</div>
      </main>
    </div>
  );
}
