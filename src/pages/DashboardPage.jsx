import React, { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import {
  TrendingUp,
  ShoppingBag,
  AlertTriangle,
  Calendar,
  Phone,
  Award,
  ArrowRight,
  Clock,
  GitBranch,
  Truck,
  Users,
} from 'lucide-react';
import { db } from '../firebase/firebase.js';
import { useAuth } from '../contexts/AuthContext.jsx';
import { SUPPORT_CONTACT } from '../config/constants.js';
import {
  formatMMK,
  getExpiryStatus,
  getMonthStr,
  getTodayStr,
  toInt,
} from '../utils/formatters.js';

export default function DashboardPage({ onNavigate }) {
  const {
    shop,
    accessibleBranches,
    activeBranchId,
    activeBranch,
    isAllBranchesView,
    customizer,
    globalConfig,
    isOwner,
  } = useAuth();
  const [sales, setSales] = useState([]);
  const [products, setProducts] = useState([]);
  const [transfers, setTransfers] = useState([]);
  const [customers, setCustomers] = useState([]);
  const today = getTodayStr();
  const month = getMonthStr();

  useEffect(() => {
    if (!shop?.id) return;
    const u1 = onSnapshot(collection(db, 'shops', shop.id, 'sales'), (snap) =>
      setSales(snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((s) => !s.isDeleted))
    );
    const u2 = onSnapshot(
      query(collection(db, 'shops', shop.id, 'products'), where('isDeleted', '!=', true)),
      (snap) => setProducts(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    const u3 = onSnapshot(collection(db, 'shops', shop.id, 'stock_transfers'), (snap) =>
      setTransfers(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    const u4 = onSnapshot(
      query(collection(db, 'shops', shop.id, 'customers'), where('isDeleted', '!=', true)),
      (snap) => setCustomers(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    return () => { u1(); u2(); u3(); u4(); };
  }, [shop?.id]);

  const allowedIds = useMemo(() => new Set(accessibleBranches.map((b) => b.id)), [accessibleBranches]);

  const stats = useMemo(() => {
    const scopedSales = sales.filter((s) => {
      const bId = s.branchId || 'main';
      if (isAllBranchesView) return allowedIds.has(bId);
      return bId === activeBranch?.id;
    });

    const todaySales = scopedSales.filter((s) => s.saleDate === today);
    const monthSales = scopedSales.filter((s) => String(s.saleDate || '').startsWith(month));
    const todayTotal = todaySales.reduce((sum, s) => sum + toInt(s.grandTotal), 0);
    const monthTotal = monthSales.reduce((sum, s) => sum + toInt(s.grandTotal), 0);

    let lowStockCount = 0;
    let expiringSoonCount = 0;
    let expiredCount = 0;
    const branchIdsToCheck = isAllBranchesView ? Array.from(allowedIds) : [activeBranch?.id || 'main'];

    for (const p of products) {
      const th = toInt(p.lowStockThreshold || customizer.defaultLowStockThreshold || 3);
      for (const v of p.variants || []) {
        const qty = branchIdsToCheck.reduce(
          (sum, bId) => sum + toInt(v.branchStock?.[bId] ?? (bId === 'main' ? v.stockQty : 0)),
          0
        );
        if (qty <= th) lowStockCount++;
        if (qty > 0 && v.expiryDate) {
          const exp = getExpiryStatus(v.expiryDate, customizer.expiryAlertDays);
          if (exp.level === 'expired') expiredCount++;
          else if (exp.level === 'critical' || exp.level === 'warning' || exp.level === 'notice') expiringSoonCount++;
        }
      }
    }

    // Per-branch breakdown for All Branches view
    const branchBreakdown = accessibleBranches.map((b) => {
      const bToday = sales
        .filter((s) => (s.branchId || 'main') === b.id && s.saleDate === today)
        .reduce((sum, s) => sum + toInt(s.grandTotal), 0);
      const bMonth = sales
        .filter((s) => (s.branchId || 'main') === b.id && String(s.saleDate || '').startsWith(month))
        .reduce((sum, s) => sum + toInt(s.grandTotal), 0);
      return { id: b.id, name: b.name, today: bToday, month: bMonth };
    });

    const byStaff = {};
    for (const s of monthSales) {
      const key = s.cashierName || 'Staff';
      byStaff[key] = (byStaff[key] || 0) + toInt(s.grandTotal);
    }
    const topStaff = Object.entries(byStaff).sort((a, b) => b[1] - a[1])[0] || null;

    const pendingIncomingTransfers = transfers.filter(
      (t) => t.status === 'in_transit' && (isAllBranchesView ? allowedIds.has(t.toBranchId) : t.toBranchId === activeBranch?.id)
    ).length;

    const reminderDays = toInt(customizer.repurchaseReminderDays || 45);
    const repurchaseDueCount = customers.filter((c) => {
      const last = c.lastPurchaseAt?.toDate ? c.lastPurchaseAt.toDate() : null;
      if (!last) return false;
      const diffDays = Math.floor((Date.now() - last.getTime()) / 86400000);
      return diffDays >= reminderDays;
    }).length;

    return {
      todayTotal,
      todayCount: todaySales.length,
      monthTotal,
      lowStockCount,
      expiringSoonCount,
      expiredCount,
      topStaff,
      branchBreakdown,
      pendingIncomingTransfers,
      repurchaseDueCount,
    };
  }, [sales, products, transfers, customers, today, month, isAllBranchesView, allowedIds, activeBranch, accessibleBranches, customizer]);

  const dayOfWeek = new Date().getDay();
  const isHolidayToday =
    (shop?.weeklyOffDays || []).includes(dayOfWeek) ||
    (shop?.holidayDates || []).includes(today);

  return (
    <div className="space-y-4 pb-20 lg:pb-4">
      {isHolidayToday && (
        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold flex items-center gap-2">
          <Calendar className="w-4 h-4 shrink-0" />
          ယနေ့ ({today}) သည် ဆိုင်ပိတ်ရက် (Holiday / Off Day) အဖြစ် သတ်မှတ်ထားပါသည်။
        </div>
      )}

      {(stats.expiredCount > 0 || stats.pendingIncomingTransfers > 0) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {stats.expiredCount > 0 && (
            <button
              onClick={() => onNavigate('inventory')}
              className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-center justify-between text-left hover:bg-red-100/70"
            >
              <span className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                သက်တမ်းလွန် (Expired) ပစ္စည်း {stats.expiredCount} မျိုး တွေ့ရှိထားပါသည်
              </span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          )}
          {stats.pendingIncomingTransfers > 0 && (
            <button
              onClick={() => onNavigate('inventory')}
              className="p-3.5 rounded-2xl bg-rosegold-50 border border-rosegold-300 text-plum-900 text-xs font-semibold flex items-center justify-between text-left hover:bg-rosegold-100"
            >
              <span className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-rosegold-700 shrink-0" />
                ဆိုင်ခွဲမှ လွှဲပို့ထားသော စတော့ {stats.pendingIncomingTransfers} ခု လက်ခံစစ်ဆေးရန် ရှိသည်
              </span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          )}
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-plum-900 text-white rounded-2xl p-4 shadow-sm border border-rosegold-500/20">
          <p className="text-[11px] text-rosegold-200">
            ယနေ့ အရောင်း ({isAllBranchesView ? 'ဆိုင်ခွဲအားလုံး' : activeBranch?.name})
          </p>
          <p className="text-xl font-bold mt-1">{formatMMK(stats.todayTotal)}</p>
          <p className="text-[11px] text-slate-300 mt-1">ဘောင်ချာ {stats.todayCount} စောင်</p>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-ivory-300 shadow-sm">
          <p className="text-[11px] text-slate-500">ယခုလ စုစုပေါင်းအရောင်း</p>
          <p className="text-xl font-bold text-plum-900 mt-1">{formatMMK(stats.monthTotal)}</p>
          <p className="text-[11px] text-emerald-700 mt-1 flex items-center gap-1">
            <TrendingUp className="w-3 h-3" /> {month}
          </p>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-ivory-300 shadow-sm">
          <p className="text-[11px] text-slate-500 flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-amber-600" /> Expiry နီး / စတော့နည်း
          </p>
          <p className="text-base font-bold text-plum-900 mt-1">
            <span className="text-amber-700">{stats.expiringSoonCount}</span> Expiry •{' '}
            <span className="text-rosegold-700">{stats.lowStockCount}</span> Low
          </p>
          <button onClick={() => onNavigate('inventory')} className="text-[11px] text-plum-700 font-semibold mt-1 flex items-center gap-0.5 hover:underline">
            စတော့စစ်ဆေးမည် <ArrowRight className="w-3 h-3" />
          </button>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-ivory-300 shadow-sm">
          <p className="text-[11px] text-slate-500 flex items-center gap-1">
            <Award className="w-3.5 h-3.5 text-rosegold-600" /> လအတွင်း အရောင်းအကောင်းဆုံး
          </p>
          <p className="text-base font-bold text-plum-900 mt-1 truncate">{stats.topStaff ? stats.topStaff[0] : '-'}</p>
          <p className="text-[11px] text-emerald-700 font-semibold mt-0.5">{stats.topStaff ? formatMMK(stats.topStaff[1]) : '0 Ks'}</p>
        </div>
      </div>

      {/* Multi-Branch Comparison Card (visible when viewing All Branches and > 1 branch exists) */}
      {isAllBranchesView && accessibleBranches.length > 1 && (
        <div className="bg-white rounded-2xl border border-ivory-300 p-4 shadow-sm space-y-3">
          <h3 className="font-bold text-plum-900 text-sm flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-rosegold-600" />
            ဆိုင်ခွဲအလိုက် အရောင်းနှိုင်းယှဉ်ချက် ({month})
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {stats.branchBreakdown.map((b) => (
              <div key={b.id} className="p-3 rounded-xl bg-ivory-100 border border-ivory-300 flex items-center justify-between text-xs">
                <div>
                  <p className="font-bold text-plum-900">{b.name}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">ယနေ့: {formatMMK(b.today)}</p>
                </div>
                <div className="text-right">
                  <p className="font-bold text-emerald-700">{formatMMK(b.month)}</p>
                  <p className="text-[10px] text-slate-400">လချုပ်</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Quick Actions */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button onClick={() => onNavigate('pos')} className="p-4 rounded-2xl bg-plum-900 text-white font-semibold text-sm flex items-center justify-center gap-2 hover:bg-plum-800 shadow-sm">
          <ShoppingBag className="w-4 h-4 text-rosegold-300" /> ဘောင်ချာဖွင့်မည်
        </button>
        <button onClick={() => onNavigate('inventory')} className="p-4 rounded-2xl bg-white border border-ivory-300 text-plum-900 font-semibold text-sm hover:bg-ivory-50">
          စတော့ & ဆိုင်ခွဲလွှဲ
        </button>
        <button onClick={() => onNavigate('customers')} className="p-4 rounded-2xl bg-white border border-ivory-300 text-plum-900 font-semibold text-sm hover:bg-ivory-50 flex items-center justify-center gap-1.5">
          <Users className="w-4 h-4 text-rosegold-600" />
          VIP ({stats.repurchaseDueCount} ပြန်ဝယ်ရက်)
        </button>
        <button onClick={() => onNavigate('ledger')} className="p-4 rounded-2xl bg-white border border-ivory-300 text-plum-900 font-semibold text-sm hover:bg-ivory-50">
          နေ့စဉ်ချုပ် & Ledger
        </button>
      </div>

      {/* Renewal Contact Banner */}
      <div className="bg-rosegold-50 border border-rosegold-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-plum-900">
          <Phone className="w-4 h-4 text-rosegold-700 shrink-0" />
          <span>
            သက်တမ်းတိုးရန် / နည်းပညာအကူအညီ (Ph / Viber):{' '}
            <strong className="text-plum-950">{globalConfig.founderPhone || SUPPORT_CONTACT.phone}</strong>
          </span>
        </div>
        {isOwner && (
          <button onClick={() => onNavigate('settings')} className="text-rosegold-700 font-bold hover:underline text-left sm:text-right">
            ဆိုင်ခွဲ / စိတ်ကြိုက်ဆက်တင် ပြင်ရန် →
          </button>
        )}
      </div>
    </div>
  );
}
