import React, { useState } from 'react';
import { KeyRound, X } from 'lucide-react';
import { hashPin } from '../utils/formatters.js';

export default function PinConfirmModal({ open, title, expectedPinHash, pinEnabled = true, onConfirm, onClose }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!pinEnabled || !expectedPinHash) {
      setPin('');
      await onConfirm();
      return;
    }
    const hashed = await hashPin(pin);
    if (hashed !== expectedPinHash) {
      setError('Security PIN မှားယွင်းနေပါသည်။');
      return;
    }
    setPin('');
    await onConfirm();
  };

  return (
    <div className="fixed inset-0 z-50 bg-plum-950/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-xs w-full p-5 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-ivory-200 pb-2.5">
          <h3 className="font-bold text-plum-900 text-sm flex items-center gap-1.5">
            <KeyRound className="w-4 h-4 text-rosegold-600" /> Security PIN
          </h3>
          <button onClick={() => { setPin(''); setError(''); onClose(); }} className="p-1 text-slate-400 hover:text-plum-900">
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed">{title || 'လုပ်ဆောင်ချက် အတည်ပြုရန် PIN ထည့်ပါ။'}</p>

        <form onSubmit={handleSubmit} className="space-y-3">
          {pinEnabled && (
            <input
              type="password"
              inputMode="numeric"
              autoFocus
              required
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="PIN (မူလ 1234)"
              className="w-full px-3 py-2.5 border border-ivory-300 rounded-xl text-center font-mono tracking-widest font-bold"
            />
          )}
          {error && <p className="text-xs text-red-600 text-center font-medium">{error}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={() => { setPin(''); setError(''); onClose(); }} className="flex-1 py-2 rounded-xl border border-slate-300 text-xs font-semibold">
              ပိတ်မည်
            </button>
            <button type="submit" className="flex-1 py-2 rounded-xl bg-plum-900 text-white text-xs font-semibold">
              အတည်ပြုမည်
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
