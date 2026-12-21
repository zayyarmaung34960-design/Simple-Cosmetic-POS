import React, { useEffect, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Settings,
  Shield,
  Download,
  Upload,
  RotateCcw,
  Save,
  KeyRound,
  Calendar,
  Sliders,
  Phone,
  X,
  GitBranch,
  Printer,
  ScanBarcode,
  Plus,
  Trash2,
} from 'lucide-react';
import { db } from '../firebase/firebase.js';
import { useAuth } from '../contexts/AuthContext.jsx';
import {
  DEFAULT_CUSTOMIZER,
  DEFAULT_MANAGER_PERMISSIONS,
  MANAGER_PERMISSION_LABELS,
  SUPPORT_CONTACT,
  WEEKDAYS,
} from '../config/constants.js';
import { formatDateTime, hashPin, toInt } from '../utils/formatters.js';
import { downloadJsonBackup } from '../utils/exportUtils.js';
import { logAuditEvent } from '../utils/audit.js';
import { runTestPrint } from '../utils/printerUtils.js';
import { normalizeBarcodeString, useHardwareBarcodeScanner } from '../utils/scannerUtils.js';

export default function SettingsAuditPage() {
  const { shop, branches, activeBranch, userProfile, customizer, globalConfig, isOwner, can } = useAuth();
  const [tab, setTab] = useState(isOwner ? 'branches' : 'general');

  // General & Schedule
  const [shopName, setShopName] = useState(shop?.shopName || '');
  const [phone, setPhone] = useState(shop?.phone || '');
  const [address, setAddress] = useState(shop?.address || '');
  const [cutoff, setCutoff] = useState(shop?.attendanceCutoffTime || '09:30');
  const [attendanceMode, setAttendanceMode] = useState(shop?.attendanceMode || 'daily');
  const [dailyReportMode, setDailyReportMode] = useState(shop?.dailyReportMode || 'manual');
  const [dailyReportTime, setDailyReportTime] = useState(shop?.dailyReportTime || '20:30');
  const [weeklyOffDays, setWeeklyOffDays] = useState(shop?.weeklyOffDays || []);
  const [holidayDates, setHolidayDates] = useState(shop?.holidayDates || []);
  const [newHolidayDate, setNewHolidayDate] = useState('');
  const [newPin, setNewPin] = useState('');

  // Manager Global & Per-Branch Permissions
  const [mgrPerms, setMgrPerms] = useState({ ...DEFAULT_MANAGER_PERMISSIONS, ...(shop?.managerPermissions || {}) });
  const [branchOverrides, setBranchOverrides] = useState(shop?.branchPermissionOverrides || {});
  const [permBranchScope, setPermBranchScope] = useState('GLOBAL');

  // New Branch Form
  const [brName, setBrName] = useState('');
  const [brCode, setBrCode] = useState('');
  const [brPhone, setBrPhone] = useState('');
  const [brAddress, setBrAddress] = useState('');
  const [brHeader, setBrHeader] = useState('');

  // Full Customizer Draft (100% Editable or Default-Ready)
  const [draftCustom, setDraftCustom] = useState(customizer);
  const [newListInputs, setNewListInputs] = useState({
    categories: '',
    brands: '',
    skinTypes: '',
    shades: '',
    volumes: '',
    payLabel: '',
    expLabel: '',
    unitLabel: '',
    unitMult: '1',
  });

  // Live Scanner Test Diagnostic
  const [lastScannedDiag, setLastScannedDiag] = useState('');

  // Audit & Soft-Deleted Bin
  const [auditLogs, setAuditLogs] = useState([]);
  const [deletedProducts, setDeletedProducts] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setShopName(shop?.shopName || '');
    setPhone(shop?.phone || '');
    setAddress(shop?.address || '');
    setCutoff(shop?.attendanceCutoffTime || '09:30');
    setAttendanceMode(shop?.attendanceMode || 'daily');
    setDailyReportMode(shop?.dailyReportMode || 'manual');
    setDailyReportTime(shop?.dailyReportTime || '20:30');
    setWeeklyOffDays(shop?.weeklyOffDays || []);
    setHolidayDates(shop?.holidayDates || []);
    setMgrPerms({ ...DEFAULT_MANAGER_PERMISSIONS, ...(shop?.managerPermissions || {}) });
    setBranchOverrides(shop?.branchPermissionOverrides || {});
    setDraftCustom(customizer);
  }, [shop, customizer]);

  useEffect(() => {
    if (!shop?.id || !isOwner) return;
    const u1 = onSnapshot(
      query(collection(db, 'shops', shop.id, 'audit_logs'), orderBy('timestamp', 'desc')),
      (snap) => setAuditLogs(snap.docs.map((d) => ({ id: d.id, ...d.data() })).slice(0, 80))
    );
    const u2 = onSnapshot(
      query(collection(db, 'shops', shop.id, 'products'), where('isDeleted', '==', true)),
      (snap) => setDeletedProducts(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    return () => { u1(); u2(); };
  }, [shop?.id, isOwner]);

  // Live Hardware Scanner Test Listener inside Hardware tab
  useHardwareBarcodeScanner({
    enabled: tab === 'hardware',
    speedMs: draftCustom.hardware?.scannerSpeedMs || 85,
    normalizeMyanmar: draftCustom.hardware?.scannerAutoNormalizeMyanmar !== false,
    onScan: (code) => setLastScannedDiag(`${code} (ဖတ်ချိန်: ${new Date().toLocaleTimeString()})`),
  });

  const handleAddBranch = async (e) => {
    e.preventDefault();
    const limit = toInt(shop?.maxBranches || 5);
    if (branches.length >= limit) {
      alert(`သင့် Plan တွင် ဆိုင်ခွဲ အများဆုံး (${limit}) ဆိုင်သာ ဖွင့်ခွင့်ရှိပါသည်။ ဆိုင်ခွဲထပ်တိုးရန် Ph/Viber (${SUPPORT_CONTACT.phone}) သို့ ဆက်သွယ်ပါ။`);
      return;
    }
    const cleanCode = brCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) || `B${branches.length + 1}`;
    await addDoc(collection(db, 'shops', shop.id, 'branches'), {
      name: brName.trim(),
      code: cleanCode,
      phone: brPhone.trim(),
      address: brAddress.trim(),
      receiptHeader: brHeader.trim() || `${shop.shopName} - ${brName.trim()}`,
      isMain: false,
      status: 'active',
      isDeleted: false,
      createdAt: serverTimestamp(),
    });
    await logAuditEvent({
      shopId: shop.id,
      userProfile,
      action: 'BRANCH_CREATE',
      targetCollection: 'branches',
      summary: `Created branch ${brName.trim()} (${cleanCode})`,
    });
    setBrName('');
    setBrCode('');
    setBrPhone('');
    setBrAddress('');
    setBrHeader('');
    alert('ဆိုင်ခွဲအသစ် ဖန်တီးပြီးပါပြီ။');
  };

  const handleToggleBranchStatus = async (b) => {
    if (b.isMain) return;
    const next = b.status === 'inactive' ? 'active' : 'inactive';
    await updateDoc(doc(db, 'shops', shop.id, 'branches', b.id), { status: next });
  };

  const savePermissions = async () => {
    setSaving(true);
    try {
      await updateDoc(doc(db, 'shops', shop.id), {
        managerPermissions: mgrPerms,
        branchPermissionOverrides: branchOverrides,
      });
      await logAuditEvent({
        shopId: shop.id,
        userProfile,
        action: 'PERMISSIONS_UPDATE',
        targetCollection: 'shops',
        targetId: shop.id,
        summary: 'Updated global & branch-scoped manager permissions',
      });
      alert('မန်နေဂျာ လုပ်ပိုင်ခွင့်များ သိမ်းဆည်းပြီးပါပြီ။');
    } finally {
      setSaving(false);
    }
  };

  const saveCustomizer = async (customObj = draftCustom) => {
    setSaving(true);
    try {
      await updateDoc(doc(db, 'shops', shop.id), {
        customizer: customObj,
        receiptFooter: customObj.receiptSettings?.footerText || '',
      });
      await logAuditEvent({
        shopId: shop.id,
        userProfile,
        action: 'CUSTOMIZER_UPDATE',
        targetCollection: 'shops',
        targetId: shop.id,
        summary: 'Updated shop customizer / hardware settings',
      });
      alert('စိတ်ကြိုက်ဆက်တင်များ သိမ်းဆည်းပြီးပါပြီ။');
    } finally {
      setSaving(false);
    }
  };

  const addStringListItem = (field) => {
    const val = (newListInputs[field] || '').trim();
    if (!val) return;
    const cur = draftCustom[field] || [];
    if (cur.includes(val)) return;
    setDraftCustom((prev) => ({ ...prev, [field]: [...cur, val] }));
    setNewListInputs((prev) => ({ ...prev, [field]: '' }));
  };

  const removeStringListItem = (field, val) => {
    setDraftCustom((prev) => ({ ...prev, [field]: (prev[field] || []).filter((x) => x !== val) }));
  };

  const addCustomPaymentMethod = () => {
    const label = newListInputs.payLabel.trim();
    if (!label) return;
    const id = label.toLowerCase().replace(/[^a-z0-9]/g, '') || `pay_${Date.now()}`;
    setDraftCustom((prev) => ({
      ...prev,
      paymentMethods: [...(prev.paymentMethods || []), { id, label, enabled: true }],
    }));
    setNewListInputs((prev) => ({ ...prev, payLabel: '' }));
  };

  const addCustomExpenseCategory = () => {
    const label = newListInputs.expLabel.trim();
    if (!label) return;
    const id = label.toLowerCase().replace(/[^a-z0-9]/g, '') || `exp_${Date.now()}`;
    setDraftCustom((prev) => ({
      ...prev,
      expenseCategories: [...(prev.expenseCategories || []), { id, label }],
    }));
    setNewListInputs((prev) => ({ ...prev, expLabel: '' }));
  };

  const addCustomUnit = () => {
    const label = newListInputs.unitLabel.trim();
    if (!label) return;
    const id = label.toLowerCase().replace(/[^a-z0-9]/g, '') || `unit_${Date.now()}`;
    setDraftCustom((prev) => ({
      ...prev,
      units: [...(prev.units || []), { id, label, multiplier: Math.max(1, toInt(newListInputs.unitMult || 1)) }],
    }));
    setNewListInputs((prev) => ({ ...prev, unitLabel: '', unitMult: '1' }));
  };

  const handleSaveGeneralAndHolidays = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (!isOwner) {
        await updateDoc(doc(db, 'shops', shop.id), { weeklyOffDays, holidayDates });
        alert('ဆိုင်ပိတ်ရက်များ သိမ်းဆည်းပြီးပါပြီ။');
        return;
      }
      const updates = {
        shopName: shopName.trim(),
        phone: phone.trim(),
        address: address.trim(),
        attendanceCutoffTime: cutoff,
        attendanceMode,
        dailyReportMode,
        dailyReportTime,
        weeklyOffDays,
        holidayDates,
      };
      if (newPin.trim()) {
        if (newPin.trim().length < 4) throw new Error('Security PIN သည် အနည်းဆုံး ၄ လုံး ရှိရမည်။');
        updates.securityPinHash = await hashPin(newPin.trim());
      }
      await updateDoc(doc(db, 'shops', shop.id), updates);
      setNewPin('');
      alert('ဆိုင်ဆက်တင်နှင့် ပိတ်ရက်များ သိမ်းဆည်းပြီးပါပြီ။');
    } catch (err) {
      alert(err?.message || 'သိမ်းဆည်းမရပါ။');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadBackup = async () => {
    const colNames = ['branches', 'products', 'sales', 'exchanges', 'customers', 'suppliers', 'credit_entries', 'pre_orders', 'stock_transfers', 'tester_writeoffs', 'expenses', 'ledger_entries', 'rate_versions', 'payroll', 'daily_reports', 'attendance_reports'];
    const dump = { exportedAt: new Date().toISOString(), shopCode: shop.shopCode, collections: {} };
    for (const c of colNames) {
      const snap = await getDocs(collection(db, 'shops', shop.id, c));
      dump.collections[c] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    }
    await downloadJsonBackup(dump, shop.shopCode);
  };

  const handleRestoreJson = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!window.confirm('Backup JSON ဖိုင်မှ ဒေတာများကို ပြန်သွင်းမည်လား?')) return;
    try {
      const parsed = JSON.parse(await file.text());
      const cols = parsed?.collections || {};
      let count = 0;
      for (const colName of ['branches', 'products', 'customers', 'suppliers', 'expenses']) {
        for (const item of cols[colName] || []) {
          const { id, ...rest } = item;
          if (!id) continue;
          await setDoc(doc(db, 'shops', shop.id, colName, id), rest, { merge: true });
          count++;
        }
      }
      alert(`Backup ပြန်သွင်းပြီးပါပြီ (${count} မှတ်တမ်း)။`);
    } catch (err) {
      alert('Backup JSON ဖိုင် မမှန်ကန်ပါ: ' + err.message);
    }
  };

  const activePermMap =
    permBranchScope === 'GLOBAL'
      ? mgrPerms
      : { ...mgrPerms, ...(branchOverrides[permBranchScope] || {}) };

  const togglePermKey = (key, checked) => {
    if (permBranchScope === 'GLOBAL') {
      setMgrPerms((prev) => ({ ...prev, [key]: checked }));
    } else {
      setBranchOverrides((prev) => ({
        ...prev,
        [permBranchScope]: { ...(prev[permBranchScope] || {}), [key]: checked },
      }));
    }
  };

  return (
    <div className="space-y-4 pb-20 lg:pb-4">
      <div className="bg-plum-950 text-white rounded-2xl p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <Phone className="w-4 h-4 text-rosegold-300" />
          <span>သက်တမ်းတိုးရန် / အကူအညီ (Ph / Viber): <strong className="text-rosegold-300 text-sm">{globalConfig.founderPhone || SUPPORT_CONTACT.phone}</strong></span>
        </div>
        <span className="font-mono text-slate-300">Shop Code: {shop?.shopCode}</span>
      </div>

      {/* Settings Sub-Navigation */}
      <div className="bg-white rounded-2xl border border-ivory-300 p-2.5 shadow-sm flex flex-wrap gap-1.5">
        {isOwner && (
          <>
            <button onClick={() => setTab('branches')} className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${tab === 'branches' ? 'bg-plum-900 text-white' : 'bg-ivory-100 text-slate-700'}`}>
              <GitBranch className="w-4 h-4" /> ဆိုင်ခွဲ & လုပ်ပိုင်ခွင့်
            </button>
            <button onClick={() => setTab('customizer')} className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${tab === 'customizer' ? 'bg-plum-900 text-white' : 'bg-ivory-100 text-slate-700'}`}>
              <Sliders className="w-4 h-4" /> Full Customizer
            </button>
            <button onClick={() => setTab('hardware')} className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${tab === 'hardware' ? 'bg-plum-900 text-white' : 'bg-ivory-100 text-slate-700'}`}>
              <Printer className="w-4 h-4" /> Printer & Scanner
            </button>
          </>
        )}
        <button onClick={() => setTab('general')} className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${tab === 'general' ? 'bg-plum-900 text-white' : 'bg-ivory-100 text-slate-700'}`}>
          <Calendar className="w-4 h-4" /> {isOwner ? 'ဆိုင်ဆက်တင် & ပိတ်ရက်' : 'ဆိုင်ပိတ်ရက်'}
        </button>
        {isOwner && (
          <button onClick={() => setTab('audit')} className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${tab === 'audit' ? 'bg-plum-900 text-white' : 'bg-ivory-100 text-slate-700'}`}>
            <Shield className="w-4 h-4" /> Backup & Audit
          </button>
        )}
      </div>

      {/* TAB 1: MULTI-BRANCH MANAGEMENT & BRANCH-SCOPED PERMISSIONS */}
      {tab === 'branches' && isOwner && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <form onSubmit={handleAddBranch} className="lg:col-span-5 bg-white rounded-2xl border border-ivory-300 p-4 shadow-sm space-y-3 h-fit">
              <h3 className="font-bold text-plum-900 text-sm flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-rosegold-600" /> ဆိုင်ခွဲအသစ် ထပ်မံဖွင့်ရန် ({branches.length}/{shop?.maxBranches || 5})
              </h3>
              <div className="grid grid-cols-3 gap-2">
                <input required value={brName} onChange={(e) => setBrName(e.target.value)} placeholder="ဆိုင်ခွဲအမည် (ဥပမာ - Mandalay)" className="col-span-2 px-3 py-2 border border-ivory-300 rounded-xl text-sm" />
                <input value={brCode} onChange={(e) => setBrCode(e.target.value.toUpperCase())} placeholder="Code (B2)" className="px-3 py-2 border border-ivory-300 rounded-xl text-sm font-mono uppercase" />
              </div>
              <input value={brPhone} onChange={(e) => setBrPhone(e.target.value)} placeholder="ဆိုင်ခွဲ ဖုန်းနံပါတ်" className="w-full px-3 py-2 border border-ivory-300 rounded-xl text-sm" />
              <input value={brAddress} onChange={(e) => setBrAddress(e.target.value)} placeholder="ဆိုင်ခွဲ လိပ်စာ" className="w-full px-3 py-2 border border-ivory-300 rounded-xl text-sm" />
              <input value={brHeader} onChange={(e) => setBrHeader(e.target.value)} placeholder="ဘောင်ချာခေါင်းစီးအမည် (Optional)" className="w-full px-3 py-2 border border-ivory-300 rounded-xl text-sm" />
              <button type="submit" className="w-full py-2.5 rounded-xl bg-plum-900 text-white text-sm font-semibold">ဆိုင်ခွဲအသစ် ထည့်မည်</button>
            </form>

            <div className="lg:col-span-7 bg-white rounded-2xl border border-ivory-300 p-4 shadow-sm space-y-2.5">
              <h3 className="font-bold text-plum-900 text-sm">လက်ရှိ ဆိုင်ခွဲများ ({branches.length})</h3>
              {branches.map((b) => (
                <div key={b.id} className="p-3 rounded-xl bg-ivory-100 border border-ivory-300 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-bold text-plum-900 text-sm">
                      {b.name} <span className="font-mono text-xs bg-white px-1.5 py-0.5 rounded border ml-1">{b.code}</span>
                      {b.isMain && <span className="ml-1.5 px-2 py-0.5 rounded-full bg-rosegold-200 text-plum-900 text-[10px]">ပင်မဆိုင်</span>}
                    </p>
                    <p className="text-slate-500 mt-0.5">{b.phone || '-'} • {b.address || 'လိပ်စာမဖြည့်ရသေး'}</p>
                  </div>
                  {!b.isMain && (
                    <button onClick={() => handleToggleBranchStatus(b)} className={`px-3 py-1.5 rounded-lg font-semibold ${b.status === 'inactive' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                      {b.status === 'inactive' ? 'ပြန်ဖွင့်' : 'ယာယီပိတ်'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Global & Per-Branch Manager Permission Matrix (14 Controls) */}
          <div className="bg-white rounded-2xl border border-ivory-300 p-5 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-plum-900 text-sm">ဆိုင်ခွဲအလိုက် မန်နေဂျာ လုပ်ပိုင်ခွင့်များ (14 Controls)</h3>
                <p className="text-xs text-slate-500">ဆိုင်အားလုံးအတွက် မူလသတ်မှတ်နိုင်သလို သီးသန့်ဆိုင်ခွဲတစ်ခုချင်းအလိုက်လည်း ခွဲခြားထိန်းချုပ်နိုင်သည်။</p>
              </div>
              <select value={permBranchScope} onChange={(e) => setPermBranchScope(e.target.value)} className="px-3 py-2 border border-ivory-300 rounded-xl bg-ivory-100 text-xs font-bold">
                <option value="GLOBAL">Global Default (ဆိုင်ခွဲအားလုံး မူလ)</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>Override: {b.name} ({b.code})</option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {Object.entries(MANAGER_PERMISSION_LABELS).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2 p-2.5 rounded-xl bg-ivory-100 border border-ivory-300 text-xs cursor-pointer">
                  <input type="checkbox" checked={Boolean(activePermMap[key])} onChange={(e) => togglePermKey(key, e.target.checked)} />
                  <span className="font-medium text-plum-900">{label}</span>
                </label>
              ))}
            </div>

            <button onClick={savePermissions} disabled={saving} className="px-5 py-2.5 rounded-xl bg-plum-900 text-white text-sm font-semibold flex items-center gap-2">
              <Save className="w-4 h-4" /> လုပ်ပိုင်ခွင့်များ သိမ်းဆည်းမည်
            </button>
          </div>
        </div>
      )}

      {/* TAB 2: 100% EDITABLE FULL CUSTOMIZER */}
      {tab === 'customizer' && isOwner && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-ivory-300 p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-plum-900 text-base">ဆိုင်စိတ်ကြိုက်ပြင်ဆင်ရန် (Full Customizer)</h3>
                <p className="text-xs text-slate-500">မပြင်ချင်ပါက မူလအတိုင်း တန်းသုံးနိုင်ပြီး၊ ပြင်လိုသမျှအားလုံးကို ဤနေရာတွင် အသစ်ထည့်/ပြင်/ဖျက်/ပိတ် နိုင်သည်။</p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm('မူလ Cosmetics Smart Defaults အတိုင်း ပြန်ထားမည်လား?')) {
                      setDraftCustom(DEFAULT_CUSTOMIZER);
                      saveCustomizer(DEFAULT_CUSTOMIZER);
                    }
                  }}
                  className="px-3 py-2 rounded-xl border border-ivory-300 text-xs font-semibold text-slate-700"
                >
                  Reset Defaults
                </button>
                <button type="button" onClick={() => saveCustomizer()} disabled={saving} className="px-4 py-2 rounded-xl bg-plum-900 text-white text-xs font-semibold flex items-center gap-1.5">
                  <Save className="w-4 h-4" /> အားလုံးသိမ်းမည်
                </button>
              </div>
            </div>

            {/* Optional Feature Module Toggles */}
            <div className="bg-ivory-100 rounded-xl p-3.5 border border-ivory-300 space-y-2">
              <p className="text-xs font-bold text-plum-900">အပိုစနစ်များ ဖွင့်/ပိတ် (Optional Modules)</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                {[
                  { key: 'preOrder', label: 'Pre-Order & စရံပေးစနစ်' },
                  { key: 'testerWriteOff', label: 'Tester / Sample / ပယ်ဖျက်' },
                  { key: 'vipSkinProfile', label: 'VIP Skin Profile & Allergies' },
                  { key: 'shiftCashDrawer', label: 'အဆိုင်းဖွင့်/ပိတ် ငွေကိုက်စစ်' },
                  { key: 'suppliersCredit', label: 'Supplier & အကြွေးစာရင်း (AP/AR)' },
                ].map((m) => (
                  <label key={m.key} className="flex items-center gap-2 bg-white p-2.5 rounded-lg border border-ivory-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftCustom.modules?.[m.key] !== false}
                      onChange={(e) => setDraftCustom((prev) => ({ ...prev, modules: { ...prev.modules, [m.key]: e.target.checked } }))}
                    />
                    <span className="font-medium">{m.label}</span>
                  </label>
                ))}
                <label className="flex items-center gap-2 bg-white p-2.5 rounded-lg border border-ivory-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draftCustom.securityPinEnabled !== false}
                    onChange={(e) => setDraftCustom((prev) => ({ ...prev, securityPinEnabled: e.target.checked }))}
                  />
                  <span className="font-medium">Stock Edit Security PIN ဖွင့်ထားမည်</span>
                </label>
              </div>
            </div>

            {/* Expiry, Low Stock & Repurchase Thresholds */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
              <div>
                <label className="font-semibold text-slate-600">Expiry အနီ (ရက်)</label>
                <input type="number" value={draftCustom.expiryAlertDays?.critical || 30} onChange={(e) => setDraftCustom((p) => ({ ...p, expiryAlertDays: { ...p.expiryAlertDays, critical: toInt(e.target.value) } }))} className="w-full px-2.5 py-2 border border-ivory-300 rounded-xl mt-1" />
              </div>
              <div>
                <label className="font-semibold text-slate-600">Expiry သတိပေး (ရက်)</label>
                <input type="number" value={draftCustom.expiryAlertDays?.warning || 60} onChange={(e) => setDraftCustom((p) => ({ ...p, expiryAlertDays: { ...p.expiryAlertDays, warning: toInt(e.target.value) } }))} className="w-full px-2.5 py-2 border border-ivory-300 rounded-xl mt-1" />
              </div>
              <div>
                <label className="font-semibold text-slate-600">Expiry ကြိုတင် (ရက်)</label>
                <input type="number" value={draftCustom.expiryAlertDays?.notice || 90} onChange={(e) => setDraftCustom((p) => ({ ...p, expiryAlertDays: { ...p.expiryAlertDays, notice: toInt(e.target.value) } }))} className="w-full px-2.5 py-2 border border-ivory-300 rounded-xl mt-1" />
              </div>
              <div>
                <label className="font-semibold text-slate-600">Low Stock Default</label>
                <input type="number" value={draftCustom.defaultLowStockThreshold || 3} onChange={(e) => setDraftCustom((p) => ({ ...p, defaultLowStockThreshold: toInt(e.target.value) }))} className="w-full px-2.5 py-2 border border-ivory-300 rounded-xl mt-1" />
              </div>
              <div>
                <label className="font-semibold text-slate-600">VIP ပြန်ဝယ်ရက်</label>
                <input type="number" value={draftCustom.repurchaseReminderDays || 45} onChange={(e) => setDraftCustom((p) => ({ ...p, repurchaseReminderDays: toInt(e.target.value) }))} className="w-full px-2.5 py-2 border border-ivory-300 rounded-xl mt-1" />
              </div>
            </div>

            {/* Receipt Customization */}
            <div className="bg-ivory-100 rounded-xl p-3.5 border border-ivory-300 space-y-2.5 text-xs">
              <p className="font-bold text-plum-900">ဘောင်ချာ စိတ်ကြိုက်ပြင်ဆင်မှု (Receipt Layout)</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input value={draftCustom.receiptSettings?.footerText || ''} onChange={(e) => setDraftCustom((p) => ({ ...p, receiptSettings: { ...p.receiptSettings, footerText: e.target.value } }))} placeholder="ဘောင်ချာအောက်ခြေ စာသား" className="px-3 py-2 border border-ivory-300 rounded-xl bg-white" />
                <input value={draftCustom.receiptSettings?.exchangePolicy || ''} onChange={(e) => setDraftCustom((p) => ({ ...p, receiptSettings: { ...p.receiptSettings, exchangePolicy: e.target.value } }))} placeholder="လဲလှယ်ခွင့် စည်းကမ်းစာသား" className="px-3 py-2 border border-ivory-300 rounded-xl bg-white" />
              </div>
              <div className="flex flex-wrap gap-4">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={draftCustom.receiptSettings?.showInvoiceBarcode !== false} onChange={(e) => setDraftCustom((p) => ({ ...p, receiptSettings: { ...p.receiptSettings, showInvoiceBarcode: e.target.checked } }))} />
                  ဘောင်ချာ Barcode ပြမည်
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={draftCustom.receiptSettings?.showBranchInfo !== false} onChange={(e) => setDraftCustom((p) => ({ ...p, receiptSettings: { ...p.receiptSettings, showBranchInfo: e.target.checked } }))} />
                  ဆိုင်ခွဲအမည် ပြမည်
                </label>
              </div>
            </div>

            {/* Editable String Lists (Categories, Brands, Skin Types, Shades, Volumes) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {[
                { field: 'categories', label: 'Categories (အမျိုးအစားများ)' },
                { field: 'brands', label: 'Brands (တံဆိပ်များ)' },
                { field: 'shades', label: 'Shades / Tones (အရောင်နံပါတ်များ)' },
                { field: 'volumes', label: 'Volumes / Sizes (ပမာဏများ)' },
                { field: 'skinTypes', label: 'Skin Types (အသားအရေအမျိုးအစား)' },
              ].map((cfg) => (
                <div key={cfg.field} className="p-3.5 rounded-xl bg-ivory-100 border border-ivory-300 space-y-2 text-xs">
                  <p className="font-bold text-plum-900">{cfg.label}</p>
                  <div className="flex gap-1.5">
                    <input
                      value={newListInputs[cfg.field]}
                      onChange={(e) => setNewListInputs((p) => ({ ...p, [cfg.field]: e.target.value }))}
                      placeholder="အသစ်ထည့်ရန် ရိုက်ပါ..."
                      className="flex-1 px-2.5 py-1.5 border border-ivory-300 rounded-lg bg-white"
                    />
                    <button type="button" onClick={() => addStringListItem(cfg.field)} className="px-3 py-1.5 rounded-lg bg-plum-900 text-white font-semibold">+ ထည့်</button>
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                    {(draftCustom[cfg.field] || []).map((item) => (
                      <span key={item} className="px-2 py-1 rounded-lg bg-white border border-ivory-300 flex items-center gap-1">
                        {item}
                        <button type="button" onClick={() => removeStringListItem(cfg.field, item)} className="text-slate-400 hover:text-red-600"><X className="w-3 h-3" /></button>
                      </span>
                    ))}
                  </div>
                </div>
              ))}

              {/* Payment Methods Customizer */}
              <div className="p-3.5 rounded-xl bg-ivory-100 border border-ivory-300 space-y-2 text-xs">
                <p className="font-bold text-plum-900">ငွေပေးချေနည်းလမ်းများ (Payment Methods)</p>
                <div className="flex gap-1.5">
                  <input value={newListInputs.payLabel} onChange={(e) => setNewListInputs((p) => ({ ...p, payLabel: e.target.value }))} placeholder="ဥပမာ - A+ Wallet / MPU" className="flex-1 px-2.5 py-1.5 border border-ivory-300 rounded-lg bg-white" />
                  <button type="button" onClick={addCustomPaymentMethod} className="px-3 py-1.5 rounded-lg bg-plum-900 text-white font-semibold">+ ထည့်</button>
                </div>
                <div className="space-y-1">
                  {(draftCustom.paymentMethods || []).map((m, idx) => (
                    <div key={m.id} className="flex items-center justify-between bg-white px-2.5 py-1.5 rounded-lg border border-ivory-300">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={m.enabled !== false}
                          onChange={(e) => {
                            const next = [...draftCustom.paymentMethods];
                            next[idx] = { ...next[idx], enabled: e.target.checked };
                            setDraftCustom((p) => ({ ...p, paymentMethods: next }));
                          }}
                        />
                        <span>{m.label}</span>
                      </label>
                      {m.id !== 'cash' && (
                        <button type="button" onClick={() => setDraftCustom((p) => ({ ...p, paymentMethods: p.paymentMethods.filter((_, i) => i !== idx) }))} className="text-red-500"><Trash2 className="w-3.5 h-3.5" /></button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Multi-Units Customizer */}
              <div className="p-3.5 rounded-xl bg-ivory-100 border border-ivory-300 space-y-2 text-xs">
                <p className="font-bold text-plum-900">ရောင်းချမှု Unit များ (ဘူး / ကတ် / ဒါဇင်)</p>
                <div className="flex gap-1.5">
                  <input value={newListInputs.unitLabel} onChange={(e) => setNewListInputs((p) => ({ ...p, unitLabel: e.target.value }))} placeholder="Unit အမည်" className="flex-1 px-2.5 py-1.5 border border-ivory-300 rounded-lg bg-white" />
                  <input type="number" min={1} value={newListInputs.unitMult} onChange={(e) => setNewListInputs((p) => ({ ...p, unitMult: e.target.value }))} placeholder="xQty" className="w-16 px-2 py-1.5 border border-ivory-300 rounded-lg bg-white" />
                  <button type="button" onClick={addCustomUnit} className="px-3 py-1.5 rounded-lg bg-plum-900 text-white font-semibold">+ ထည့်</button>
                </div>
                <div className="space-y-1">
                  {(draftCustom.units || []).map((u, idx) => (
                    <div key={u.id} className="flex items-center justify-between bg-white px-2.5 py-1.5 rounded-lg border border-ivory-300">
                      <span>{u.label} (x{u.multiplier})</span>
                      {idx > 0 && <button type="button" onClick={() => setDraftCustom((p) => ({ ...p, units: p.units.filter((_, i) => i !== idx) }))} className="text-red-500"><Trash2 className="w-3.5 h-3.5" /></button>}
                    </div>
                  ))}
                </div>
              </div>

              {/* Expense Categories Customizer */}
              <div className="p-3.5 rounded-xl bg-ivory-100 border border-ivory-300 space-y-2 text-xs">
                <p className="font-bold text-plum-900">အသုံးစရိတ် ခေါင်းစဉ်များ</p>
                <div className="flex gap-1.5">
                  <input value={newListInputs.expLabel} onChange={(e) => setNewListInputs((p) => ({ ...p, expLabel: e.target.value }))} placeholder="ခေါင်းစဉ်အသစ်..." className="flex-1 px-2.5 py-1.5 border border-ivory-300 rounded-lg bg-white" />
                  <button type="button" onClick={addCustomExpenseCategory} className="px-3 py-1.5 rounded-lg bg-plum-900 text-white font-semibold">+ ထည့်</button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(draftCustom.expenseCategories || []).map((c, idx) => (
                    <span key={c.id} className="px-2 py-1 rounded-lg bg-white border border-ivory-300 flex items-center gap-1">
                      {c.label}
                      <button type="button" onClick={() => setDraftCustom((p) => ({ ...p, expenseCategories: p.expenseCategories.filter((_, i) => i !== idx) }))} className="text-slate-400 hover:text-red-600"><X className="w-3 h-3" /></button>
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* VIP Levels Editor */}
            <div className="bg-ivory-100 rounded-xl p-3.5 border border-ivory-300 space-y-2 text-xs">
              <p className="font-bold text-plum-900">VIP အဆင့်နှင့် Auto Discount %</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {(draftCustom.vipLevels || []).map((lvl, idx) => (
                  <div key={lvl.id} className="bg-white p-2.5 rounded-lg border border-ivory-300 space-y-1.5">
                    <p className="font-bold text-plum-900">{lvl.label}</p>
                    <input type="number" value={lvl.minSpent} onChange={(e) => { const n = [...draftCustom.vipLevels]; n[idx] = { ...n[idx], minSpent: toInt(e.target.value) }; setDraftCustom((p) => ({ ...p, vipLevels: n })); }} placeholder="Min Ks" className="w-full px-2 py-1 border rounded" />
                    <div className="flex items-center gap-1">
                      <span className="text-[11px] text-slate-500">Discount %:</span>
                      <input type="number" min={0} max={50} value={lvl.discountPercent || 0} onChange={(e) => { const n = [...draftCustom.vipLevels]; n[idx] = { ...n[idx], discountPercent: toInt(e.target.value) }; setDraftCustom((p) => ({ ...p, vipLevels: n })); }} className="w-16 px-2 py-1 border rounded text-right font-bold" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: UNIVERSAL PRINTER & BARCODE SCANNER SETUP + DIAGNOSTICS */}
      {tab === 'hardware' && isOwner && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white rounded-2xl border border-ivory-300 p-5 shadow-sm space-y-3.5 text-xs">
            <h3 className="font-bold text-plum-900 text-base flex items-center gap-2">
              <Printer className="w-5 h-5 text-rosegold-600" /> Universal Printer Settings
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-slate-600 block mb-1">Default Printer Mode</label>
                <select value={draftCustom.hardware?.printerMode || 'rawbt'} onChange={(e) => setDraftCustom((p) => ({ ...p, hardware: { ...p.hardware, printerMode: e.target.value } }))} className="w-full px-3 py-2 border border-ivory-300 rounded-xl bg-white">
                  <option value="rawbt">RawBT (BT/USB/Wi-Fi Thermal)</option>
                  <option value="bluetooth">Direct BLE Thermal</option>
                  <option value="usb">Direct USB OTG (WebUSB)</option>
                  <option value="browser">Wi-Fi / AirPrint / A4-A5</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-600 block mb-1">Paper Width</label>
                <select value={draftCustom.hardware?.paperWidth || 58} onChange={(e) => setDraftCustom((p) => ({ ...p, hardware: { ...p.hardware, paperWidth: Number(e.target.value) } }))} className="w-full px-3 py-2 border border-ivory-300 rounded-xl bg-white">
                  <option value={58}>58mm Thermal Roll</option>
                  <option value={80}>80mm Thermal Roll</option>
                  <option value={148}>A5 Invoice (148mm)</option>
                  <option value={210}>A4 Invoice (210mm)</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-600 block mb-1">Print Darkness ({draftCustom.hardware?.printDarkness || 165})</label>
                <input type="range" min={120} max={210} value={draftCustom.hardware?.printDarkness || 165} onChange={(e) => setDraftCustom((p) => ({ ...p, hardware: { ...p.hardware, printDarkness: Number(e.target.value) } }))} className="w-full" />
              </div>
              <div>
                <label className="font-semibold text-slate-600 block mb-1">Copies (မိတ္တူ)</label>
                <select value={draftCustom.hardware?.receiptCopies || 1} onChange={(e) => setDraftCustom((p) => ({ ...p, hardware: { ...p.hardware, receiptCopies: Number(e.target.value) } }))} className="w-full px-3 py-2 border border-ivory-300 rounded-xl bg-white">
                  <option value={1}>1 Copy</option>
                  <option value={2}>2 Copies (ဆိုင်+ဖောက်သည်)</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-4 pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={draftCustom.hardware?.autoCut !== false} onChange={(e) => setDraftCustom((p) => ({ ...p, hardware: { ...p.hardware, autoCut: e.target.checked } }))} />
                Auto Paper Cut (GS V)
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={Boolean(draftCustom.hardware?.openCashDrawer)} onChange={(e) => setDraftCustom((p) => ({ ...p, hardware: { ...p.hardware, openCashDrawer: e.target.checked } }))} />
                Cash Drawer အံဆွဲ အလိုအလျောက်ဖွင့် (ESC p)
              </label>
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <button onClick={() => saveCustomizer()} className="px-4 py-2 rounded-xl bg-plum-900 text-white font-semibold">Printer Settings သိမ်းမည်</button>
              <button
                type="button"
                onClick={() => runTestPrint({ shop, branch: activeBranch, receiptSettings: draftCustom.receiptSettings, hardware: draftCustom.hardware }).catch((e) => alert(e.message))}
                className="px-4 py-2 rounded-xl bg-rosegold-100 text-plum-900 font-semibold"
              >
                Test Print စမ်းထုတ်မည်
              </button>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-ivory-300 p-5 shadow-sm space-y-3.5 text-xs">
            <h3 className="font-bold text-plum-900 text-base flex items-center gap-2">
              <ScanBarcode className="w-5 h-5 text-rosegold-600" /> Universal Barcode Scanner Calibration
            </h3>
            <div>
              <label className="font-semibold text-slate-600 block mb-1">Scanner Speed Threshold: {draftCustom.hardware?.scannerSpeedMs || 85} ms (Bluetooth နှေးပါက 130ms ထားပါ)</label>
              <input type="range" min={50} max={200} value={draftCustom.hardware?.scannerSpeedMs || 85} onChange={(e) => setDraftCustom((p) => ({ ...p, hardware: { ...p.hardware, scannerSpeedMs: Number(e.target.value) } }))} className="w-full" />
            </div>

            <div className="space-y-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={draftCustom.hardware?.scannerAutoNormalizeMyanmar !== false} onChange={(e) => setDraftCustom((p) => ({ ...p, hardware: { ...p.hardware, scannerAutoNormalizeMyanmar: e.target.checked } }))} />
                မြန်မာ Keyboard ဖွင့်ထားလျှင်လည်း Barcode အမှန်ဖြစ်အောင် Auto-Normalize လုပ်မည်
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={Boolean(draftCustom.hardware?.scannerContinuousMode)} onChange={(e) => setDraftCustom((p) => ({ ...p, hardware: { ...p.hardware, scannerContinuousMode: e.target.checked } }))} />
                Camera Continuous Scan Mode (တစ်ခုပြီးတစ်ခု ဆက်တိုက်ဖတ်)
              </label>
            </div>

            {/* Live Scanner Diagnostic Box */}
            <div className="p-3.5 rounded-xl bg-ivory-100 border border-ivory-300 space-y-2">
              <p className="font-bold text-plum-900">Scanner စမ်းသပ်ရန် (Diagnostics)</p>
              <p className="text-slate-600">USB / Bluetooth / 2.4G Scanner ဖြင့် Barcode တစ်ခုခု ပစ်ဖတ်ကြည့်ပါ — အောက်တွင် ချက်ချင်းပေါ်လာရမည်:</p>
              <div className="p-2.5 rounded-lg bg-white border border-ivory-300 font-mono text-emerald-700 font-bold min-h-[38px]">
                {lastScannedDiag || 'Waiting for barcode scan...'}
              </div>
              <input
                data-barcode-input="true"
                placeholder="သို့မဟုတ် ဤအကွက်ထဲ နှိပ်၍ စမ်းဖတ်ကြည့်ပါ..."
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    setLastScannedDiag(normalizeBarcodeString(e.target.value, true));
                    e.target.value = '';
                  }
                }}
                className="w-full px-3 py-1.5 border border-ivory-300 rounded-lg bg-white"
              />
            </div>

            <button onClick={() => saveCustomizer()} className="px-4 py-2 rounded-xl bg-plum-900 text-white font-semibold">Scanner Settings သိမ်းမည်</button>
          </div>
        </div>
      )}

      {/* TAB 4: GENERAL SETTINGS, SCHEDULES & HOLIDAYS */}
      {tab === 'general' && (
        <form onSubmit={handleSaveGeneralAndHolidays} className="bg-white rounded-2xl border border-ivory-300 p-5 shadow-sm space-y-4">
          <h3 className="font-bold text-plum-900 text-base flex items-center gap-2">
            <Settings className="w-5 h-5 text-rosegold-600" />
            {isOwner ? 'ဆိုင်ဆက်တင်၊ အချိန်ဇယားနှင့် ပိတ်ရက်များ' : 'ရုံးဖွင့်ရက် / ဆိုင်ပိတ်ရက် သတ်မှတ်ခြင်း'}
          </h3>

          {isOwner && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">ဆိုင်အမည်</label>
                <input required value={shopName} onChange={(e) => setShopName(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">ဆိုင်ဖုန်းနံပါတ်</label>
                <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1">ဆိုင်လိပ်စာ</label>
                <input value={address} onChange={(e) => setAddress(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">ဝန်ထမ်း တက်/ဆင်း စနစ်</label>
                <select value={attendanceMode} onChange={(e) => setAttendanceMode(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl bg-white">
                  <option value="daily">နေ့တိုင်း အသုံးပြုမည် (Daily)</option>
                  <option value="manual">Manual / အရေးကြီးနေ့မှသာ သုံးမည်</option>
                  <option value="off">ပိတ်ထားမည် (Off)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">တက်ချိန် Cut-off (HH:MM)</label>
                <input type="time" value={cutoff} onChange={(e) => setCutoff(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">မန်နေဂျာ နေ့စဉ်အရောင်းချုပ် တင်ပြမှု</label>
                <select value={dailyReportMode} onChange={(e) => setDailyReportMode(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl bg-white">
                  <option value="manual">Manual (လိုအပ်မှတင်)</option>
                  <option value="daily">နေ့တိုင်း တင်ရမည် (Daily)</option>
                  <option value="off">ပိတ်ထားမည် (Off)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">နေ့စဉ်စာရင်းတင်ချိန်</label>
                <input type="time" value={dailyReportTime} onChange={(e) => setDailyReportTime(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1 flex items-center gap-1">
                  <KeyRound className="w-3.5 h-3.5 text-rosegold-600" /> Stock Edit Security PIN အသစ် (မပြောင်းလိုပါက ဗလာထားပါ)
                </label>
                <input type="password" inputMode="numeric" value={newPin} onChange={(e) => setNewPin(e.target.value)} placeholder="မူလ PIN: 1234" className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              </div>
            </div>
          )}

          {can('canManageHolidays') && (
            <div className="space-y-3 pt-3 border-t border-ivory-200">
              <p className="text-xs font-bold text-plum-900">အပတ်စဉ် ပိတ်ရက်များ (Weekly Off Days)</p>
              <div className="flex flex-wrap gap-2">
                {WEEKDAYS.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setWeeklyOffDays((prev) => (prev.includes(d.id) ? prev.filter((x) => x !== d.id) : [...prev, d.id]))}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border ${
                      weeklyOffDays.includes(d.id) ? 'bg-red-600 text-white border-red-600' : 'bg-ivory-100 text-slate-700 border-ivory-300'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>

              <div className="space-y-2">
                <p className="text-xs font-bold text-plum-900">အထူးပိတ်ရက်များ (Custom Holiday Dates)</p>
                <div className="flex gap-2 max-w-sm">
                  <input type="date" value={newHolidayDate} onChange={(e) => setNewHolidayDate(e.target.value)} className="flex-1 px-3 py-2 border border-ivory-300 rounded-xl text-xs" />
                  <button type="button" onClick={() => { if (newHolidayDate && !holidayDates.includes(newHolidayDate)) { setHolidayDates([...holidayDates, newHolidayDate].sort()); setNewHolidayDate(''); } }} className="px-4 py-2 rounded-xl bg-plum-900 text-white text-xs font-bold">+ ထည့်</button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {holidayDates.map((dt) => (
                    <span key={dt} className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-mono font-bold flex items-center gap-1">
                      {dt}
                      <button type="button" onClick={() => setHolidayDates(holidayDates.filter((x) => x !== dt))}><X className="w-3 h-3" /></button>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}

          <button type="submit" disabled={saving} className="px-5 py-2.5 rounded-xl bg-plum-900 text-white font-semibold text-sm flex items-center gap-2">
            <Save className="w-4 h-4" /> {saving ? 'သိမ်းနေသည်...' : 'သိမ်းဆည်းမည်'}
          </button>
        </form>
      )}

      {/* TAB 5: BACKUP, RESTORE & AUDIT LOGS */}
      {tab === 'audit' && isOwner && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-ivory-300 p-5 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-plum-900 text-sm">Data Backup & Restore (JSON)</h3>
              <p className="text-xs text-slate-500">ဆိုင်ခွဲအားလုံး၏ ဒေတာကို Backup ဖိုင်အဖြစ် သိမ်းဆည်း/ပြန်သွင်းနိုင်သည်။</p>
            </div>
            <div className="flex gap-2">
              <button onClick={handleDownloadBackup} className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5">
                <Download className="w-4 h-4" /> Backup ထုတ်မည်
              </button>
              <label className="px-4 py-2 rounded-xl bg-ivory-200 text-plum-900 text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-4 h-4" /> Restore JSON
                <input type="file" accept=".json" onChange={handleRestoreJson} className="hidden" />
              </label>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-ivory-300 p-5 shadow-sm space-y-2.5">
            <h3 className="font-bold text-plum-900 text-sm">ဖျက်ထားသော ပစ္စည်းများ ပြန်ယူရန် ({deletedProducts.length})</h3>
            {deletedProducts.length === 0 ? (
              <p className="text-xs text-slate-400">ဖျက်ထားသော ပစ္စည်း မရှိပါ။</p>
            ) : (
              deletedProducts.map((p) => (
                <div key={p.id} className="p-3 rounded-xl bg-ivory-100 border border-ivory-300 flex items-center justify-between text-xs">
                  <span><strong>{p.name}</strong> ({p.brand} • {p.category})</span>
                  <button onClick={async () => { await updateDoc(doc(db, 'shops', shop.id, 'products', p.id), { isDeleted: false }); }} className="px-3 py-1.5 rounded-lg bg-plum-900 text-white font-semibold flex items-center gap-1">
                    <RotateCcw className="w-3.5 h-3.5" /> ပြန်ယူမည်
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="bg-white rounded-2xl border border-ivory-300 p-5 shadow-sm space-y-3">
            <h3 className="font-bold text-plum-900 text-sm flex items-center gap-2">
              <Shield className="w-4 h-4 text-rosegold-600" /> လုပ်ဆောင်ချက် မှတ်တမ်းများ (Audit Logs — ဖျက်၍မရ)
            </h3>
            <div className="space-y-1.5 max-h-80 overflow-y-auto">
              {auditLogs.map((log) => (
                <div key={log.id} className="p-2.5 rounded-xl bg-ivory-100 border border-ivory-300 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <div>
                    <span className="px-2 py-0.5 rounded bg-plum-100 text-plum-900 font-mono text-[10px] font-bold mr-2">{log.action}</span>
                    <span className="font-medium text-plum-900">{log.summary}</span>
                  </div>
                  <span className="text-[11px] text-slate-500">{log.actorName} ({log.actorRole}) • {formatDateTime(log.timestamp)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
