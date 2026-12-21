import React from 'react';
import { Lock, Phone, LogOut } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.jsx';
import { SUPPORT_CONTACT } from '../config/constants.js';

export default function LockScreen() {
  const { lockState, globalConfig, logout } = useAuth();

  return (
    <div className="min-h-screen bg-plum-950 flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-md w-full p-6 text-center space-y-5 shadow-2xl">
        <div className="w-14 h-14 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto border border-red-100">
          <Lock className="w-7 h-7" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-lg font-bold text-plum-900">{lockState.title}</h2>
          <p className="text-xs text-slate-600 leading-relaxed">{lockState.reason}</p>
        </div>

        <div className="bg-ivory-100 border border-ivory-300 rounded-2xl p-4 text-left text-xs space-y-1.5">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            ဆက်သွယ်ရန် (သက်တမ်းတိုး / အကူအညီ)
          </p>
          <p className="font-bold text-plum-900 text-sm">{globalConfig.founderName || SUPPORT_CONTACT.name}</p>
          <p className="text-slate-700 flex items-center gap-1.5">
            <Phone className="w-3.5 h-3.5 text-rosegold-600" />
            ဖုန်း / Viber: <strong>{globalConfig.founderPhone || SUPPORT_CONTACT.phone}</strong>
          </p>
        </div>

        <button
          onClick={logout}
          className="w-full py-3 rounded-xl border border-slate-300 text-plum-900 font-semibold text-sm flex items-center justify-center gap-2 hover:bg-ivory-100"
        >
          <LogOut className="w-4 h-4" /> အကောင့်မှ ထွက်မည်
        </button>
      </div>
    </div>
  );
}
