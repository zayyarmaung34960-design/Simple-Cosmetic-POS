import React, { useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { Building2, Plus, Phone, ArrowDownLeft, ArrowUpRight, X } from 'lucide-react';
import { db } from '../firebase/firebase.js';
import { useAuth } from '../contexts/AuthContext.jsx';
import { formatMMK, generateIdempotencyKey, getTodayStr, toInt } from '../utils/formatters.js';

export default function SuppliersCreditPage() {
  const { shop, activeBranch, isAllBranchesView, accessibleBranches, userProfile, customizer } = useAuth();
  const [subTab, setSubTab] = useState('payable'); // 'payable' | 'receivable' | 'suppliers'
  const [suppliers, setSuppliers] = useState([]);
  const [credits, setCredits] = useState([]);
  const [supModal, setSupModal] = useState(false);
  const [creditModal, setCreditModal] = useState(false);

  const [supName, setSupName] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supOrigin, setSupOrigin] = useState('Korea Import');
  const [supNote, setSupNote] = useState('');

  const [crType, setCrType] = useState('payable'); // 'payable' (Supplier AP) | 'receivable' (Customer AR)
  const [crPartyName, setCrPartyName] = useState('');
  const [crPartyPhone, setCrPartyPhone] = useState('');
  const [crTitle, setCrTitle] = useState('');
  const [crTotal, setCrTotal] = useState('');
  const [crDueDate, setCrDueDate] = useState('');

  const branchId = activeBranch?.id || 'main';
  const allowedIds = useMemo(() => new Set(accessibleBranches.map((b) => b.id)), [accessibleBranches]);

  useEffect(() => {
    if (!shop?.id) return;
    const u1 = onSnapshot(
      query(collection(db, 'shops', shop.id, 'suppliers'), orderBy('createdAt', 'desc')),
      (snap) => setSuppliers(snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((s) => !s.isDeleted))
    );
    const u2 = onSnapshot(
      query(collection(db, 'shops', shop.id, 'credit_entries'), orderBy('createdAt', 'desc')),
      (snap) => setCredits(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    return () => { u1(); u2(); };
  }, [shop?.id]);

  const scopedCredits = useMemo(() => {
    return credits.filter((c) => {
      const bId = c.branchId || 'main';
      return isAllBranchesView ? allowedIds.has(bId) : bId === branchId;
    });
  }, [credits, isAllBranchesView, allowedIds, branchId]);

  const totalPayable = scopedCredits
    .filter((c) => c.type === 'payable' && c.status !== 'settled')
    .reduce((s, c) => s + Math.max(0, toInt(c.totalAmount) - toInt(c.paidAmount)), 0);

  const totalReceivable = scopedCredits
    .filter((c) => c.type === 'receivable' && c.status !== 'settled')
    .reduce((s, c) => s + Math.max(0, toInt(c.totalAmount) - toInt(c.paidAmount)), 0);

  const handleAddSupplier = async (e) => {
    e.preventDefault();
    await addDoc(collection(db, 'shops', shop.id, 'suppliers'), {
      name: supName.trim(),
      phone: supPhone.trim(),
      origin: supOrigin.trim(),
      note: supNote.trim(),
      isDeleted: false,
      createdAt: serverTimestamp(),
    });
    setSupName('');
    setSupPhone('');
    setSupNote('');
    setSupModal(false);
  };

  const handleAddCredit = async (e) => {
    e.preventDefault();
    const key = generateIdempotencyKey('CRD');
    await addDoc(collection(db, 'shops', shop.id, 'credit_entries'), {
      refKey: key,
      branchId,
      branchName: activeBranch?.name || 'Main Branch',
      type: crType,
      partyName: crPartyName.trim(),
      partyPhone: crPartyPhone.trim(),
      title: crTitle.trim(),
      totalAmount: toInt(crTotal),
      paidAmount: 0,
      dueDate: crDueDate,
      status: 'open',
      createdByName: userProfile.displayName || userProfile.loginId,
      createdAt: serverTimestamp(),
    });
    setCrPartyName('');
    setCrPartyPhone('');
    setCrTitle('');
    setCrTotal('');
    setCrDueDate('');
    setCreditModal(false);
  };

  const handleSettlePayment = async (entry) => {
    const remaining = Math.max(0, toInt(entry.totalAmount) - toInt(entry.paidAmount));
    const input = window.prompt(
      `${entry.partyName} အတွက် ယခုရှင်းမည့်ပမာဏ (Ks) ထည့်ပါ (ကျန်ငွေ: ${formatMMK(remaining)}):`,
      String(remaining)
    );
    if (!input) return;
    const payAmt = Math.min(remaining, Math.max(0, toInt(input)));
    if (payAmt <= 0) return;

    const method = window.prompt('ငွေပေးချေနည်း (cash / kpay / wave / bank):', 'bank') || 'bank';
    const nextPaid = toInt(entry.paidAmount) + payAmt;
    const settled = nextPaid >= toInt(entry.totalAmount);
    const ledgerKey = generateIdempotencyKey('CSET');

    const batch = writeBatch(db);
    batch.update(doc(db, 'shops', shop.id, 'credit_entries', entry.id), {
      paidAmount: nextPaid,
      status: settled ? 'settled' : 'partial',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'shops', shop.id, 'ledger_entries', ledgerKey), {
      date: getTodayStr(),
      branchId: entry.branchId || branchId,
      branchName: entry.branchName || activeBranch?.name || 'Main Branch',
      type: entry.type === 'payable' ? 'expense' : 'sale',
      direction: entry.type === 'payable' ? 'out' : 'in',
      amount: payAmt,
      cogsAmount: 0,
      paymentMethod: method,
      refId: entry.id,
      description: `${entry.type === 'payable' ? 'Supplier Paid' : 'Credit Collected'}: ${entry.partyName} (${entry.title})`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  };

  return (
    <div className="space-y-4 pb-20 lg:pb-4">
      <div className="bg-white rounded-2xl border border-ivory-300 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-bold text-plum-900 text-lg flex items-center gap-2">
            <Building2 className="w-5 h-5 text-rosegold-600" />
            Supplier နှင့် အကြွေးစာရင်း (AP / AR)
          </h2>
          <p className="text-xs text-slate-500">ကုန်သွင်းသူ ပေးရန်အကြွေးနှင့် လက်ကားဖောက်သည် ရရန်အကြွေး ထိန်းချုပ်မှု</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setSupModal(true)} className="px-3 py-2 rounded-xl bg-ivory-200 text-plum-900 text-xs font-semibold flex items-center gap-1">
            <Plus className="w-4 h-4" /> Supplier ထည့်
          </button>
          <button onClick={() => { setCrType(subTab === 'receivable' ? 'receivable' : 'payable'); setCreditModal(true); }} className="px-3.5 py-2 rounded-xl bg-plum-900 text-white text-xs font-semibold flex items-center gap-1">
            <Plus className="w-4 h-4" /> အကြွေးစာရင်းသွင်း
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="bg-white rounded-2xl border border-ivory-300 p-4 shadow-sm">
          <p className="text-xs text-slate-500 flex items-center gap-1"><ArrowUpRight className="w-3.5 h-3.5 text-red-600" /> Supplier ပေးရန်အကြွေး (AP)</p>
          <p className="text-xl font-bold text-red-600 mt-1">{formatMMK(totalPayable)}</p>
        </div>
        <div className="bg-white rounded-2xl border border-ivory-300 p-4 shadow-sm">
          <p className="text-xs text-slate-500 flex items-center gap-1"><ArrowDownLeft className="w-3.5 h-3.5 text-emerald-700" /> ဖောက်သည် ရရန်အကြွေး (AR)</p>
          <p className="text-xl font-bold text-emerald-700 mt-1">{formatMMK(totalReceivable)}</p>
        </div>
      </div>

      <div className="flex gap-2">
        {[
          { id: 'payable', label: 'ပေးရန်အကြွေး (Supplier AP)' },
          { id: 'receivable', label: 'ရရန်အကြွေး (Customer AR)' },
          { id: 'suppliers', label: `Supplier စာရင်း (${suppliers.length})` },
        ].map((t) => (
          <button key={t.id} onClick={() => setSubTab(t.id)} className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${subTab === t.id ? 'bg-plum-900 text-white' : 'bg-white border border-ivory-300 text-slate-700'}`}>
            {t.label}
          </button>
        ))}
      </div>

      {subTab === 'suppliers' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {suppliers.map((s) => (
            <div key={s.id} className="bg-white rounded-2xl border border-ivory-300 p-4 shadow-sm text-xs space-y-1">
              <div className="flex justify-between">
                <span className="font-bold text-plum-900 text-sm">{s.name}</span>
                <span className="px-2 py-0.5 rounded-full bg-ivory-200 text-plum-800 text-[10px] font-semibold">{s.origin}</span>
              </div>
              {s.phone && <p className="text-slate-600 flex items-center gap-1"><Phone className="w-3 h-3" /> {s.phone}</p>}
              {s.note && <p className="text-slate-500">{s.note}</p>}
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-ivory-300 p-4 shadow-sm space-y-2.5">
          {scopedCredits.filter((c) => c.type === subTab).length === 0 ? (
            <p className="text-center text-xs text-slate-400 py-8">အကြွေးမှတ်တမ်း မရှိသေးပါ။</p>
          ) : (
            scopedCredits.filter((c) => c.type === subTab).map((c) => {
              const rem = Math.max(0, toInt(c.totalAmount) - toInt(c.paidAmount));
              return (
                <div key={c.id} className="p-3.5 rounded-xl bg-ivory-100 border border-ivory-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="space-y-0.5">
                    <p className="font-bold text-plum-900">{c.partyName} {c.partyPhone ? `(${c.partyPhone})` : ''}</p>
                    <p className="text-slate-700">{c.title} • {c.branchName}</p>
                    <p className="text-slate-500">
                      စုစုပေါင်း: {formatMMK(c.totalAmount)} • ရှင်းပြီး: {formatMMK(c.paidAmount)} • ကျန်ငွေ: <strong className="text-red-600">{formatMMK(rem)}</strong>
                      {c.dueDate ? ` • Due: ${c.dueDate}` : ''}
                    </p>
                  </div>
                  {c.status !== 'settled' ? (
                    <button onClick={() => handleSettlePayment(c)} className="px-3.5 py-2 rounded-xl bg-plum-900 text-white font-semibold whitespace-nowrap">
                      ငွေရှင်းမှတ်တမ်းသွင်း
                    </button>
                  ) : (
                    <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold">ရှင်းပြီး (Settled)</span>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Add Supplier Modal */}
      {supModal && (
        <div className="fixed inset-0 z-50 bg-plum-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-3">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold text-plum-900">Supplier အသစ်ထည့်ရန်</h3>
              <button onClick={() => setSupModal(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handleAddSupplier} className="space-y-3 text-sm">
              <input required value={supName} onChange={(e) => setSupName(e.target.value)} placeholder="Supplier / Distributor အမည် *" className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              <input value={supPhone} onChange={(e) => setSupPhone(e.target.value)} placeholder="ဖုန်း / Viber" className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              <input value={supOrigin} onChange={(e) => setSupOrigin(e.target.value)} placeholder="တင်သွင်းရာနိုင်ငံ (ဥပမာ Korea / Japan / Thailand)" className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              <input value={supNote} onChange={(e) => setSupNote(e.target.value)} placeholder="မှတ်ချက်" className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              <button type="submit" className="w-full py-2.5 rounded-xl bg-plum-900 text-white font-semibold">သိမ်းမည်</button>
            </form>
          </div>
        </div>
      )}

      {/* Add Credit Entry Modal */}
      {creditModal && (
        <div className="fixed inset-0 z-50 bg-plum-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-3">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold text-plum-900">အကြွေးစာရင်း မှတ်တမ်းတင်ရန်</h3>
              <button onClick={() => setCreditModal(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handleAddCredit} className="space-y-3 text-sm">
              <select value={crType} onChange={(e) => setCrType(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl bg-white">
                <option value="payable">Supplier ပေးရန်အကြွေး (AP)</option>
                <option value="receivable">လက်ကားဖောက်သည် ရရန်အကြွေး (AR)</option>
              </select>
              <input required value={crPartyName} onChange={(e) => setCrPartyName(e.target.value)} placeholder="Supplier သို့မဟုတ် ဖောက်သည်အမည် *" className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              <input value={crPartyPhone} onChange={(e) => setCrPartyPhone(e.target.value)} placeholder="ဖုန်းနံပါတ်" className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              <input required value={crTitle} onChange={(e) => setCrTitle(e.target.value)} placeholder="ဘောင်ချာ / ကုန်ပစ္စည်းအကြောင်းအရာ *" className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              <div className="grid grid-cols-2 gap-2">
                <input required type="number" min={1} value={crTotal} onChange={(e) => setCrTotal(e.target.value)} placeholder="ပမာဏ (Ks)" className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
                <input type="date" value={crDueDate} onChange={(e) => setCrDueDate(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              </div>
              <button type="submit" className="w-full py-2.5 rounded-xl bg-plum-900 text-white font-semibold">သိမ်းဆည်းမည်</button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
