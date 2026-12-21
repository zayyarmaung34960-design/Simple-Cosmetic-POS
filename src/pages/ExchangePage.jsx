import React, { useEffect, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { ArrowLeftRight, Search, Camera, CheckCircle } from 'lucide-react';
import { db } from '../firebase/firebase.js';
import { useAuth } from '../contexts/AuthContext.jsx';
import { formatDateTime, formatMMK, generateIdempotencyKey, getTodayStr, toInt } from '../utils/formatters.js';
import { logAuditEvent } from '../utils/audit.js';
import BarcodeScannerModal from '../components/BarcodeScannerModal.jsx';

export default function ExchangePage() {
  const { shop, activeBranch, userProfile, customizer, can, isCashier } = useAuth();
  const [sales, setSales] = useState([]);
  const [products, setProducts] = useState([]);
  const [exchanges, setExchanges] = useState([]);
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [selectedSale, setSelectedSale] = useState(null);
  const [returnItem, setReturnItem] = useState(null);
  const [sealedConfirmed, setSealedConfirmed] = useState(true);
  const [reason, setReason] = useState('');
  const [refundMethod, setRefundMethod] = useState('cash');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const branchId = activeBranch?.id || 'main';
  const canProcess = isCashier ? true : can('canProcessReturn');

  useEffect(() => {
    if (!shop?.id) return;
    const u1 = onSnapshot(
      query(collection(db, 'shops', shop.id, 'sales'), orderBy('createdAt', 'desc')),
      (snap) => setSales(snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((s) => !s.isDeleted))
    );
    const u2 = onSnapshot(
      query(collection(db, 'shops', shop.id, 'products'), where('isDeleted', '!=', true)),
      (snap) => setProducts(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    const u3 = onSnapshot(
      query(collection(db, 'shops', shop.id, 'exchanges'), orderBy('createdAt', 'desc')),
      (snap) => setExchanges(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    return () => { u1(); u2(); u3(); };
  }, [shop?.id]);

  const handleFindInvoice = (code) => {
    const clean = String(code || invoiceSearch).trim().toUpperCase();
    const found = sales.find((s) => String(s.invoiceNo || '').toUpperCase() === clean);
    if (!found) {
      alert(`ဘောင်ချာနံပါတ် "${clean}" ကို ရှာမတွေ့ပါ။`);
      return;
    }
    setSelectedSale(found);
    setReturnItem(found.items?.[0] || null);
    setSealedConfirmed(true);
  };

  const handleProcessReturn = async (e) => {
    e.preventDefault();
    if (!selectedSale || !returnItem || !canProcess) return;
    if (!sealedConfirmed) {
      alert('အလှကုန်စည်းကမ်းအရ ဖောက်မထားသော (Sealed) ပစ္စည်းဖြစ်ကြောင်း အတည်ပြုပေးပါ။');
      return;
    }

    setBusy(true);
    try {
      const exKey = generateIdempotencyKey('RET');
      const refundAmount = toInt(returnItem.lineTotal);
      const targetBranchId = selectedSale.branchId || branchId;
      const batch = writeBatch(db);

      const prod = products.find((p) => p.id === returnItem.productId);
      if (prod) {
        const updatedVariants = (prod.variants || []).map((v) => {
          if (v.sku !== returnItem.sku) return v;
          const bs = { ...(v.branchStock || { main: toInt(v.stockQty) }) };
          bs[targetBranchId] = toInt(bs[targetBranchId] || 0) + toInt(returnItem.baseQtyDeducted || returnItem.qty);
          const totalV = Object.values(bs).reduce((s, q) => s + toInt(q), 0);
          return { ...v, branchStock: bs, stockQty: totalV };
        });
        batch.update(doc(db, 'shops', shop.id, 'products', prod.id), {
          variants: updatedVariants,
          totalStock: updatedVariants.reduce((s, v) => s + toInt(v.stockQty), 0),
          updatedAt: serverTimestamp(),
        });
      }

      batch.set(doc(db, 'shops', shop.id, 'exchanges', exKey), {
        branchId: targetBranchId,
        branchName: selectedSale.branchName || activeBranch?.name || 'Main Branch',
        invoiceNo: selectedSale.invoiceNo,
        saleId: selectedSale.id,
        itemName: returnItem.name,
        shade: returnItem.shade || '',
        volume: returnItem.volume || '',
        qty: returnItem.qty,
        refundAmount,
        refundMethod,
        sealedVerified: true,
        reason: reason.trim(),
        processedByName: userProfile.displayName || userProfile.loginId,
        createdAt: serverTimestamp(),
      });

      batch.set(doc(db, 'shops', shop.id, 'ledger_entries', `${exKey}_L`), {
        date: getTodayStr(),
        branchId: targetBranchId,
        branchName: selectedSale.branchName || activeBranch?.name || 'Main Branch',
        type: 'refund',
        direction: 'out',
        amount: refundAmount,
        cogsAmount: 0,
        paymentMethod: refundMethod,
        refId: exKey,
        description: `Sealed Return (${selectedSale.invoiceNo}): ${returnItem.name}`,
        createdAt: serverTimestamp(),
      });

      await batch.commit();
      await logAuditEvent({
        shopId: shop.id,
        branchId: targetBranchId,
        branchName: selectedSale.branchName,
        userProfile,
        action: 'SEALED_RETURN',
        targetCollection: 'exchanges',
        targetId: exKey,
        summary: `Returned ${returnItem.name} from ${selectedSale.invoiceNo} (${formatMMK(refundAmount)})`,
      });

      setSelectedSale(null);
      setReturnItem(null);
      setReason('');
      setInvoiceSearch('');
      alert('Sealed ပစ္စည်း ပြန်လဲ/ငွေအမ်း ပြီးစီးပြီး စတော့နှင့် Ledger ချိန်ညှိပြီးပါပြီ။');
    } catch (err) {
      alert(err?.message || 'လုပ်ဆောင်မရပါ။');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 pb-20 lg:pb-4">
      <div className="bg-white rounded-2xl border border-ivory-300 p-4 shadow-sm space-y-3">
        <h2 className="font-bold text-plum-900 text-lg flex items-center gap-2">
          <ArrowLeftRight className="w-5 h-5 text-rosegold-600" />
          Sealed ပစ္စည်း လဲလှယ် / ငွေအမ်းခြင်း (Return & Exchange)
        </h2>

        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3.5" />
            <input
              value={invoiceSearch}
              onChange={(e) => setInvoiceSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleFindInvoice()}
              placeholder="ဘောင်ချာနံပါတ် ရိုက်ထည့်ပါ သို့မဟုတ် Scan ဖတ်ပါ..."
              className="w-full pl-9 pr-3 py-2.5 bg-ivory-100 border border-ivory-300 rounded-xl"
            />
          </div>
          <button onClick={() => handleFindInvoice()} className="px-4 py-2.5 rounded-xl bg-plum-900 text-white text-xs font-semibold">ရှာမည်</button>
          <button onClick={() => setScannerOpen(true)} className="px-3.5 py-2.5 rounded-xl bg-rosegold-600 text-white text-xs font-semibold flex items-center gap-1">
            <Camera className="w-4 h-4" /> Scan
          </button>
        </div>

        {selectedSale && (
          <form onSubmit={handleProcessReturn} className="p-4 rounded-xl bg-ivory-100 border border-ivory-300 space-y-3 text-xs">
            <div className="flex justify-between font-bold text-plum-900">
              <span>ဘောင်ချာ: {selectedSale.invoiceNo} ({selectedSale.branchName})</span>
              <span>{formatDateTime(selectedSale.createdAt)}</span>
            </div>

            <div className="space-y-1.5">
              <p className="font-semibold text-slate-600">ပြန်အမ်း/လဲလှယ်မည့် ပစ္စည်းရွေးပါ</p>
              {(selectedSale.items || []).map((item, i) => (
                <label key={i} className={`flex items-center justify-between p-2.5 rounded-lg border cursor-pointer ${returnItem?.sku === item.sku ? 'bg-white border-plum-900' : 'bg-white/60 border-ivory-300'}`}>
                  <span className="flex items-center gap-2">
                    <input type="radio" checked={returnItem?.sku === item.sku} onChange={() => setReturnItem(item)} />
                    <strong>{item.name}</strong> ({[item.shade, item.volume].filter(Boolean).join('/')}) x {item.qty}
                  </span>
                  <span className="font-bold">{formatMMK(item.lineTotal)}</span>
                </label>
              ))}
            </div>

            <label className="flex items-center gap-2 font-semibold text-emerald-800 cursor-pointer">
              <input type="checkbox" checked={sealedConfirmed} onChange={(e) => setSealedConfirmed(e.target.checked)} />
              <CheckCircle className="w-4 h-4" /> ဘူး/တံဆိပ် မဖောက်ရသေးသော (Sealed) ပစ္စည်းဖြစ်ကြောင်း စစ်ဆေးပြီး
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select value={refundMethod} onChange={(e) => setRefundMethod(e.target.value)} className="px-3 py-2 border border-ivory-300 rounded-xl bg-white">
                {(customizer.paymentMethods || []).filter((m) => m.enabled !== false).map((m) => (
                  <option key={m.id} value={m.id}>{m.label}</option>
                ))}
              </select>
              <input required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="လဲလှယ်/ပြန်အမ်းရသည့် အကြောင်းရင်း *" className="px-3 py-2 border border-ivory-300 rounded-xl bg-white" />
            </div>

            <button type="submit" disabled={busy || !canProcess} className="w-full py-2.5 rounded-xl bg-plum-900 text-white font-bold text-sm disabled:opacity-40">
              {busy ? 'လုပ်ဆောင်နေသည်...' : `ငွေအမ်း / စတော့ပြန်သွင်းမည် (${formatMMK(returnItem?.lineTotal || 0)})`}
            </button>
          </form>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-ivory-300 p-4 shadow-sm space-y-2.5">
        <h3 className="font-bold text-plum-900 text-sm">လဲလှယ် / ပြန်အမ်း မှတ်တမ်းများ ({exchanges.length})</h3>
        {exchanges.slice(0, 30).map((ex) => (
          <div key={ex.id} className="p-3 rounded-xl bg-ivory-100 border border-ivory-300 text-xs flex flex-wrap justify-between gap-2">
            <div>
              <p className="font-bold text-plum-900">{ex.invoiceNo} • {ex.itemName} ({[ex.shade, ex.volume].filter(Boolean).join('/')}) x {ex.qty}</p>
              <p className="text-slate-500 mt-0.5">{ex.branchName} • {ex.reason} • {ex.processedByName} • {formatDateTime(ex.createdAt)}</p>
            </div>
            <span className="font-bold text-red-600">-{formatMMK(ex.refundAmount)} ({ex.refundMethod})</span>
          </div>
        ))}
      </div>

      <BarcodeScannerModal open={scannerOpen} onScan={(code) => { setInvoiceSearch(code); handleFindInvoice(code); }} onClose={() => setScannerOpen(false)} />
    </div>
  );
}
