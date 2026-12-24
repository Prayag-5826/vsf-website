'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import {
  PhoneCall,
  Receipt,
  FolderOpen,
  FileCheck2,
  Settings,
  ExternalLink,
  Menu,
  X,
  LogOut,
  Files,
  LayoutDashboard,
  Calendar,
  Loader2,
  ShieldCheck,
  Smartphone,
  Search,
  Users,
  ChevronLeft,
  ChevronRight,
  WalletCards
} from 'lucide-react';
import { getSupabase } from '@/lib/supabaseBrowser';
import { reportClientError } from '@/lib/reportError';
import Notifications, { disableAlerts } from '@/components/Notifications';

interface NavItem {
  href: string;
  label: string;
  icon: React.ElementType;
  badge?: string;
  subLabel?: string;
}

interface NavSection {
  title: string;
  items: NavItem[];
}

const NAVIGATION_SECTIONS: NavSection[] = [
  {
    title: 'MAIN OPERATIONS',
    items: [
      { href: '/admin', label: 'Dashboard', icon: LayoutDashboard },
      { href: '/admin/telecaller', label: 'Telecaller Desk', icon: PhoneCall, badge: 'Live' },
      { href: '/admin/clients', label: 'Clients & Units', icon: FolderOpen },
      { href: '/admin/documents', label: 'Document Archive', icon: Files },
    ],
  },
  {
    title: 'STAFF & PAYROLL',
    items: [
      { href: '/admin/guards', label: 'Guard Roster', icon: Users, subLabel: 'Profiles & deployment' },
      { href: '/admin/attendance', label: 'Attendance Muster', icon: Calendar, subLabel: '1–31 Duty records' },
      { href: '/admin/guards/payroll', label: 'Salary & Payroll', icon: WalletCards, subLabel: 'Wages & NEFT payouts' },
    ],
  },
  {
    title: 'BILLING & FINANCE',
    items: [
      { href: '/admin/quotations', label: 'Quotations & Bids', icon: FileCheck2 },
      { href: '/admin/billing', label: 'Invoices & Billing', icon: Receipt },
    ],
  },
];

const PROD_DOMAIN = 'vidhyasecurityforce.in';

