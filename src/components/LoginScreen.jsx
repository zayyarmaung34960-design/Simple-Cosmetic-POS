import React, { useState } from 'react';
import { ShieldCheck, Store, KeyRound, Eye, EyeOff, Wifi, WifiOff, Phone } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.jsx';
import { APP_VERSION, SUPPORT_CONTACT } from '../config/constants.js';

export default function LoginScreen() {
  const { loginWithGoogle, loginWithIdPassword, authError, setAuthError, isOnline } = useAuth();
  const [mode, setMode] = useState('id');
  const [shopCode, setShopCode] = useState(() => localStorage.getItem('sc_last_shop_code') || '');
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleIdLogin = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setAuthError('');
    try {
      localStorage.setItem('sc_last_shop_code', shopCode.trim().toUpperCase());
      await loginWithIdPassword(shopCode, loginId, password);
    } catch {
      // Handled in AuthContext
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setSubmitting(true);
    setAuthError('');
    try {
      await loginWithGoogle();
    } catch {
      // Handled in AuthContext
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[var(--app-height)] bg-plum-950 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden border border-plum-800/30">
        <div className="bg-plum-900 text-white px-6 py-7 text-center relative border-b border-rosegold-500/30">
          <div className="absolute top-3.5 right-3.5">
            <span
              className={`inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-full font-medium ${
                isOnline ? 'bg-emerald-500/15 text-emerald-200 border border-emerald-400/20' : 'bg-amber-500/20 text-amber-200'
              }`}
            >
              {isOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
              {isOnline ? 'Online' : 'Offline'}
            </span>
          </div>

          <div className="w-14 h-14 rounded-2xl bg-plum-800 border border-rosegold-400/60 flex items-center justify-center mx-auto mb-3">
            <span className="text-xl font-bold tracking-widest text-rosegold-200 font-serif">SC</span>
          </div>
          <h1 className="text-xl font-bold tracking-tight text-ivory-50">Simple Cosmetics POS</h1>
          <p className="text-xs text-rosegold-200 mt-1">အလှကုန်နှင့် Skincare ဆိုင်ခွဲစီမံခန့်ခွဲမှု စနစ်</p>
        </div>

        <div className="p-5 sm:p-6 space-y-4">
          <div className="grid grid-cols-2 gap-1.5 bg-ivory-200 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => { setMode('id'); setAuthError(''); }}
              className={`py-2.5 rounded-lg text-sm font-semibold transition flex items-center justify-center gap-1.5 ${
                mode === 'id' ? 'bg-white text-plum-900 shadow-sm' : 'text-slate-500 hover:text-plum-900'
              }`}
            >
              <KeyRound className="w-4 h-4" />
              ID / Password
            </button>
            <button
              type="button"
              onClick={() => { setMode('google'); setAuthError(''); }}
              className={`py-2.5 rounded-lg text-sm font-semibold transition flex items-center justify-center gap-1.5 ${
                mode === 'google' ? 'bg-white text-plum-900 shadow-sm' : 'text-slate-500 hover:text-plum-900'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              Google Login
            </button>
          </div>

          {authError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium leading-relaxed">
              {authError}
            </div>
          )}

          {mode === 'id' ? (
            <form onSubmit={handleIdLogin} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">ဆိုင်ကုဒ် (Shop Code)</label>
                <div className="relative">
                  <Store className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="text"
                    value={shopCode}
                    onChange={(e) => setShopCode(e.target.value.toUpperCase())}
                    placeholder="ဥပမာ - CS001"
                    className="w-full pl-10 pr-4 py-2.5 border border-ivory-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-rosegold-500 uppercase font-medium"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">ဝန်ထမ်း / ပိုင်ရှင် ID</label>
                <input
                  type="text"
                  value={loginId}
                  onChange={(e) => setLoginId(e.target.value)}
                  placeholder="ဥပမာ - owner1, mgr1, staff1"
                  className="w-full px-4 py-2.5 border border-ivory-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-rosegold-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">လျှို့ဝှက်နံပါတ် (Password)</label>
                <div className="relative">
                  <input
                    type={showPw ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-4 pr-11 py-2.5 border border-ivory-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-rosegold-500"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw(!showPw)}
                    className="absolute right-3 top-2.5 p-1 text-slate-400 hover:text-plum-900"
                  >
                    {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl bg-plum-900 text-white font-semibold hover:bg-plum-800 active:scale-[0.99] transition disabled:opacity-50"
              >
                {submitting ? 'ဝင်ရောက်နေသည်...' : 'အကောင့်ဝင်မည်'}
              </button>
            </form>
          ) : (
            <div className="space-y-4 py-1">
              <div className="bg-ivory-100 border border-ivory-300 rounded-2xl p-3.5 text-xs text-plum-800 space-y-1.5 leading-relaxed">
                <p className="font-semibold text-plum-900">Google Account ဖြင့် ဝင်ရောက်ရန်</p>
                <p>စနစ်တွင် Gmail ချိတ်ဆက်ထားသော Founder၊ ဆိုင်ပိုင်ရှင်နှင့် ဝန်ထမ်းများအားလုံး တိုက်ရိုက်ဝင်ရောက်နိုင်ပါသည်။</p>
              </div>

              <button
                type="button"
                onClick={handleGoogle}
                disabled={submitting}
                className="w-full py-3.5 px-4 rounded-xl bg-white border border-slate-300 text-plum-900 font-semibold flex items-center justify-center gap-3 hover:bg-ivory-100 active:scale-[0.99] transition disabled:opacity-50 shadow-sm"
              >
                <svg className="w-5 h-5" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                </svg>
                <span>{submitting ? 'ချိတ်ဆက်နေသည်...' : 'Continue with Google'}</span>
              </button>
            </div>
          )}

          <div className="pt-2 border-t border-ivory-200 text-center text-[11px] text-slate-500 flex items-center justify-center gap-1.5">
            <Phone className="w-3.5 h-3.5 text-rosegold-600" />
            <span>သက်တမ်းတိုး / အကူအညီ (Ph / Viber): <strong className="text-plum-900">{SUPPORT_CONTACT.phone}</strong></span>
          </div>
        </div>
      </div>

      <p className="text-xs text-slate-400 mt-4">
        Simple Cosmetics POS v{APP_VERSION} • Enterprise Multi-Branch
      </p>
    </div>
  );
}
