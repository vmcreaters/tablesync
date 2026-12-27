import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  UtensilsCrossed,
  ShieldCheck,
  ChefHat,
  ConciergeBell,
  LayoutDashboard,
  ArrowRight,
  Radio,
  Clock,
  Layers,
  Eye,
  EyeOff,
  Lock,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { ROLE_META } from '../lib/constants';
import ThemeSwitcher from '../components/ThemeSwitcher';
import InstallAppButton from '../components/InstallAppButton';

// Staff-only login cards (Admin is intentionally excluded — owner accesses via private /owner-login)
const ROLE_CARDS = [
  { role: 'waiter', label: 'Waiter', email: 'waiter@tablesync.local', icon: ConciergeBell, color: 'text-emerald-600 bg-emerald-50 border-emerald-200' },
  { role: 'kitchen', label: 'Kitchen Chef', email: 'kitchen@tablesync.local', icon: ChefHat, color: 'text-orange-600 bg-orange-50 border-orange-200' },
  { role: 'manager', label: 'Manager', email: 'manager@tablesync.local', icon: LayoutDashboard, color: 'text-blue-600 bg-blue-50 border-blue-200' },
];

export default function LoginPage() {
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const [selectedRole, setSelectedRole] = useState('waiter');
  const [email, setEmail] = useState('waiter@tablesync.local');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [heroOk, setHeroOk] = useState(true);

  useEffect(() => {
    if (user) {
      navigate(ROLE_META[user.role]?.home || '/waiter', { replace: true });
    }
  }, [user, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const loggedIn = await login(email, password, selectedRole || undefined, { blockAdmin: true });
      navigate(ROLE_META[loggedIn.role]?.home || '/waiter', { replace: true });
    } catch (err) {
      setError(err.message || 'Sign in failed');
    } finally {
      setSubmitting(false);
    }
  };

  const selectStation = (card) => {
    setSelectedRole(card.role);
    setEmail(card.email);
    setPassword('');
    setShowPassword(false);
    setError('');
  };

  useEffect(() => {
    api('/health').catch(() => {});
  }, []);

  const activeStation = ROLE_CARDS.find((c) => c.role === selectedRole);

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-cream-100">
      {/* Left editorial hero */}
      <div className="relative hidden lg:flex lg:col-span-6 xl:col-span-7 flex-col justify-between p-12 bg-[#16161A] text-white overflow-hidden">
        {heroOk ? (
          <img
            src="/images/hero-restaurant.jpg"
            alt="Modern dining room"
            onError={() => setHeroOk(false)}
            className="absolute inset-0 w-full h-full object-cover opacity-45"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#2B1D14] via-[#1A161A] to-[#0F172A]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0E0E12] via-[#0E0E12]/50 to-transparent" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-brand-500 flex items-center justify-center shadow-lg">
            <UtensilsCrossed className="w-6 h-6 text-white" />
          </div>
          <div>
            <span className="font-display font-extrabold text-xl tracking-tight">TableSync</span>
            <p className="text-xs text-white/70">Smart Restaurant Communication & Management</p>
          </div>
        </div>

        <div className="relative z-10 max-w-xl space-y-6 animate-page-enter">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 backdrop-blur border border-white/15 text-xs font-semibold text-orange-200 animate-float-soft">
            <Radio className="w-3.5 h-3.5 animate-pulse text-emerald-400" />
            Real-time Socket.IO • PostgreSQL Sync
          </div>
          <h2 className="text-4xl xl:text-5xl font-extrabold font-display leading-[1.1] tracking-tight">
            Every table, dish, and chef — connected in real time.
          </h2>
          <p className="text-base text-white/75 leading-relaxed">
            Eliminate misheard orders, wrong-table deliveries, and kitchen bottlenecks. One unified platform linking waiters, culinary stations, and managers instantaneously.
          </p>

          <div className="grid grid-cols-3 gap-4 pt-2">
            <div className="rounded-2xl bg-white/10 backdrop-blur border border-white/15 p-4">
              <Clock className="w-5 h-5 text-orange-300 mb-2" />
              <p className="text-sm font-bold">Instant KDS</p>
              <p className="text-xs text-white/65 mt-0.5">Live SLA delay alerts & dish timers</p>
            </div>
            <div className="rounded-2xl bg-white/10 backdrop-blur border border-white/15 p-4">
              <Layers className="w-5 h-5 text-emerald-300 mb-2" />
              <p className="text-sm font-bold">Floor Plan</p>
              <p className="text-xs text-white/65 mt-0.5">5-color status sync across devices</p>
            </div>
            <div className="rounded-2xl bg-white/10 backdrop-blur border border-white/15 p-4">
              <ShieldCheck className="w-5 h-5 text-blue-300 mb-2" />
              <p className="text-sm font-bold">Station Locks</p>
              <p className="text-xs text-white/65 mt-0.5">Unique password per staff station</p>
            </div>
          </div>
        </div>

        <p className="relative z-10 text-xs text-white/45">
          Hospitality-grade real-time operations platform • Staff Portal
        </p>
      </div>

      {/* Right login card */}
      <div className="lg:col-span-6 xl:col-span-5 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md space-y-6 animate-card-pop">
          <div className="lg:hidden flex items-center gap-2.5 mb-2">
            <div className="w-10 h-10 rounded-xl bg-brand-500 text-white flex items-center justify-center">
              <UtensilsCrossed className="w-5 h-5" />
            </div>
            <div>
              <span className="font-display font-extrabold text-lg">TableSync</span>
              <span className="block text-[11px] text-ink-400">Staff Sign In</span>
            </div>
          </div>

          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-ink-900">Sign in to your station</h1>
            <p className="text-sm text-ink-500 mt-1.5">
              Select your staff station below and enter its dedicated password.
            </p>
          </div>

          {/* 3 Staff Station cards (No Admin) */}
          <div className="grid grid-cols-3 gap-2.5">
            {ROLE_CARDS.map((card) => {
              const Icon = card.icon;
              const selected = selectedRole === card.role;
              return (
                <button
                  key={card.role}
                  type="button"
                  onClick={() => selectStation(card)}
                  className={`flex flex-col items-center text-center gap-2 p-3 rounded-xl border transition-all ${
                    selected
                      ? 'bg-white border-brand-500 ring-2 ring-brand-500/20 shadow-sm'
                      : 'bg-white/70 border-cream-200 hover:bg-white hover:border-cream-300'
                  }`}
                >
                  <div className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${card.color}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-ink-900">{card.label}</p>
                    <p className="text-[10px] text-ink-400 flex items-center justify-center gap-1 mt-0.5">
                      <Lock className="w-2.5 h-2.5 shrink-0" /> Locked
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <form onSubmit={handleSubmit} className="bg-white border border-cream-200 rounded-2xl p-6 shadow-card space-y-4">
            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1.5">Staff Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setSelectedRole('');
                }}
                placeholder="name@tablesync.local"
                className="w-full px-3.5 py-2.5 rounded-xl border border-cream-300 bg-cream-50/60 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-700 mb-1.5">
                {activeStation ? `${activeStation.label} Station Password` : 'Station Password'}
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={activeStation ? `Enter ${activeStation.label.toLowerCase()} password` : 'Enter your password'}
                  autoFocus
                  className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-cream-300 bg-cream-50/60 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-ink-400 hover:text-ink-900"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-ink-900 hover:bg-brand-600 text-white text-sm font-bold transition-colors disabled:opacity-60"
            >
              <span>{submitting ? 'Verifying...' : activeStation ? `Unlock ${activeStation.label} Station` : 'Enter Dashboard'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <p className="text-[11px] text-center text-ink-400 flex items-center justify-center gap-1.5">
              <Lock className="w-3 h-3" />
              Authorized staff only. Each station uses a dedicated password.
            </p>
          </form>

          <div className="pt-1 space-y-2">
            <div className="flex justify-center">
              <InstallAppButton />
            </div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-ink-400 text-center">Choose Theme</p>
            <div className="flex justify-center">
              <ThemeSwitcher compact />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