const withTimeout = <T,>(p: Promise<T>, ms = 4000) =>
  Promise.race([p, new Promise<undefined>((r) => setTimeout(() => r(undefined), ms))]);

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);

  const [mounted, setMounted] = useState(false);
  const [fieldPortalUrl, setFieldPortalUrl] = useState('#');
  const [hasDesktopApi, setHasDesktopApi] = useState(false);
  const [user, setUser] = useState({ name: 'Anil Dhariwal', role: 'Managing Director' });

  useEffect(() => {
    setMounted(true);
    setFieldPortalUrl(
      window.location.hostname.endsWith(PROD_DOMAIN)
        ? `https://field.${PROD_DOMAIN}`
        : 'http://localhost:3000/field/attendance'
    );
    setHasDesktopApi(Boolean((window as any).desktopAPI));

    (async () => {
      try {
        const { data } = await getSupabase().auth.getUser();
        const meta = data?.user?.user_metadata as Record<string, string> | undefined;
        const name = meta?.full_name || meta?.name;
        if (name) setUser({ name, role: meta?.role || 'Managing Director' });
      } catch {}
    })();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (!loggingOut) setConfirmOpen(false);
        setPaletteOpen(false);
        setMobileDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [loggingOut]);

  useEffect(() => {
    setMobileDrawerOpen(false);
  }, [pathname]);

  const openPalette = useCallback(() => {
    setQuery('');
    setActiveIdx(0);
    setPaletteOpen(true);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && !e.shiftKey && !e.altKey && key === 'k') {
        e.preventDefault();
        openPalette();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openPalette]);

  type PaletteEntry = { id: string; label: string; hint?: string; icon: React.ElementType; run: () => void };

  const paletteEntries: PaletteEntry[] = useMemo(() => [
    { id: 'dashboard', label: 'Operations Dashboard', icon: LayoutDashboard, run: () => router.push('/admin') },
    { id: 'guards', label: 'Guard Roster & Profiles', icon: Users, run: () => router.push('/admin/guards') },
    { id: 'attendance', label: 'Monthly Attendance Muster Roll', icon: Calendar, run: () => router.push('/admin/attendance') },
    { id: 'payroll', label: 'Salary & Wage Register', icon: WalletCards, run: () => router.push('/admin/guards/payroll') },
    { id: 'field', label: 'Mobile Field Attendance App', icon: Smartphone, run: () => router.push('/field/attendance') },
    { id: 'clients', label: 'Client Directory & Vault', icon: FolderOpen, run: () => router.push('/admin/clients') },
    { id: 'billing', label: 'Tax Invoices & Billing Desk', icon: Receipt, run: () => router.push('/admin/billing') },
    { id: 'quotations', label: 'Quotations & Rate Cards', icon: FileCheck2, run: () => router.push('/admin/quotations') },
    { id: 'documents', label: 'Document Archive', icon: Files, run: () => router.push('/admin/documents') },
    { id: 'settings', label: 'Company Settings & Seals', icon: Settings, run: () => router.push('/admin/settings') },
  ], [router]);

  const filteredEntries = paletteEntries.filter((e) =>
    e.label.toLowerCase().includes(query.trim().toLowerCase())
  );

  const isNavActive = (href: string) =>
    href === '/admin' ? pathname === '/admin' : pathname.startsWith(href);

  const initials = user.name
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const handleSignOut = useCallback(async () => {
    if (loggingOut) return;
    setLoggingOut(true);

    try {
      try {
        await withTimeout(getSupabase().auth.signOut({ scope: 'global' }));
      } catch {}

      try {
        await withTimeout(disableAlerts());
      } catch {}

      try {
        await withTimeout(
          fetch('/api/auth/logout', {
            method: 'POST',
            credentials: 'include',
            cache: 'no-store',
            headers: { 'Content-Type': 'application/json' },
          })
        );
      } catch {}

      try {
        await withTimeout((window as any).desktopAPI?.clearSession?.());
      } catch {}

      sessionStorage.clear();
    } finally {
      window.location.replace(`/admin/login?loggedout=${Date.now()}`);
    }
  }, [loggingOut]);

  const navContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200 text-slate-800 select-none">
      {/* Brand Header */}
      <div className={`flex h-16 shrink-0 items-center justify-between border-b border-slate-100 px-4 ${collapsed ? 'justify-center px-2' : ''}`}>
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-white border border-slate-200 shadow-xs p-1.5 flex items-center justify-center shrink-0">
            <Image
              src="/assets/img/logo/logo.png"
              alt="VSF Logo"
              width={32}
              height={32}
              className="h-7 w-7 object-contain"
              priority
            />
          </div>
          {!collapsed && (
            <div className="min-w-0 leading-tight">
              <span className="text-xs font-black uppercase tracking-tight text-slate-900 block truncate">
                Vidhya Security
              </span>
              <span className="text-[10px] font-mono font-bold text-red-700 uppercase tracking-widest block">
                Control Panel
              </span>
            </div>
          )}
        </div>

        {/* Desktop Collapse Button */}
        <button
          type="button"
          onClick={() => setCollapsed(!collapsed)}
          className="hidden lg:flex p-1.5 rounded-xl border border-slate-200 text-slate-400 hover:text-slate-800 hover:bg-slate-50 transition cursor-pointer"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
        </button>
      </div>

      {/* Navigation Sections */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {NAVIGATION_SECTIONS.map((section) => (
          <div key={section.title} className="space-y-1">
            {!collapsed && (
              <p className="px-3 text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400 mb-1">
                {section.title}
              </p>
            )}
            <ul className="space-y-1">
              {section.items.map((item) => {
                const active = isNavActive(item.href);
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      title={collapsed ? item.label : undefined}
                      className={`flex items-center justify-between rounded-xl px-3 py-2 text-xs font-bold transition ${
                        active
                          ? 'bg-red-50 text-red-800 border border-red-200 shadow-2xs font-black'
                          : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          size={17}
                          className={`shrink-0 ${active ? 'text-red-700' : 'text-slate-400'}`}
                        />
                        {!collapsed && (
                          <div className="min-w-0 text-left">
                            <span className="truncate block leading-tight">{item.label}</span>
                            {item.subLabel && (
                              <span className="text-[9.5px] font-normal text-slate-400 block">
                                {item.subLabel}
                              </span>
                            )}
                          </div>
                        )}
                      </span>
                      {!collapsed && item.badge && (
                        <span className="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[9px] font-mono font-bold uppercase">
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}

        {/* Field Operations & Settings */}
        <div className="space-y-1 pt-2 border-t border-slate-100">
          {!collapsed && (
            <p className="px-3 text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400 mb-1">
              FIELD PORTAL
            </p>
          )}
          <ul className="space-y-1">
            <li>
              <Link
                href="/field/attendance"
                target="_blank"
                title={collapsed ? 'Field Attendance App' : undefined}
                className="flex items-center justify-between rounded-xl px-3 py-2 text-xs font-bold text-slate-800 bg-amber-50 hover:bg-amber-100/70 border border-amber-200 transition"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Smartphone size={16} className="text-amber-700 shrink-0" />
                  {!collapsed && <span className="truncate font-black text-amber-950">Field Attendance App</span>}
                </span>
                {!collapsed && <ExternalLink size={12} className="text-amber-700/60" />}
              </Link>
            </li>
            <li>
              <Link
                href="/admin/settings"
                title={collapsed ? 'Settings & Seals' : undefined}
                className={`flex items-center justify-between rounded-xl px-3 py-2 text-xs font-bold transition ${
                  isNavActive('/admin/settings')
                    ? 'bg-red-50 text-red-800 border border-red-200'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Settings size={16} className="text-slate-400 shrink-0" />
                  {!collapsed && <span className="truncate">Settings &amp; Seals</span>}
                </span>
              </Link>
            </li>
          </ul>
        </div>
      </nav>

      {/* User Footer Profile */}
      <div className="shrink-0 border-t border-slate-100 p-3 bg-slate-50/70">
        <div className={`flex items-center gap-2.5 rounded-2xl p-2 bg-white border border-slate-200 shadow-2xs ${collapsed ? 'justify-center p-1.5' : ''}`}>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-900 font-mono text-xs font-black text-amber-300">
            {initials}
          </div>
          {!collapsed && (
            <div className="min-w-0 flex-1 leading-tight">
              <span className="truncate text-xs font-bold text-slate-900 block">{user.name}</span>
              <span className="truncate text-[9.5px] font-mono text-slate-400 block uppercase">{user.role}</span>
            </div>
          )}
          {!collapsed && (
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              disabled={loggingOut}
              aria-label="Sign out"
              title="Sign out of ERP"
              className="p-1.5 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-700 transition cursor-pointer"
            >
              <LogOut size={16} />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen overflow-hidden bg-[#FBFBF9] text-slate-900 font-sans antialiased">
      {/* Desktop Sidebar */}
      <aside className={`hidden lg:block shrink-0 transition-all duration-200 ease-in-out z-30 ${collapsed ? 'w-18' : 'w-64'}`}>
        {navContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <div
            className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <div className="absolute inset-y-0 left-0 w-72 max-w-[85vw] shadow-2xl animate-in slide-in-from-left duration-200">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(false)}
              className="absolute right-3 top-4 z-10 rounded-lg p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-100"
            >
              <X size={18} />
            </button>
            {navContent}
          </div>
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Header */}
        <header
          className={`flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200/90 bg-white px-5 sm:px-8 shadow-2xs ${
            hasDesktopApi ? 'vsf-titlebar-drag select-none' : ''
          }`}
        >
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className="vsf-titlebar-nodrag rounded-xl p-2 text-slate-600 hover:bg-slate-100 lg:hidden cursor-pointer"
            >
              <Menu size={20} />
            </button>
            <div className="flex items-center gap-2.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 ring-4 ring-emerald-100" />
              <span className="text-[11px] font-mono font-bold text-slate-400 uppercase tracking-widest hidden sm:inline">
                VSF &bull;
              </span>
              <h1 className="truncate text-sm sm:text-base font-black text-slate-900 uppercase tracking-tight">
                {pathname.includes('/payroll')
                  ? 'Monthly Payroll & NEFT Register'
                  : pathname.includes('/salary-slip')
                  ? 'Salary Slip & Media Audit'
                  : pathname.includes('/guards')
                  ? 'Guard Directory'
                  : pathname.includes('/attendance')
                  ? 'Duty Muster Roll'
                  : pathname.includes('/billing')
                  ? 'Invoices & Billing Desk'
                  : pathname.includes('/clients')
                  ? 'Client Directory'
                  : 'Operations Command'}
              </h1>
            </div>
          </div>

          <div className="vsf-titlebar-nodrag flex shrink-0 items-center gap-3">
            <button
              type="button"
              onClick={openPalette}
              className="hidden sm:flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition cursor-pointer"
            >
              <Search size={14} className="text-slate-400" />
              <span>Search command...</span>
              <kbd className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-mono font-bold text-slate-500 shadow-2xs">
                Ctrl K
              </kbd>
            </button>

            <div className="hidden xl:flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs font-mono font-bold text-slate-600">
              <ShieldCheck size={14} className="text-emerald-600" />
              <span>PSARA: PSA/L/74/MP/2023/FEB/3/425</span>
            </div>

            <Notifications />

            {/* Desktop Native Window Controls */}
            {mounted && hasDesktopApi && (
              <div className="flex items-center gap-1 border-l border-slate-200 pl-3">
                <button
                  type="button"
                  onClick={() => (window as any).desktopAPI?.minimize?.()}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                  title="Minimize"
                >
                  &minus;
                </button>
                <button
                  type="button"
                  onClick={() => (window as any).desktopAPI?.maximize?.()}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-xs text-slate-600 hover:bg-slate-100 cursor-pointer"
                  title="Maximize"
                >
                  &#9633;
                </button>
                <button
                  type="button"
                  onClick={() => (window as any).desktopAPI?.close?.()}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-xs text-slate-600 hover:bg-red-600 hover:text-white cursor-pointer"
                  title="Close to tray"
                >
                  &#x2715;
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Main Content View */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">{children}</main>
      </div>

      {/* Command Palette Modal (Ctrl + K) */}
      {paletteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[12vh]"
          role="dialog"
          aria-modal="true"
        >
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs" onClick={() => setPaletteOpen(false)} />
          <div className="relative w-full max-w-lg overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl animate-in zoom-in-95 duration-150">
            <div className="flex items-center gap-3 border-b border-slate-200 px-4">
              <Search size={16} className="shrink-0 text-slate-400" />
              <input
                autoFocus
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIdx(0);
                }}
                placeholder="Type command or jump to page (e.g., guards, salary, muster)..."
                className="h-12 w-full bg-transparent text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
              <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-mono text-slate-500">
                Esc
              </kbd>
            </div>
            <ul className="max-h-80 overflow-y-auto p-2">
              {filteredEntries.map((entry, i) => {
                const Icon = entry.icon;
                return (
                  <li key={entry.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setPaletteOpen(false);
                        entry.run();
                      }}
                      className={`flex w-full items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 text-left text-xs font-semibold cursor-pointer transition ${
                        i === activeIdx ? 'bg-red-50 text-red-800' : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon size={16} className={i === activeIdx ? 'text-red-700' : 'text-slate-400'} />
                        <span className="truncate">{entry.label}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}

      {/* Sign Out Confirmation Modal */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="alertdialog">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs" onClick={() => !loggingOut && setConfirmOpen(false)} />
          <div className="relative w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl space-y-4">
            <div>
              <h2 className="text-base font-black uppercase text-slate-900">Sign out of VSF ERP?</h2>
              <p className="mt-1 text-xs text-slate-500">
                Your active session on this workstation will be closed.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                disabled={loggingOut}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                disabled={loggingOut}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-bold uppercase tracking-wider shadow-md shadow-red-700/20 cursor-pointer disabled:opacity-50"
              >
                {loggingOut && <Loader2 size={13} className="animate-spin text-amber-300" />}
                <span>{loggingOut ? 'Signing out...' : 'Sign Out'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
