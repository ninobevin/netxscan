import { useEffect, useRef, useState } from 'react';
import type { PublicSession } from '../shared/auth-types';
import { AdhicsPanel } from './AdhicsPanel';
import { AssessmentsPanel } from './AssessmentsPanel';
import { AssetDetailPanel } from './AssetDetailPanel';
import { AssetManagerPanel } from './AssetManagerPanel';
import { DashboardPanel } from './DashboardPanel';
import { FindingsPanel } from './FindingsPanel';
import { FirstLoginSetup } from './FirstLoginSetup';
import { LoginView } from './LoginView';
import { ReportPanel } from './ReportPanel';
import { ScanningPanel } from './ScanningPanel';
import { TaskBar } from './tasks/TaskBar';
import { useRunningTask } from './tasks/use-running-task';
import { useScan } from './tasks/use-scan';
import { useIdleSignOut } from './use-idle-sign-out';
import { ChecksPanel } from './checks/ChecksPanel';
import { SettingsPanel } from './SettingsPanel';
import { UserMenu } from './UserMenu';
import { CompanyLogo } from './CompanyLogo';
import { Skeleton } from '@/components/ui/skeleton';
import type { CompanyBranding } from '../shared/company-types';

type NavId =
  | 'scanning'
  | 'assets'
  | 'dashboard'
  | 'assessments'
  | 'findings'
  | 'adhics'
  | 'scripts'
  | 'report'
  | 'settings';

type AppView = NavId | 'assetDetail';

const MENU_LOAD_MS = 280;

const NAV: Array<{ id: NavId; label: string }> = [
  { id: 'scanning', label: 'Scanning' },
  { id: 'assets', label: 'Inventory' },
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'assessments', label: 'Assessments' },
  { id: 'findings', label: 'Findings' },
  { id: 'adhics', label: 'ADHICS' },
  { id: 'scripts', label: 'Checks' },
  { id: 'report', label: 'Report' },
  { id: 'settings', label: 'Settings' },
];

