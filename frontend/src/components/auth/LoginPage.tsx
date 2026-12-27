import React, { useState } from 'react';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signInAnonymously,
} from 'firebase/auth';
import { auth, isFirebaseConfigured } from '../../lib/firebase';
import { useAuth } from '../../context/AuthContext';
import {
  DollarSign,
  Mail,
  Lock,
  ArrowRight,
  Eye,
  EyeOff,
  ShieldCheck,
  Sparkles,
  Loader2,
  CheckCircle2,
  Compass,
} from 'lucide-react';

function formatAuthError(err: any): string {
  const code = err?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Please try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in.';
    case 'auth/weak-password':
      return 'Password should be at least 6 characters long.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in was cancelled.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    default:
      return err?.message || 'Unable to sign in. Please try again.';
  }
}

const LoginPage: React.FC = () => {
  const { loginAsLocalGuest } = useAuth();
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [guestLoading, setGuestLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!auth || !isFirebaseConfigured) {
      setError('Email sign-in requires Firebase config. Click "Explore Live Demo" below to enter immediately.');
      return;
    }
    setLoading(true);
    try {
      if (isLogin) {
        await signInWithEmailAndPassword(auth, email, password);
      } else {
        await createUserWithEmailAndPassword(auth, email, password);
      }
    } catch (err: any) {
      setError(formatAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    if (!auth || !isFirebaseConfigured) {
      setError('Google sign-in requires Firebase config. Click "Explore Live Demo" below to enter immediately.');
      return;
    }
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (err: any) {
      setError(formatAuthError(err));
    }
  };

  const handleGuestLogin = async () => {
    setGuestLoading(true);
    setError('');
    try {
      if (auth && isFirebaseConfigured) {
        await signInAnonymously(auth);
      } else {
        loginAsLocalGuest();
      }
    } catch {
      loginAsLocalGuest();
    } finally {
      setGuestLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-[#ECEEF2] bento-frame text-[#111827] p-4 sm:p-6 lg:p-8 gap-6 items-stretch">
      {/* Left Bento Analytics Showcase (Desktop) */}
      <div className="hidden lg:flex lg:w-[54%] flex-col justify-between p-6">
        {/* Brand Mark */}
        <div className="flex items-center gap-3">
          <div className="relative w-10 h-10 rounded-2xl bg-[#111827] text-white flex items-center justify-center shadow-sm">
            <DollarSign className="w-5 h-5" />
            <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#FF4A22] ring-2 ring-[#ECEEF2]" />
          </div>
          <div>
            <span className="text-lg font-heading font-semibold tracking-[-0.02em] text-[#111827]">
              FinanceAI
            </span>
            <p className="text-[11px] text-slate-500">Executive Household Command Center</p>
          </div>
        </div>

        {/* Center Bento Preview Stack */}
        <div className="max-w-xl space-y-5 my-auto">
          <div className="space-y-3">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white text-xs font-semibold text-[#7C4DFF] shadow-sm">
              <Sparkles className="w-3.5 h-3.5" />
              Solvency · Cash-Flow Funnels · Live Market Sync
            </span>
            <h1 className="text-4xl xl:text-[2.65rem] font-heading font-semibold leading-[1.12] tracking-[-0.03em] text-[#111827]">
              Every dollar, mortgage, and stock in one Bento workspace.
            </h1>
            <p className="text-slate-600 text-sm sm:text-base leading-relaxed">
              Analyze Canadian mortgage renewals, TFSA/RRSP tax shelters, live stock holdings, and debt payoff velocity with institutional clarity.
            </p>
          </div>

          {/* Live Outcrowd Bento Preview Card */}
          <div className="grid grid-cols-12 gap-4">
            {/* Editorial KPI Preview */}
            <div className="col-span-7 saas-card p-5">
              <span className="text-xs text-slate-500">Projected Net Worth</span>
              <p className="text-3xl font-normal tracking-[-0.03em] text-[#111827] tabular-nums mt-1.5">
                $698,400
              </p>
              <div className="flex items-center gap-2 mt-3">
                <span className="px-2 py-0.5 rounded-md bg-[#EAFBF0] text-[#16A34A] text-[11px] font-semibold">
                  ▲ 12.4%
                </span>
                <span className="text-[11px] text-slate-400">vs prior year</span>
              </div>

              {/* Mini Striped Purple Bar */}
              <div className="mt-4 pt-3.5 border-t border-slate-100 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-500">Savings Velocity</span>
                  <span className="px-2 py-0.5 rounded-full bg-[#111827] text-white font-semibold">
                    +24.3%
                  </span>
                </div>
                <div className="w-full h-3 rounded-md bg-[#E5DFFE] overflow-hidden">
                  <div className="h-full w-[74%] hatch-purple-bar rounded-r-md" />
                </div>
              </div>
            </div>

            {/* Mini Funnel Preview */}
            <div className="col-span-5 saas-card p-5 flex flex-col justify-between">
              <span className="text-xs font-semibold text-[#111827]">Cash-Flow Funnel</span>
              <div className="grid grid-cols-3 gap-2 items-end h-28 mt-3">
                <div className="h-full rounded-xl bg-[#FCEEE9] flex items-end justify-center pb-2 text-[10px] font-semibold">
                  100%
                </div>
                <div className="h-full rounded-xl hatch-funnel flex items-end">
                  <div className="w-full h-[76%] rounded-xl bg-[#FF4A22] flex items-end justify-center pb-2 text-[10px] font-semibold text-white">
                    76%
                  </div>
                </div>
                <div className="h-full rounded-xl hatch-funnel flex items-end">
                  <div className="w-full h-[42%] rounded-xl bg-[#FF4A22] flex items-end justify-center pb-2 text-[10px] font-semibold text-white">
                    28%
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Trust Strip */}
        <div className="flex flex-wrap items-center gap-6 text-xs text-slate-500">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#16A34A]" /> Private &amp; encrypted
          </span>
          <span className="flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-[#1D9BF0]" /> Canadian mortgage &amp; BoC math
          </span>
          <span className="flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-[#7C4DFF]" /> Gemini AI advisor
          </span>
        </div>
      </div>

      {/* Right White Bento Authentication Card */}
      <div className="flex-1 flex flex-col justify-center items-center saas-card p-6 sm:p-10 lg:p-12">
        <div className="w-full max-w-md space-y-6">
          {/* Mobile Brand */}
          <div className="flex lg:hidden items-center justify-center gap-3">
            <div className="relative w-10 h-10 rounded-2xl bg-[#111827] text-white flex items-center justify-center">
              <DollarSign className="w-5 h-5" />
              <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#FF4A22]" />
            </div>
            <span className="text-xl font-heading font-semibold text-[#111827]">FinanceAI</span>
          </div>

          <div className="text-center lg:text-left">
            <h2 className="text-2xl sm:text-[28px] font-heading font-semibold text-[#111827] tracking-[-0.02em]">
              {isLogin ? 'Welcome back' : 'Create your workspace'}
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              {isLogin
                ? 'Sign in to open your household balance sheet and analytics.'
                : 'Start tracking net worth, mortgages, stocks, and debt payoff.'}
            </p>
          </div>

          {/* Segmented Mode Switcher */}
          <div className="grid grid-cols-2 p-1 bg-[#F4F5F8] rounded-2xl">
            <button
              type="button"
              onClick={() => {
                setIsLogin(true);
                setError('');
              }}
              className={`py-2 text-xs sm:text-sm font-semibold rounded-xl transition-all ${
                isLogin
                  ? 'bg-white text-[#111827] shadow-sm'
                  : 'text-slate-500 hover:text-[#111827]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setIsLogin(false);
                setError('');
              }}
              className={`py-2 text-xs sm:text-sm font-semibold rounded-xl transition-all ${
                !isLogin
                  ? 'bg-white text-[#111827] shadow-sm'
                  : 'text-slate-500 hover:text-[#111827]'
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div className="bg-[#FEECE9] border border-[#FBC9BE] text-[#C83212] text-xs sm:text-sm px-4 py-3 rounded-2xl">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email Address</label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-[#F8F9FB] border border-slate-200 rounded-2xl py-2.5 pl-10 pr-4 text-sm text-[#111827] placeholder:text-slate-400 focus:bg-white focus:border-[#7C4DFF] outline-none transition-all"
                  placeholder="name@example.com"
                  required
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-slate-700">Password</label>
                {!isLogin && <span className="text-[11px] text-slate-400">Min. 6 characters</span>}
              </div>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-[#F8F9FB] border border-slate-200 rounded-2xl py-2.5 pl-10 pr-11 text-sm text-[#111827] placeholder:text-slate-400 focus:bg-white focus:border-[#7C4DFF] outline-none transition-all"
                  placeholder="••••••••"
                  required
                  minLength={isLogin ? undefined : 6}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-[#111827] hover:opacity-95 text-white font-semibold py-2.5 rounded-2xl transition-opacity flex items-center justify-center gap-2 text-sm disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{isLogin ? 'Signing in...' : 'Creating account...'}</span>
                </>
              ) : (
                <>
                  <span>{isLogin ? 'Sign In' : 'Create Account'}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-100" />
            </div>
            <div className="relative flex justify-center text-[11px] uppercase tracking-wider">
              <span className="bg-white px-3 text-slate-400 font-medium">Or continue with</span>
            </div>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              className="w-full flex items-center justify-center gap-2.5 bg-white border border-slate-200 hover:bg-[#F8F9FB] text-[#111827] font-medium text-sm py-2.5 rounded-2xl transition-colors"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                />
              </svg>
              Continue with Google
            </button>

            <button
              type="button"
              onClick={handleGuestLogin}
              disabled={guestLoading}
              className="w-full flex items-center justify-between px-4 py-2.5 bg-[#F4F5F8] hover:bg-[#EAECEF] text-[#111827] rounded-2xl transition-colors text-sm font-semibold disabled:opacity-60"
            >
              <span className="flex items-center gap-2">
                <Compass className="w-4 h-4 text-[#FF4A22]" />
                {guestLoading ? 'Loading Demo...' : 'Explore Live Demo (Guest)'}
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded-md bg-[#EAFBF0] text-[#16A34A] font-semibold">
                Instant
              </span>
            </button>
          </div>

          <p className="text-center text-xs text-slate-400">
            Guest mode loads a pre-populated sample portfolio saved locally in your browser.
          </p>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
