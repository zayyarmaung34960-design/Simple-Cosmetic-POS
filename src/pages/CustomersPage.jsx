import React, { useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { Users, Plus, Search, Edit, Phone, Bell, AlertTriangle, X } from 'lucide-react';
import { db } from '../firebase/firebase.js';
import { useAuth } from '../contexts/AuthContext.jsx';
import { formatDateShort, formatMMK, toInt } from '../utils/formatters.js';

export default function CustomersPage() {
  const { shop, customizer } = useAuth();
  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState('all'); // 'all' | 'repurchase'
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [skinType, setSkinType] = useState('');
  const [allergies, setAllergies] = useState('');
  const [favoriteShades, setFavoriteShades] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!shop?.id) return;
    const unsub = onSnapshot(
      query(collection(db, 'shops', shop.id, 'customers'), where('isDeleted', '!=', true)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        list.sort((a, b) => toInt(b.totalSpent) - toInt(a.totalSpent));
        setCustomers(list);
      }
    );
    return () => unsub();
  }, [shop?.id]);

  const reminderDays = toInt(customizer.repurchaseReminderDays || 45);

  const daysSinceLastBuy = (c) => {
    const dt = c.lastPurchaseAt?.toDate ? c.lastPurchaseAt.toDate() : null;
    if (!dt) return null;
    return Math.floor((Date.now() - dt.getTime()) / 86400000);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (viewMode === 'repurchase') {
        const d = daysSinceLastBuy(c);
        if (d === null || d < reminderDays) return false;
      }
      if (!q) return true;
      return (
        (c.name || '').toLowerCase().includes(q) ||
        (c.phone || '').includes(q) ||
        (c.skinType || '').toLowerCase().includes(q) ||
        (c.favoriteShades || '').toLowerCase().includes(q)
      );
    });
  }, [customers, search, viewMode, reminderDays]);

  const openModal = (cust = null) => {
    setEditing(cust);
    setName(cust?.name || '');
    setPhone(cust?.phone || '');
    setSkinType(cust?.skinType || (customizer.skinTypes || [])[0] || '');
    setAllergies(cust?.allergies || '');
    setFavoriteShades(cust?.favoriteShades || '');
    setNotes(cust?.notes || '');
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const payload = {
      name: name.trim(),
      phone: phone.trim(),
      skinType,
      allergies: allergies.trim(),
      favoriteShades: favoriteShades.trim(),
      notes: notes.trim(),
      isDeleted: false,
      updatedAt: serverTimestamp(),
    };
    if (editing) {
      await updateDoc(doc(db, 'shops', shop.id, 'customers', editing.id), payload);
    } else {
      await addDoc(collection(db, 'shops', shop.id, 'customers'), {
        ...payload,
        vipLevel: (customizer.vipLevels || [])[0]?.id || 'Regular',
        totalSpent: 0,
        visitCount: 0,
        createdAt: serverTimestamp(),
      });
    }
    setModalOpen(false);
  };

  const copyFollowUp = (c) => {
    const msg = `မင်္ဂလာပါ ${c.name} ရှင့် — ${shop?.shopName || 'ကျွန်မတို့ဆိုင်'} မှ ဖြစ်ပါတယ်။ အရင်ဝယ်ယူထားသော Skincare / Cosmetics များ ကုန်ခါနီးဖြစ်နေပြီဆိုလျှင် အသစ်ရောက်ပစ္စည်းများနှင့် VIP Discount ဖြင့် ပြန်လည်မှာယူနိုင်ပါပြီရှင့်။`;
    navigator.clipboard?.writeText(msg);
    alert(`${c.name} ထံ ပို့ရန် Follow-up စာသား Copy ကူးပြီးပါပြီ (ဖုန်း: ${c.phone})။`);
  };

  return (
    <div className="space-y-4 pb-20 lg:pb-4">
      <div className="bg-white rounded-2xl border border-ivory-300 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-bold text-plum-900 text-lg flex items-center gap-2">
            <Users className="w-5 h-5 text-rosegold-600" />
            VIP ဖောက်သည် & Skin Profile CRM ({customers.length})
          </h2>
          <p className="text-xs text-slate-500">အသားအရေအမျိုးအစား၊ ဓာတ်မတည့်မှု၊ အကြိုက်ဆုံး Shade နှင့် ပြန်ဝယ်ရက် ({reminderDays} ရက်) သတိပေးချက်</p>
        </div>
        <button onClick={() => openModal(null)} className="px-3.5 py-2 rounded-xl bg-plum-900 text-white text-xs font-semibold flex items-center gap-1.5">
          <Plus className="w-4 h-4" /> VIP အသစ်ထည့်
        </button>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3.5" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="အမည်၊ ဖုန်း၊ Skin Type၊ Shade ရှာပါ..." className="w-full pl-9 pr-3 py-2.5 bg-white border border-ivory-300 rounded-xl" />
        </div>
        <div className="flex gap-1.5">
          <button onClick={() => setViewMode('all')} className={`px-3.5 py-2 rounded-xl text-xs font-semibold border ${viewMode === 'all' ? 'bg-plum-900 text-white border-plum-900' : 'bg-white border-ivory-300 text-slate-600'}`}>
            အားလုံး ({customers.length})
          </button>
          <button onClick={() => setViewMode('repurchase')} className={`px-3.5 py-2 rounded-xl text-xs font-semibold border flex items-center gap-1 ${viewMode === 'repurchase' ? 'bg-rosegold-600 text-white border-rosegold-600' : 'bg-white border-rosegold-300 text-rosegold-700'}`}>
            <Bell className="w-3.5 h-3.5" /> ပြန်ဝယ်ရက်ရောက် ({customers.filter((c) => { const d = daysSinceLastBuy(c); return d !== null && d >= reminderDays; }).length})
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {filtered.map((c) => {
          const daysAgo = daysSinceLastBuy(c);
          const dueRepurchase = daysAgo !== null && daysAgo >= reminderDays;
          return (
            <div key={c.id} className="bg-white rounded-2xl border border-ivory-300 p-4 shadow-sm space-y-2.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-plum-900 text-sm">{c.name}</h3>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rosegold-100 text-plum-900">{c.vipLevel || 'Regular'}</span>
                    {dueRepurchase && <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900">{daysAgo} ရက်ကြာ</span>}
                  </div>
                  <p className="text-slate-600 flex items-center gap-1 mt-0.5"><Phone className="w-3 h-3" /> {c.phone}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="text-right">
                    <p className="font-bold text-emerald-700">{formatMMK(c.totalSpent)}</p>
                    <p className="text-[10px] text-slate-400">{c.visitCount || 0} ကြိမ် • {formatDateShort(c.lastPurchaseAt)}</p>
                  </div>
                  <button onClick={() => openModal(c)} className="p-2 rounded-lg bg-ivory-100 text-plum-800 hover:bg-ivory-200"><Edit className="w-3.5 h-3.5" /></button>
                </div>
              </div>

              {customizer.modules?.vipSkinProfile !== false && (
                <div className="bg-ivory-100 rounded-xl p-2.5 space-y-1 border border-ivory-200">
                  {c.skinType && <p><strong>Skin Type:</strong> {c.skinType}</p>}
                  {c.favoriteShades && <p><strong>အကြိုက်ဆုံး Shade/Item:</strong> {c.favoriteShades}</p>}
                  {c.allergies && (
                    <p className="text-red-700 font-medium flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3 shrink-0" /> ဓာတ်မတည့်: {c.allergies}
                    </p>
                  )}
                  {c.notes && <p className="text-slate-500">မှတ်ချက်: {c.notes}</p>}
                </div>
              )}

              {dueRepurchase && (
                <button onClick={() => copyFollowUp(c)} className="w-full py-2 rounded-xl bg-rosegold-50 border border-rosegold-300 text-plum-900 font-semibold hover:bg-rosegold-100">
                  Viber / Messenger Follow-up စာသား Copy ကူးမည်
                </button>
              )}
            </div>
          );
        })}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-plum-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-3">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold text-plum-900">{editing ? 'VIP Profile ပြင်ဆင်ရန်' : 'VIP ဖောက်သည်အသစ်'}</h3>
              <button onClick={() => setModalOpen(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handleSave} className="space-y-3 text-sm">
              <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="ဖောက်သည်အမည် *" className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              <input required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="ဖုန်းနံပါတ် *" className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">အသားအရေအမျိုးအစား (Skin Type)</label>
                <select value={skinType} onChange={(e) => setSkinType(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl bg-white">
                  {(customizer.skinTypes || []).map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <input value={allergies} onChange={(e) => setAllergies(e.target.value)} placeholder="ဓာတ်မတည့်သောအရာ / Skin Concern (ဥပမာ Fragrance)" className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              <input value={favoriteShades} onChange={(e) => setFavoriteShades(e.target.value)} placeholder="သုံးနေကျ Shade / Cushion No. (ဥပမာ #21 Light Beige)" className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="အခြားမှတ်ချက်..." className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              <button type="submit" className="w-full py-2.5 rounded-xl bg-plum-900 text-white font-semibold">သိမ်းဆည်းမည်</button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