export function App() {
  const [session, setSession] = useState<PublicSession | null>(null);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<AppView>('scanning');
  const [activeNav, setActiveNav] = useState<NavId>('scanning');
  const [menuLoading, setMenuLoading] = useState(false);
  const [assetId, setAssetId] = useState<number | null>(null);
  const [detailOrigin, setDetailOrigin] = useState<NavId>('dashboard');
  const [scriptControlId, setScriptControlId] = useState<string | null>(null);
  const [branding, setBranding] = useState<CompanyBranding>({ name: '', logoDataUrl: null });
  const task = useRunningTask();
  const scan = useScan();
  const loadTimer = useRef<number | null>(null);

  const refreshBranding = async () => {
    const result = await window.netxscan.getCompanyBranding();
    if (result.ok) {
      setBranding(result.branding);
    }
  };

  const refreshSession = async () => {
    const next = await window.netxscan.getSession();
    setSession(next);
    setReady(true);
    await refreshBranding();
  };

  useEffect(() => {
    void refreshSession();
    const timer = window.setInterval(() => {
      void (async () => {
        const next = await window.netxscan.getSession();
        setSession(next);
        setReady(true);
      })();
    }, 10000);
    return () => {
      window.clearInterval(timer);
      if (loadTimer.current !== null) {
        window.clearTimeout(loadTimer.current);
      }
    };
  }, []);

  const onSignedOut = () => {
    scan.clear();
    void refreshSession();
  };

  // A running task keeps the user signed in, because signing out would cancel it.
  useIdleSignOut(session !== null && task === null, onSignedOut);

  const go = (next: AppView, nav: NavId) => {
    if (menuLoading) {
      return;
    }
    if (next === view && next !== 'assetDetail' && next !== 'scripts') {
      return;
    }
    setActiveNav(nav);
    if (next === view) {
      return;
    }
    setMenuLoading(true);
    loadTimer.current = window.setTimeout(() => {
      setView(next);
      setMenuLoading(false);
      loadTimer.current = null;
    }, MENU_LOAD_MS);
  };

  const changeNav = (next: NavId) => {
    if (next !== 'scripts') {
      setScriptControlId(null);
    }
    go(next, next);
  };

  const openAsset = (id: number, origin: NavId) => {
    setAssetId(id);
    setDetailOrigin(origin);
    go('assetDetail', origin);
  };

  const openScripts = (controlId: string) => {
    setScriptControlId(controlId);
    go('scripts', 'scripts');
  };

  if (!ready) {
    return (
      <div className="min-h-screen bg-health-canvas p-8">
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (!session) {
    return (
      <LoginView
        branding={branding}
        onLoggedIn={() => {
          void refreshSession();
        }}
      />
    );
  }

  if (session.setupRequired) {
    return (
      <FirstLoginSetup
        session={session}
        branding={branding}
        onDone={() => {
          void refreshSession();
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-health-canvas text-health-text">
      <header className="border-b border-health-border bg-health-surface">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-8 py-5">
          <div className="flex items-center gap-3">
            <CompanyLogo
              src={branding.logoDataUrl}
              className="h-12 w-12 rounded-md border border-health-border bg-health-canvas object-contain p-1"
            />
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-health-accent">
                NetXScan
              </p>
              <h1 className="mt-1 text-2xl font-semibold">
                {branding.name.trim() || 'Network assets'}
              </h1>
            </div>
          </div>
          <UserMenu
            session={session}
            onLoggedOut={onSignedOut}
            onSessionRefresh={() => {
              void refreshSession();
            }}
          />
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-8 py-8">
        <nav className="mb-6 flex flex-wrap gap-1 rounded-xl border border-health-border bg-health-surface p-1">
          {NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={menuLoading}
              className={
                activeNav === item.id
                  ? 'app-nav-btn app-nav-btn-active'
                  : 'app-nav-btn'
              }
              onClick={() => changeNav(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>
        {task ? <TaskBar task={task} /> : null}
        {menuLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
        ) : view === 'scanning' ? (
          <ScanningPanel
            isAdmin={session.role === 'administrator'}
            scan={scan}
            task={task}
            onOpenAsset={(id) => openAsset(id, 'scanning')}
          />
        ) : view === 'assets' ? (
          <AssetManagerPanel
            session={session}
            task={task}
            onOpenAsset={(id) => openAsset(id, 'assets')}
          />
        ) : view === 'dashboard' ? (
          <DashboardPanel
            onOpenAsset={(id) => openAsset(id, 'dashboard')}
            onOpenFindings={() => changeNav('findings')}
          />
        ) : view === 'assetDetail' && assetId !== null ? (
          <AssetDetailPanel
            assetId={assetId}
            isAdmin={session.role === 'administrator'}
            onBack={() => changeNav(detailOrigin)}
            onOpenScripts={openScripts}
          />
        ) : view === 'assessments' ? (
          <AssessmentsPanel session={session} task={task} />
        ) : view === 'findings' ? (
          <FindingsPanel session={session} onOpenAsset={(id) => openAsset(id, 'findings')} />
        ) : view === 'adhics' ? (
          <AdhicsPanel
            session={session}
            onOpenScripts={openScripts}
          />
        ) : view === 'scripts' ? (
          <ChecksPanel session={session} focusControlCode={scriptControlId} />
        ) : view === 'report' ? (
          <ReportPanel />
        ) : view === 'settings' ? (
          <SettingsPanel
            session={session}
            onSessionRefresh={() => {
              void refreshSession();
            }}
            onCompanyChange={() => {
              void refreshBranding();
            }}
          />
        ) : (
          <DashboardPanel
            onOpenAsset={(id) => openAsset(id, 'dashboard')}
            onOpenFindings={() => changeNav('findings')}
          />
        )}
      </div>
    </div>
  );
}
