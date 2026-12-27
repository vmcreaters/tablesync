import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck, Lock, Eye, EyeOff, ArrowRight, UtensilsCrossed, Info } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { ROLE_META } from '../lib/constants';

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
      <path fill="#4285F4" d="M23.49 12.27c0-.85-.07-1.68-.22-2.47H12v4.67h6.44a5.51 5.51 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.57-5.15 3.57-8.82z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.11A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.28 14.29a7.21 7.21 0 0 1 0-4.58V6.6H1.28a12 12 0 0 0 0 10.8l4-3.11z" />
      <path fill="#EA4335" d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.43-3.43C17.94 1.19 15.23 0 12 0A12 12 0 0 0 1.28 6.6l4 3.11C6.23 6.87 8.88 4.76 12 4.76z" />
    </svg>
  );
}

export default function OwnerLoginPage() {
  const { login, loginWithGoogle, user } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleCfg, setGoogleCfg] = useState({ enabled: false, clientId: null });
  const [showSetupHint, setShowSetupHint] = useState(false);
  const googleBtnRef = useRef(null);

  useEffect(() => {
    if (user?.role === 'admin') {
      navigate('/admin', { replace: true });
    } else if (user) {
      navigate(ROLE_META[user.role]?.home || '/waiter', { replace: true });
    }
  }, [user, navigate]);

  useEffect(() => {
    api('/auth/google-config')
      .then(setGoogleCfg)
      .catch(() => setGoogleCfg({ enabled: false, clientId: null }));
  }, []);

  // Dynamically load official Google Identity Services when GOOGLE_CLIENT_ID is configured
  useEffect(() => {
    if (!googleCfg.enabled || !googleCfg.clientId) return;

    const initGis = () => {
      if (!window.google?.accounts?.id || !googleBtnRef.current) return;
      window.google.accounts.id.initialize({
        client_id: googleCfg.clientId,
        callback: async (response) => {
          setError('');
          setSubmitting(true);
          try {
            await loginWithGoogle(response.credential);
            navigate('/admin', { replace: true });
          } catch (err) {
            setError(err.message || 'Google Sign-In failed');
          } finally {
            setSubmitting(false);
          }
        },
      });
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'filled_black',
        size: 'large',
        width: 368,
        text: 'continue_with',
        shape: 'pill',
      });
    };

    if (window.google?.accounts?.id) {
      initGis();
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = initGis;
    document.head.appendChild(script);
  }, [googleCfg, loginWithGoogle, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(email, password, 'admin');
      navigate('/admin', { replace: true });
    } catch (err) {
      setError(err.message || 'Access denied');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-[#11100E] text-[#EFECE6]">
      <div className="w-full max-w-md space-y-6 animate-card-pop">
        <div className="text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-violet-500/15 border border-violet-500/40 text-violet-300 flex items-center justify-center mx-auto shadow-lg">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <div>
            <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-amber-400">
              <Lock className="w-3 h-3" /> Private Owner Access
            </p>
            <h1 className="text-2xl font-extrabold font-display tracking-tight mt-1">TableSync Admin Portal</h1>
            <p className="text-xs text-slate-400 mt-1">
              Restricted owner-only console. Not visible on the staff login screen.
            </p>
          </div>
        </div>

        <div className="bg-[#1C1A17] border border-[#403C34] rounded-2xl p-6 shadow-float space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs font-medium">
              {error}
            </div>
          )}

          {/* Continue with Google (real Google Identity Services OAuth) */}
          {googleCfg.enabled ? (
            <div className="flex justify-center" ref={googleBtnRef} />
          ) : (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setShowSetupHint((s) => !s)}
                className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-900 text-sm font-semibold transition-colors"
              >
                <GoogleIcon />
                <span>Continue with Google</span>
              </button>
              {showSetupHint && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-100 text-[11px] leading-relaxed flex gap-2">
                  <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-amber-300">Google OAuth setup required</p>
                    <p className="mt-0.5 text-amber-100/85">
                      Add <code className="px-1 rounded bg-black/30">GOOGLE_CLIENT_ID=...</code> to your <code className="px-1 rounded bg-black/30">.env</code> file (with authorized origin <code className="px-1 rounded bg-black/30">http://localhost:4000</code>), set your Admin email to that Gmail in <strong>Accounts & Roles</strong>, and restart the server.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-[#403C34]" />
            <span className="shrink mx-3 text-[10px] font-bold uppercase tracking-widest text-slate-500">or email</span>
            <div className="flex-grow border-t border-[#403C34]" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">Owner Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter admin email"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#595348] bg-[#26231E] text-[#EFECE6] text-sm outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-500/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">Admin Password</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter owner password"
                  className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-[#595348] bg-[#26231E] text-[#EFECE6] text-sm outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-500/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-white"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-bold transition-colors disabled:opacity-60"
            >
              <span>{submitting ? 'Verifying...' : 'Unlock Admin Console'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>

        <p className="text-center text-[11px] text-slate-500 flex items-center justify-center gap-1.5">
          <UtensilsCrossed className="w-3 h-3" /> TableSync Owner Authentication
        </p>
      </div>
    </div>
  );
}
