import React, { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  Crown,
  Plus,
  RefreshCw,
  Ban,
  CheckCircle,
  Trash2,
  Phone,
  LogOut,
  Store,
  Calendar,
  Save,
  X,
  RotateCcw,
  AlertTriangle,
  GitBranch,
} from 'lucide-react';
import { db, buildInternalEmail, createAccountWithSecondaryAuth, sanitizeLoginId } from '../firebase/firebase.js';
import { useAuth } from '../contexts/AuthContext.jsx';
import {
  DEFAULT_CUSTOMIZER,
  DEFAULT_MANAGER_PERMISSIONS,
  SUPPORT_CONTACT,
} from '../config/constants.js';
import { formatDateShort, hashPin, toInt } from '../utils/formatters.js';

export default function FounderPanel() {
  const { userProfile, globalConfig, logout } = useAuth();
  const [shops, setShops] = useState([]);
  const [loading, setLoading] = useState(true);
  const [viewTab, setViewTab] = useState('active');
  const [showCreate, setShowCreate] = useState(false);
  const [showConfig, setShowConfig] = useState(false);
  const [permDeleteTarget, setPermDeleteTarget] = useState(null);
  const [permDeleteConfirmText, setPermDeleteConfirmText] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Create shop form
  const [shopName, setShopName] = useState('');
  const [shopCode, setShopCode] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [maxBranches, setMaxBranches] = useState('5');
  const [ownerAuthType, setOwnerAuthType] = useState('id');
  const [ownerLoginId, setOwnerLoginId] = useState('owner');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [ownerGoogleEmail, setOwnerGoogleEmail] = useState('');
  const [planType, setPlanType] = useState('monthly');
  const [durationDays, setDurationDays] = useState(30);

  // Global config form
  const [cfgName, setCfgName] = useState(globalConfig.founderName || SUPPORT_CONTACT.name);
  const [cfgPhone, setCfgPhone] = useState(globalConfig.founderPhone || SUPPORT_CONTACT.phone);
  const [cfgViber, setCfgViber] = useState(globalConfig.founderViber || SUPPORT_CONTACT.viber);

  useEffect(() => {
    setCfgName(globalConfig.founderName || SUPPORT_CONTACT.name);
    setCfgPhone(globalConfig.founderPhone || SUPPORT_CONTACT.phone);
    setCfgViber(globalConfig.founderViber || SUPPORT_CONTACT.viber);
  }, [globalConfig]);

  useEffect(() => {
    const q = query(collection(db, 'shops'), orderBy('createdAt', 'desc'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setShops(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setLoading(false);
      },
      (err) => {
        console.error('Shops load error:', err);
        setError('ဆိုင်စာရင်း ဖတ်ယူရာတွင် အမှားဖြစ်ပွားပါသည်။');
        setLoading(false);
      }
    );
    return () => unsub();
  }, []);

  const flash = (msg) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 4500);
  };

  const handleSaveGlobalConfig = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await setDoc(
        doc(db, 'system_config', 'global'),
        {
          founderName: cfgName.trim(),
          founderPhone: cfgPhone.trim(),
          founderViber: cfgViber.trim(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      setShowConfig(false);
      flash('ဆက်သွယ်ရန် အချက်အလက် သိမ်းဆည်းပြီးပါပြီ။');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateShop = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const cleanCode = shopCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (cleanCode.length < 3) {
        throw new Error('Shop Code သည် အင်္ဂလိပ်အက္ခရာ/ဂဏန်း အနည်းဆုံး ၃ လုံး ရှိရမည် (ဥပမာ CS001)။');
      }

      const duplicateCode = shops.find((s) => !s.isDeleted && s.shopCode === cleanCode);
      if (duplicateCode) {
        throw new Error(`Shop Code "${cleanCode}" ရှိပြီးသား ဖြစ်နေပါသည်။ အခြားကုဒ် ရွေးပါ။`);
      }

      const shopRef = doc(collection(db, 'shops'));
      const shopId = shopRef.id;
      const expiry = new Date(Date.now() + Number(durationDays || 30) * 86400 * 1000);
      const defaultPinHash = await hashPin('1234');

      let ownerUid = null;
      let ownerEmail = '';

      if (ownerAuthType === 'id') {
        const cleanLoginId = sanitizeLoginId(ownerLoginId);
        ownerEmail = buildInternalEmail(cleanLoginId, cleanCode);
        const created = await createAccountWithSecondaryAuth(ownerEmail, ownerPassword);
        ownerUid = created.uid;

        await setDoc(doc(db, 'users', ownerUid), {
          uid: ownerUid,
          role: 'owner',
          shopId,
          shopCode: cleanCode,
          assignedBranchIds: ['ALL'],
          loginId: cleanLoginId,
          email: ownerEmail,
          displayName: ownerName.trim() || shopName.trim(),
          status: 'active',
          isDeleted: false,
          createdAt: serverTimestamp(),
        });
      } else {
        ownerEmail = ownerGoogleEmail.trim().toLowerCase();
        if (!ownerEmail.includes('@')) {
          throw new Error('Google Gmail လိပ်စာ အမှန်ထည့်ပါ။');
        }
        await setDoc(doc(db, 'owner_invites', ownerEmail), {
          shopId,
          shopCode: cleanCode,
          ownerName: ownerName.trim() || shopName.trim(),
          status: 'pending',
          createdAt: serverTimestamp(),
          claimedUid: null,
        });
      }

      await setDoc(shopRef, {
        shopName: shopName.trim(),
        shopCode: cleanCode,
        phone: ownerPhone.trim(),
        address: '',
        ownerName: ownerName.trim() || shopName.trim(),
        ownerUid,
        ownerEmail,
        ownerAuthType,
        maxBranches: Math.max(1, toInt(maxBranches || 5)),
        planType,
        expiryDate: Timestamp.fromDate(expiry),
        status: 'active',
        isDeleted: false,
        securityPinHash: defaultPinHash,
        attendanceCutoffTime: '09:30',
        attendanceMode: 'daily',
        dailyReportMode: 'manual',
        dailyReportTime: '20:30',
        weeklyOffDays: [],
        holidayDates: [],
        managerPermissions: DEFAULT_MANAGER_PERMISSIONS,
        branchPermissionOverrides: {},
        customizer: DEFAULT_CUSTOMIZER,
        receiptFooter: DEFAULT_CUSTOMIZER.receiptSettings.footerText,
        createdAt: serverTimestamp(),
      });

      // Initialize default Main Branch
      await setDoc(doc(db, 'shops', shopId, 'branches', 'main'), {
        name: 'Main Branch (ပင်မဆိုင်)',
        code: 'M',
        phone: ownerPhone.trim(),
        address: '',
        receiptHeader: shopName.trim(),
        isMain: true,
        status: 'active',
        isDeleted: false,
        createdAt: serverTimestamp(),
      });

      setShowCreate(false);
      setShopName('');
      setShopCode('');
      setOwnerName('');
      setOwnerPhone('');
      setMaxBranches('5');
      setOwnerPassword('');
      setOwnerGoogleEmail('');
      flash(`ဆိုင်အသစ် "${shopName.trim()}" (${cleanCode}) ဖန်တီးပြီးပါပြီ (မူလ Stock PIN: 1234)။`);
    } catch (err) {
      console.error('Create shop error:', err);
      setError(err.message || 'ဆိုင်အသစ် ဖန်တီးရာတွင် အမှားဖြစ်ပွားပါသည်။');
    } finally {
      setBusy(false);
    }
  };

  const handleRenew = async (shopItem, days, newPlan) => {
    if (!window.confirm(`${shopItem.shopName} ကို နောက်ထပ် ${days} ရက် သက်တမ်းတိုးမည်လား?`)) return;
    setBusy(true);
    try {
      const currentExpiry = shopItem.expiryDate?.toDate ? shopItem.expiryDate.toDate() : new Date();
      const baseTime = Math.max(Date.now(), currentExpiry.getTime());
      const nextExpiry = new Date(baseTime + days * 86400 * 1000);
      await updateDoc(doc(db, 'shops', shopItem.id), {
        expiryDate: Timestamp.fromDate(nextExpiry),
        planType: newPlan,
        status: 'active',
        isDeleted: false,
      });
      flash(`${shopItem.shopName} သက်တမ်းတိုးပြီးပါပြီ။`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateMaxBranches = async (shopItem) => {
    const val = window.prompt(
      `${shopItem.shopName} အတွက် ခွင့်ပြုမည့် ဆိုင်ခွဲအရေအတွက် (Max Branches) ထည့်ပါ:`,
      String(shopItem.maxBranches || 5)
    );
    if (!val) return;
    const num = Math.max(1, toInt(val));
    await updateDoc(doc(db, 'shops', shopItem.id), { maxBranches: num });
    flash(`${shopItem.shopName} ဆိုင်ခွဲကန့်သတ်ချက် (${num} ဆိုင်) ပြောင်းလဲပြီးပါပြီ။`);
  };

  const handleToggleSuspend = async (shopItem) => {
    const nextStatus = shopItem.status === 'suspended' ? 'active' : 'suspended';
    const label = nextStatus === 'suspended' ? 'ယာယီပိတ် (Suspend)' : 'ပြန်ဖွင့် (Activate)';
    if (!window.confirm(`${shopItem.shopName} ကို ${label} ပြုလုပ်မည်လား?`)) return;
    setBusy(true);
    try {
      await updateDoc(doc(db, 'shops', shopItem.id), { status: nextStatus });
      flash(`${shopItem.shopName} အခြေအနေ ပြောင်းလဲပြီးပါပြီ။`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleMoveToRecycleBin = async (shopItem) => {
    if (!window.confirm(`"${shopItem.shopName}" (${shopItem.shopCode}) ကို Recycle Bin ထဲသို့ ရွှေ့မည်လား? (နောက်မှ ပြန်ယူနိုင်သည်)`)) return;
    setBusy(true);
    try {
      await updateDoc(doc(db, 'shops', shopItem.id), {
        status: 'deleted',
        isDeleted: true,
        deletedAt: serverTimestamp(),
      });
      if (shopItem.ownerUid) {
        await updateDoc(doc(db, 'users', shopItem.ownerUid), {
          status: 'disabled',
          isDeleted: true,
        }).catch(() => {});
      }
      flash(`"${shopItem.shopName}" ကို Recycle Bin ထဲသို့ ရွှေ့ပြီးပါပြီ။`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreShop = async (shopItem) => {
    if (!window.confirm(`"${shopItem.shopName}" (${shopItem.shopCode}) ကို Recycle Bin မှ ပြန်ယူမည်လား?`)) return;
    setBusy(true);
    try {
      await updateDoc(doc(db, 'shops', shopItem.id), {
        status: 'active',
        isDeleted: false,
        deletedAt: null,
      });
      if (shopItem.ownerUid) {
        await updateDoc(doc(db, 'users', shopItem.ownerUid), {
          status: 'active',
          isDeleted: false,
        }).catch(() => {});
      }
      flash(`"${shopItem.shopName}" ကို ပြန်လည်ဖွင့်လှစ်ပြီးပါပြီ။`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handlePermanentDelete = async (e) => {
    e.preventDefault();
    if (!permDeleteTarget) return;
    if (permDeleteConfirmText.trim().toUpperCase() !== permDeleteTarget.shopCode) {
      alert(`အတည်ပြုရန် Shop Code (${permDeleteTarget.shopCode}) ကို အတိအကျ ရိုက်ထည့်ပါ။`);
      return;
    }
    setBusy(true);
    try {
      await deleteDoc(doc(db, 'shops', permDeleteTarget.id));
      if (permDeleteTarget.ownerUid) {
        await deleteDoc(doc(db, 'users', permDeleteTarget.ownerUid)).catch(() => {});
      }
      flash(`"${permDeleteTarget.shopName}" (${permDeleteTarget.shopCode}) ကို စနစ်မှ အပြီးတိုင် ဖျက်သိမ်းပြီးပါပြီ။`);
      setPermDeleteTarget(null);
      setPermDeleteConfirmText('');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const activeShops = shops.filter((s) => !s.isDeleted);
  const deletedShops = shops.filter((s) => s.isDeleted);
  const expiredCount = activeShops.filter((s) => {
    const exp = s.expiryDate?.toDate ? s.expiryDate.toDate() : null;
    return exp && exp.getTime() < Date.now();
  }).length;

  return (
    <div className="min-h-screen bg-ivory-100">
      <header className="bg-plum-950 text-white px-4 py-4 shadow-sm sticky top-0 z-30 safe-top border-b border-rosegold-500/20">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-plum-800 border border-rosegold-400/50 flex items-center justify-center text-rosegold-300 shrink-0">
              <Crown className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="font-bold text-base sm:text-lg leading-tight truncate">Founder Control Panel</h1>
              <p className="text-xs text-rosegold-200 truncate">Simple Cosmetics POS • {userProfile?.email}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setShowConfig(true)}
              className="px-3 py-2 rounded-xl bg-plum-800 hover:bg-plum-700 text-xs font-medium flex items-center gap-1.5"
            >
              <Phone className="w-4 h-4 text-rosegold-300" />
              <span className="hidden sm:inline">Contact</span>
            </button>
            <button
              onClick={logout}
              className="px-3 py-2 rounded-xl bg-red-600/20 hover:bg-red-600/30 text-red-200 text-xs font-medium flex items-center gap-1.5"
            >
              <LogOut className="w-4 h-4" />
              <span>ထွက်မည်</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto p-4 space-y-4">
        {notice && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-medium">
            {notice}
          </div>
        )}
        {error && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm font-medium">
            {error}
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-white rounded-2xl p-4 border border-ivory-300 shadow-sm">
            <p className="text-xs text-slate-500">Active ဆိုင်များ</p>
            <p className="text-2xl font-bold text-emerald-700 mt-1">
              {Math.max(0, activeShops.filter((s) => s.status === 'active').length - expiredCount)}
            </p>
          </div>
          <div className="bg-white rounded-2xl p-4 border border-ivory-300 shadow-sm">
            <p className="text-xs text-slate-500">သက်တမ်းကုန်ဆိုင်</p>
            <p className="text-2xl font-bold text-amber-600 mt-1">{expiredCount}</p>
          </div>
          <div className="bg-white rounded-2xl p-4 border border-ivory-300 shadow-sm">
            <p className="text-xs text-slate-500">Recycle Bin</p>
            <p className="text-2xl font-bold text-red-600 mt-1">{deletedShops.length}</p>
          </div>
          <div className="bg-white rounded-2xl p-3 border border-ivory-300 shadow-sm flex items-center justify-center">
            <button
              onClick={() => setShowCreate(true)}
              className="w-full h-full min-h-[52px] rounded-xl bg-plum-900 text-white font-semibold text-sm flex items-center justify-center gap-2 hover:bg-plum-800"
            >
              <Plus className="w-5 h-5" />
              ဆိုင်အသစ် ဖွင့်မည်
            </button>
          </div>
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => setViewTab('active')}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
              viewTab === 'active' ? 'bg-plum-900 text-white' : 'bg-white text-slate-600 border border-ivory-300'
            }`}
          >
            <Store className="w-4 h-4" /> ဆိုင်အကောင့်များ ({activeShops.length})
          </button>
          <button
            onClick={() => setViewTab('recycle')}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
              viewTab === 'recycle' ? 'bg-red-600 text-white' : 'bg-white text-red-600 border border-red-200'
            }`}
          >
            <Trash2 className="w-4 h-4" /> Recycle Bin ({deletedShops.length})
          </button>
        </div>

        <div className="bg-white rounded-2xl border border-ivory-300 shadow-sm overflow-hidden">
          {loading ? (
            <div className="p-8 text-center text-slate-500 text-sm">ဒေတာ ဖတ်နေပါသည်...</div>
          ) : viewTab === 'active' ? (
            activeShops.length === 0 ? (
              <div className="p-10 text-center text-slate-500 space-y-2">
                <p className="font-medium">ဆိုင်အကောင့် မရှိသေးပါ။</p>
                <p className="text-xs">"ဆိုင်အသစ် ဖွင့်မည်" ခလုတ်ကို နှိပ်၍ စတင်ဖန်တီးပါ။</p>
              </div>
            ) : (
              <div className="divide-y divide-ivory-200">
                {activeShops.map((s) => {
                  const expDate = s.expiryDate?.toDate ? s.expiryDate.toDate() : null;
                  const isExpired = expDate ? expDate.getTime() < Date.now() : false;
                  const daysLeft = expDate ? Math.ceil((expDate.getTime() - Date.now()) / 86400000) : 0;

                  return (
                    <div key={s.id} className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-ivory-50">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-plum-900 text-base">{s.shopName}</span>
                          <span className="px-2 py-0.5 text-xs font-mono font-bold bg-plum-100 text-plum-800 rounded-md">
                            {s.shopCode}
                          </span>
                          <span className="px-2 py-0.5 text-[11px] font-semibold bg-ivory-200 text-plum-800 rounded-md flex items-center gap-1">
                            <GitBranch className="w-3 h-3" /> Max {s.maxBranches || 5} ဆိုင်ခွဲ
                          </span>
                          {s.status === 'suspended' ? (
                            <span className="px-2 py-0.5 text-xs font-semibold bg-red-100 text-red-700 rounded-full">Suspended</span>
                          ) : isExpired ? (
                            <span className="px-2 py-0.5 text-xs font-semibold bg-amber-100 text-amber-800 rounded-full">သက်တမ်းကုန်</span>
                          ) : (
                            <span className="px-2 py-0.5 text-xs font-semibold bg-emerald-100 text-emerald-700 rounded-full">
                              Active ({daysLeft} ရက်ကျန်)
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600">
                          ပိုင်ရှင်: <strong>{s.ownerName}</strong> • {s.ownerEmail} {s.phone ? `• ${s.phone}` : ''}
                        </p>
                        <p className="text-xs text-slate-500 flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" />
                          သက်တမ်းကုန်ရက်: {formatDateShort(s.expiryDate)} ({s.planType === 'yearly' ? '၁ နှစ်စာ' : '၁ လစာ'})
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button disabled={busy} onClick={() => handleRenew(s, 30, 'monthly')} className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 flex items-center gap-1">
                          <RefreshCw className="w-3.5 h-3.5" /> +၁ လ
                        </button>
                        <button disabled={busy} onClick={() => handleRenew(s, 365, 'yearly')} className="px-3 py-1.5 rounded-lg bg-plum-800 text-white text-xs font-semibold hover:bg-plum-900 flex items-center gap-1">
                          <RefreshCw className="w-3.5 h-3.5" /> +၁ နှစ်
                        </button>
                        <button disabled={busy} onClick={() => handleUpdateMaxBranches(s)} className="px-3 py-1.5 rounded-lg bg-ivory-200 text-plum-900 text-xs font-semibold hover:bg-ivory-300 flex items-center gap-1">
                          <GitBranch className="w-3.5 h-3.5" /> ဆိုင်ခွဲ Limit
                        </button>
                        <button disabled={busy} onClick={() => handleToggleSuspend(s)} className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 ${s.status === 'suspended' ? 'bg-blue-100 text-blue-700' : 'bg-amber-100 text-amber-800'}`}>
                          {s.status === 'suspended' ? <CheckCircle className="w-3.5 h-3.5" /> : <Ban className="w-3.5 h-3.5" />}
                          {s.status === 'suspended' ? 'ပြန်ဖွင့်' : 'ပိတ်ထား'}
                        </button>
                        <button disabled={busy} onClick={() => handleMoveToRecycleBin(s)} className="px-3 py-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 text-xs font-semibold flex items-center gap-1">
                          <Trash2 className="w-3.5 h-3.5" /> Recycle Bin
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : deletedShops.length === 0 ? (
            <div className="p-10 text-center text-slate-400 text-sm">Recycle Bin ထဲတွင် ဖျက်ထားသော ဆိုင်မရှိပါ။</div>
          ) : (
            <div className="divide-y divide-ivory-200">
              {deletedShops.map((s) => (
                <div key={s.id} className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-red-50/30">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-800">{s.shopName}</span>
                      <span className="px-2 py-0.5 text-xs font-mono font-bold bg-red-100 text-red-700 rounded-md">{s.shopCode}</span>
                    </div>
                    <p className="text-xs text-slate-600">ပိုင်ရှင်: {s.ownerName} • {s.ownerEmail}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button disabled={busy} onClick={() => handleRestoreShop(s)} className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1.5 hover:bg-emerald-700">
                      <RotateCcw className="w-3.5 h-3.5" /> ပြန်ယူမည်
                    </button>
                    <button disabled={busy} onClick={() => { setPermDeleteTarget(s); setPermDeleteConfirmText(''); }} className="px-3.5 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold flex items-center gap-1.5 hover:bg-red-700">
                      <Trash2 className="w-3.5 h-3.5" /> အပြီးတိုင်ဖျက်မည်
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>

      {/* Permanent Delete Warning Modal */}
      {permDeleteTarget && (
        <div className="fixed inset-0 z-50 bg-plum-950/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4 border-2 border-red-200">
            <div className="flex items-center gap-3 text-red-600">
              <div className="w-11 h-11 rounded-full bg-red-100 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-bold text-base">သတိပေးချက် — အပြီးတိုင် ဖျက်သိမ်းမည်</h3>
                <p className="text-xs text-slate-600">ဖျက်ပြီးပါက ပြန်လည်ရယူနိုင်တော့မည် မဟုတ်ပါ။</p>
              </div>
            </div>
            <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-xs text-red-800 leading-relaxed">
              ဆိုင်အမည်: <strong>{permDeleteTarget.shopName}</strong><br />
              Shop Code: <strong className="font-mono">{permDeleteTarget.shopCode}</strong><br />
              အတည်ပြုရန် အောက်ပါအကွက်တွင် <strong>{permDeleteTarget.shopCode}</strong> ဟု ရိုက်ထည့်ပါ။
            </div>
            <form onSubmit={handlePermanentDelete} className="space-y-3">
              <input required value={permDeleteConfirmText} onChange={(e) => setPermDeleteConfirmText(e.target.value.toUpperCase())} placeholder={`Shop Code (${permDeleteTarget.shopCode}) ရိုက်ထည့်ပါ`} className="w-full px-3 py-2.5 border border-red-300 rounded-xl font-mono uppercase text-center font-bold" />
              <div className="flex gap-2">
                <button type="button" onClick={() => setPermDeleteTarget(null)} className="flex-1 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-semibold text-sm">မဖျက်တော့ပါ</button>
                <button type="submit" disabled={busy || permDeleteConfirmText.trim().toUpperCase() !== permDeleteTarget.shopCode} className="flex-1 py-2.5 rounded-xl bg-red-600 text-white font-bold text-sm disabled:opacity-40">အပြီးတိုင် ဖျက်မည်</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Shop Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-plum-950/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full p-5 shadow-2xl my-6">
            <div className="flex items-center justify-between pb-3 border-b border-ivory-200">
              <h3 className="font-bold text-plum-900">အလှကုန်ဆိုင်အသစ် ဖန်တီးရန်</h3>
              <button onClick={() => setShowCreate(false)} className="p-1 text-slate-400 hover:text-plum-900"><X className="w-5 h-5" /></button>
            </div>

            <form onSubmit={handleCreateShop} className="space-y-3.5 mt-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">ဆိုင်အမည် *</label>
                  <input required value={shopName} onChange={(e) => setShopName(e.target.value)} placeholder="ဥပမာ - Glow Beauty House" className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Shop Code (အင်္ဂလိပ်) *</label>
                  <input required value={shopCode} onChange={(e) => setShopCode(e.target.value.toUpperCase())} placeholder="ဥပမာ - CS001" className="w-full px-3 py-2 border border-ivory-300 rounded-xl uppercase font-mono" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">ဆိုင်ပိုင်ရှင် အမည် *</label>
                  <input required value={ownerName} onChange={(e) => setOwnerName(e.target.value)} placeholder="ဒေါ် / ဦး..." className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">ဆိုင်ဖုန်းနံပါတ်</label>
                  <input value={ownerPhone} onChange={(e) => setOwnerPhone(e.target.value)} placeholder="09-..." className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">ခွင့်ပြုဆိုင်ခွဲ (Max)</label>
                  <input type="number" min={1} max={50} value={maxBranches} onChange={(e) => setMaxBranches(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl font-bold" />
                </div>
              </div>

              <div className="bg-ivory-100 p-3 rounded-xl space-y-3 border border-ivory-300">
                <label className="block text-xs font-bold text-plum-900">ဆိုင်ပိုင်ရှင် ဝင်ရောက်မည့်နည်းလမ်း</label>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setOwnerAuthType('id')} className={`py-2 rounded-lg text-xs font-semibold border ${ownerAuthType === 'id' ? 'bg-plum-900 text-white border-plum-900' : 'bg-white text-slate-600 border-ivory-300'}`}>ID + Password</button>
                  <button type="button" onClick={() => setOwnerAuthType('google')} className={`py-2 rounded-lg text-xs font-semibold border ${ownerAuthType === 'google' ? 'bg-plum-900 text-white border-plum-900' : 'bg-white text-slate-600 border-ivory-300'}`}>Google Email</button>
                </div>

                {ownerAuthType === 'id' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Owner Login ID *</label>
                      <input required value={ownerLoginId} onChange={(e) => setOwnerLoginId(e.target.value)} placeholder="owner1" className="w-full px-3 py-2 border border-ivory-300 rounded-xl bg-white" />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Password (၆ လုံး+) *</label>
                      <input required minLength={6} value={ownerPassword} onChange={(e) => setOwnerPassword(e.target.value)} placeholder="123456" className="w-full px-3 py-2 border border-ivory-300 rounded-xl bg-white" />
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Owner Gmail လိပ်စာ *</label>
                    <input required type="email" value={ownerGoogleEmail} onChange={(e) => setOwnerGoogleEmail(e.target.value)} placeholder="shopowner@gmail.com" className="w-full px-3 py-2 border border-ivory-300 rounded-xl bg-white" />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Plan အမျိုးအစား</label>
                  <select value={planType} onChange={(e) => { const v = e.target.value; setPlanType(v); setDurationDays(v === 'yearly' ? 365 : 30); }} className="w-full px-3 py-2 border border-ivory-300 rounded-xl bg-white">
                    <option value="monthly">Monthly (၁ လစာ)</option>
                    <option value="yearly">Yearly (၁ နှစ်စာ)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">သက်တမ်း (ရက်ပေါင်း)</label>
                  <input type="number" min={1} value={durationDays} onChange={(e) => setDurationDays(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button type="button" onClick={() => setShowCreate(false)} className="flex-1 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-semibold">ပိတ်မည်</button>
                <button type="submit" disabled={busy} className="flex-1 py-2.5 rounded-xl bg-plum-900 text-white font-semibold hover:bg-plum-800 disabled:opacity-50">
                  {busy ? 'ဖန်တီးနေသည်...' : 'ဆိုင်အကောင့် ဖန်တီးမည်'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Global Contact Config Modal */}
      {showConfig && (
        <div className="fixed inset-0 z-50 bg-plum-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-ivory-200">
              <h3 className="font-bold text-plum-900">သက်တမ်းတိုး / ဆက်သွယ်ရန် အချက်အလက်</h3>
              <button onClick={() => setShowConfig(false)} className="p-1 text-slate-400"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSaveGlobalConfig} className="space-y-3 mt-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Founder / Support အမည်</label>
                <input value={cfgName} onChange={(e) => setCfgName(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">ဖုန်းနံပါတ်</label>
                <input value={cfgPhone} onChange={(e) => setCfgPhone(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Viber နံပါတ်</label>
                <input value={cfgViber} onChange={(e) => setCfgViber(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              </div>
              <button type="submit" disabled={busy} className="w-full py-2.5 rounded-xl bg-plum-900 text-white font-semibold flex items-center justify-center gap-2">
                <Save className="w-4 h-4" /> သိမ်းဆည်းမည်
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
