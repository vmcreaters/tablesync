import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  UtensilsCrossed,
  LogOut,
  Menu,
  X,
  WifiOff,
  Building2,
  Users,
  ChefHat,
  LayoutDashboard,
  ShieldCheck,
  ConciergeBell,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';
import { ROLE_META } from '../lib/constants';
import NotificationBell from './NotificationBell';
import ToastStack from './ToastStack';
import ThemeSwitcher from './ThemeSwitcher';
import InstallAppButton from './InstallAppButton';

const ROLE_SWITCH_LINKS = [
  { role: 'waiter', path: '/waiter', label: 'Waiter', icon: ConciergeBell },
  { role: 'kitchen', path: '/kitchen', label: 'Kitchen', icon: ChefHat },
  { role: 'manager', path: '/manager', label: 'Manager', icon: LayoutDashboard },
  { role: 'admin', path: '/admin', label: 'Admin', icon: ShieldCheck },
];

export default function AppShell({
  title,
  subtitle,
  navItems = [],
  activeTab,
  onTabChange,
  dark = false,
  headerActions = null,
  children,
}) {
  const { user, branch, branches, switchBranch, logout, settings } = useAuth();
  const { connected, onlineCount } = useRealtime();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const roleInfo = ROLE_META[user?.role] || ROLE_META.waiter;
  const canSwitchDashboards = user?.role === 'admin' || user?.role === 'manager';

  const allowedSwitchLinks = ROLE_SWITCH_LINKS.filter((l) => {
    if (user?.role === 'admin') return true;
    if (user?.role === 'manager') return l.role !== 'admin';
    return false;
  });

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className={`min-h-screen flex ${dark ? 'bg-kitchen-bg text-slate-100' : 'bg-cream-100 text-ink-900'}`}>
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-64 shrink-0 flex flex-col border-r transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        } ${dark ? 'bg-kitchen-surface border-kitchen-border' : 'bg-white border-cream-200'}`}
      >
        {/* Brand */}
        <div className={`px-5 py-4 border-b flex items-center justify-between ${dark ? 'border-kitchen-border' : 'border-cream-200'}`}>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-brand-500 text-white flex items-center justify-center shadow-sm">
              <UtensilsCrossed className="w-5 h-5" />
            </div>
            <div className="leading-tight">
              <span className="font-display font-extrabold text-base tracking-tight">TableSync</span>
              <span className={`block text-[10px] font-semibold uppercase tracking-widest ${dark ? 'text-orange-400' : 'text-brand-600'}`}>
                {roleInfo.label}
              </span>
            </div>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1 rounded-lg opacity-70 hover:opacity-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation tabs */}
        <nav className="flex-1 overflow-y-auto scrollbar-thin p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  onTabChange?.(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                  active
                    ? dark
                      ? 'bg-brand-500 text-white shadow-sm'
                      : 'bg-ink-900 text-white shadow-sm'
                    : dark
                    ? 'text-slate-300 hover:bg-kitchen-elevated hover:text-white'
                    : 'text-ink-600 hover:bg-cream-100 hover:text-ink-900'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  {Icon && <Icon className="w-4 h-4 shrink-0" />}
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge > 0 && (
                  <span
                    key={item.badge}
                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold animate-badge-pop ${
                      item.badgeTone === 'danger'
                        ? 'bg-rose-500 text-white'
                        : item.badgeTone === 'orange'
                        ? 'bg-orange-500 text-white'
                        : active
                        ? 'bg-white/20 text-white'
                        : dark
                        ? 'bg-kitchen-elevated text-slate-200'
                        : 'bg-brand-100 text-brand-700'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}

          {canSwitchDashboards && (
            <div className={`pt-4 mt-4 border-t ${dark ? 'border-kitchen-border' : 'border-cream-200'}`}>
              <p className={`px-3.5 mb-1.5 text-[10px] font-bold uppercase tracking-widest ${dark ? 'text-slate-500' : 'text-ink-400'}`}>
                Switch View
              </p>
              <div className="space-y-1">
                {allowedSwitchLinks.map((lnk) => {
                  const Icon = lnk.icon;
                  const active = location.pathname.startsWith(lnk.path);
                  return (
                    <button
                      type="button"
                      key={lnk.path}
                      onClick={() => {
                        setSidebarOpen(false);
                        navigate(lnk.path);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors text-left ${
                        active
                          ? dark
                            ? 'bg-kitchen-elevated text-brand-400'
                            : 'bg-brand-50 text-brand-700'
                          : dark
                          ? 'text-slate-400 hover:bg-kitchen-elevated hover:text-slate-200'
                          : 'text-ink-500 hover:bg-cream-100 hover:text-ink-900'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      {lnk.label} Dashboard
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </nav>

        {/* Branch selector & User footer */}
        <div className={`p-3 border-t space-y-2.5 ${dark ? 'border-kitchen-border' : 'border-cream-200'}`}>
          {branches.length > 1 && canSwitchDashboards && (
            <div className="px-1">
              <label className={`flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider mb-1 ${dark ? 'text-slate-400' : 'text-ink-400'}`}>
                <Building2 className="w-3 h-3" /> Active Branch
              </label>
              <select
                value={branch?.id || ''}
                onChange={(e) => switchBranch(Number(e.target.value))}
                className={`w-full text-xs font-semibold rounded-lg px-2.5 py-1.5 border outline-none ${
                  dark
                    ? 'bg-kitchen-elevated border-kitchen-border text-slate-100'
                    : 'bg-cream-50 border-cream-200 text-ink-900'
                }`}
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div
            className={`flex items-center justify-between gap-2 p-2.5 rounded-xl ${
              dark ? 'bg-kitchen-elevated' : 'bg-cream-100'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-full bg-brand-500 text-white text-xs font-bold flex items-center justify-center shrink-0">
                {user?.avatar_initials || 'TS'}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold truncate">{user?.name}</p>
                <p className={`text-[10px] truncate ${dark ? 'text-slate-400' : 'text-ink-400'}`}>{branch?.name || settings?.restaurant_name}</p>
              </div>
            </div>
            <button
              onClick={handleLogout}
              title="Sign out"
              className={`p-1.5 rounded-lg transition-colors shrink-0 ${
                dark ? 'text-slate-400 hover:bg-slate-700 hover:text-rose-400' : 'text-ink-400 hover:bg-white hover:text-rose-600'
              }`}
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top bar */}
        <header
          className={`sticky top-0 z-30 h-16 px-4 sm:px-6 flex items-center justify-between gap-3 border-b backdrop-blur-md ${
            dark ? 'bg-kitchen-surface/90 border-kitchen-border' : 'bg-cream-50/90 border-cream-200'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className={`lg:hidden p-2 rounded-xl border ${
                dark ? 'border-kitchen-border bg-kitchen-elevated' : 'border-cream-200 bg-white'
              }`}
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-extrabold tracking-tight truncate">{title}</h1>
              {subtitle && (
                <p className={`text-[11px] truncate hidden sm:block ${dark ? 'text-slate-400' : 'text-ink-400'}`}>{subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {headerActions}
            <div
              className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold ${
                connected
                  ? dark
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : dark
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                  : 'bg-amber-50 border-amber-200 text-amber-700'
              }`}
            >
              {connected ? (
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                </span>
              ) : (
                <WifiOff className="w-3.5 h-3.5 animate-pulse" />
              )}
              <span>{connected ? 'Live' : 'Reconnecting'}</span>
            </div>
            <div
              className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold ${
                dark ? 'bg-kitchen-elevated border-kitchen-border text-slate-300' : 'bg-white border-cream-200 text-ink-600'
              }`}
              title="Staff connected right now"
            >
              <Users className="w-3.5 h-3.5" />
              <span>{onlineCount} online</span>
            </div>
            <InstallAppButton dark={dark} compact />
            <ThemeSwitcher dark={dark} />
            <NotificationBell dark={dark} />
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto">
          <div key={activeTab || location.pathname} className="animate-page-enter">
            {children}
          </div>
        </main>
      </div>

      <ToastStack dark={dark} />
    </div>
  );
}
