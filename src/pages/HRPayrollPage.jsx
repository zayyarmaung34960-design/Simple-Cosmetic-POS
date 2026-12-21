import React, { useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  UserCheck,
  Clock,
  Calendar,
  DollarSign,
  Plus,
  Check,
  X,
  FileSpreadsheet,
  AlertTriangle,
  Ban,
  CheckCircle,
  Award,
  Copy,
  Send,
  CreditCard,
  Gift,
  GitBranch,
} from 'lucide-react';
import { db, buildInternalEmail, createAccountWithSecondaryAuth, sanitizeLoginId } from '../firebase/firebase.js';
import { useAuth } from '../contexts/AuthContext.jsx';
import { ROLE_LABELS } from '../config/constants.js';
import {
  formatDateTime,
  formatMMK,
  generateIdempotencyKey,
  getMonthStr,
  getTodayStr,
  toInt,
} from '../utils/formatters.js';
import { logAuditEvent } from '../utils/audit.js';
import { exportToExcel } from '../utils/exportUtils.js';
import { sendShopNotification } from '../utils/notifications.js';

export default function HRPayrollPage() {
  const {
    shop,
    branches,
    accessibleBranches,
    activeBranch,
    isAllBranchesView,
    userProfile,
    customizer,
    isOwner,
    isManagerOrOwner,
    can,
  } = useAuth();

  const [tab, setTab] = useState('attendance');
  const [staffList, setStaffList] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [attReports, setAttReports] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [rates, setRates] = useState([]);
  const [payrolls, setPayrolls] = useState([]);
  const [sales, setSales] = useState([]);

  const today = getTodayStr();
  const branchId = activeBranch?.id || 'main';
  const [selectedMonth, setSelectedMonth] = useState(getMonthStr());
  const [attReportDate, setAttReportDate] = useState(today);
  const [attReportNote, setAttReportNote] = useState('');

  // Leave form
  const [leaveStart, setLeaveStart] = useState(today);
  const [leaveEnd, setLeaveEnd] = useState(today);
  const [leaveType, setLeaveType] = useState('paid');
  const [leaveReason, setLeaveReason] = useState('');

  // Create Staff form (Dual Login + Multi-Branch Assignment)
  const [staffModal, setStaffModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState('cashier');
  const [newAssignedBranches, setNewAssignedBranches] = useState([branchId]);
  const [newLoginId, setNewLoginId] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newGoogleEmail, setNewGoogleEmail] = useState('');
  const [newBaseSalary, setNewBaseSalary] = useState('300000');
  const [newCommPercent, setNewCommPercent] = useState('1');
  const [busy, setBusy] = useState(false);

  // Edit Staff Branch Assignment Modal
  const [branchEditStaff, setBranchEditStaff] = useState(null);
  const [editAssignedBranches, setEditAssignedBranches] = useState([]);

  // My Payment Accounts
  const [myKpayPhone, setMyKpayPhone] = useState(userProfile?.paymentAccounts?.kpayPhone || '');
  const [myKpayName, setMyKpayName] = useState(userProfile?.paymentAccounts?.kpayName || '');
  const [myWavePhone, setMyWavePhone] = useState(userProfile?.paymentAccounts?.wavePhone || '');
  const [myBankName, setMyBankName] = useState(userProfile?.paymentAccounts?.bankName || '');
  const [myBankNo, setMyBankNo] = useState(userProfile?.paymentAccounts?.bankAccountNo || '');
  const [myBankAccName, setMyBankAccName] = useState(userProfile?.paymentAccounts?.bankAccountName || '');

  // Rate Versioning Modal
  const [rateModalStaff, setRateModalStaff] = useState(null);
  const [rateSalary, setRateSalary] = useState('');
  const [rateComm, setRateComm] = useState('');
  const [rateEffectiveFrom, setRateEffectiveFrom] = useState(today);

  // Pay Salary Modal
  const [payStaff, setPayStaff] = useState(null);
  const [payBonus, setPayBonus] = useState('0');
  const [payDeduction, setPayDeduction] = useState('0');
  const [payMethod, setPayMethod] = useState('kpay');
  const [payRef, setPayRef] = useState('');

  // Quick Bonus Modal
  const [bonusTarget, setBonusTarget] = useState(null);
  const [bonusAmt, setBonusAmt] = useState('30000');
  const [bonusMethod, setBonusMethod] = useState('kpay');
  const [bonusNote, setBonusNote] = useState('လအတွင်း အရောင်းအကောင်းဆုံး Bonus');

  const enabledPayMethods = useMemo(
    () => (customizer.paymentMethods || []).filter((m) => m.enabled !== false),
    [customizer.paymentMethods]
  );

  useEffect(() => {
    setMyKpayPhone(userProfile?.paymentAccounts?.kpayPhone || '');
    setMyKpayName(userProfile?.paymentAccounts?.kpayName || '');
    setMyWavePhone(userProfile?.paymentAccounts?.wavePhone || '');
    setMyBankName(userProfile?.paymentAccounts?.bankName || '');
    setMyBankNo(userProfile?.paymentAccounts?.bankAccountNo || '');
    setMyBankAccName(userProfile?.paymentAccounts?.bankAccountName || '');
  }, [userProfile]);

  useEffect(() => {
    if (!shop?.id || !userProfile?.uid) return;
    const unsubs = [];
    const myUid = userProfile.linkedStaffUid || userProfile.uid;

    if (isManagerOrOwner) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'users'), where('shopId', '==', shop.id)),
          (snap) => setStaffList(snap.docs.map((d) => ({ uid: d.id, ...d.data() })).filter((u) => !u.isDeleted))
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'shops', shop.id, 'attendance_reports'), orderBy('submittedAt', 'desc')),
          (snap) => setAttReports(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
        )
      );
    } else {
      setStaffList([userProfile]);
    }

    const attQuery = isManagerOrOwner
      ? query(collection(db, 'shops', shop.id, 'attendance'), orderBy('date', 'desc'))
      : query(collection(db, 'shops', shop.id, 'attendance'), where('staffUid', '==', myUid));
    unsubs.push(
      onSnapshot(attQuery, (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        rows.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
        setAttendance(rows);
      })
    );

    const leaveQuery = isManagerOrOwner
      ? query(collection(db, 'shops', shop.id, 'leaves'), orderBy('createdAt', 'desc'))
      : query(collection(db, 'shops', shop.id, 'leaves'), where('staffUid', '==', myUid));
    unsubs.push(onSnapshot(leaveQuery, (snap) => setLeaves(snap.docs.map((d) => ({ id: d.id, ...d.data() })))));

    const rateQuery = isOwner
      ? collection(db, 'shops', shop.id, 'rate_versions')
      : query(collection(db, 'shops', shop.id, 'rate_versions'), where('staffUid', '==', myUid));
    unsubs.push(onSnapshot(rateQuery, (snap) => setRates(snap.docs.map((d) => ({ id: d.id, ...d.data() })))));

    const payrollQuery = isOwner
      ? collection(db, 'shops', shop.id, 'payroll')
      : query(collection(db, 'shops', shop.id, 'payroll'), where('staffUid', '==', myUid));
    unsubs.push(onSnapshot(payrollQuery, (snap) => setPayrolls(snap.docs.map((d) => ({ id: d.id, ...d.data() })))));

    unsubs.push(
      onSnapshot(collection(db, 'shops', shop.id, 'sales'), (snap) =>
        setSales(snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((s) => !s.isDeleted))
      )
    );

    return () => unsubs.forEach((u) => u());
  }, [shop?.id, userProfile?.uid, userProfile?.linkedStaffUid, isOwner, isManagerOrOwner]);

  const myStaffUid = userProfile?.linkedStaffUid || userProfile?.uid;
  const allowedBranchIds = useMemo(() => new Set(accessibleBranches.map((b) => b.id)), [accessibleBranches]);

  const uniqueStaff = useMemo(() => {
    const base = staffList.filter((m) => !m.linkedStaffUid);
    if (isOwner && isAllBranchesView) return base;
    return base.filter((m) => {
      if (m.role === 'owner') return isOwner;
      const assigned = m.assignedBranchIds || ['main'];
      if (assigned.includes('ALL')) return true;
      if (isAllBranchesView) return assigned.some((id) => allowedBranchIds.has(id));
      return assigned.includes(branchId);
    });
  }, [staffList, isOwner, isAllBranchesView, allowedBranchIds, branchId]);

  const scopedAttendance = useMemo(() => {
    if (isAllBranchesView) return attendance.filter((a) => !a.branchId || allowedBranchIds.has(a.branchId));
    return attendance.filter((a) => !a.branchId || a.branchId === branchId);
  }, [attendance, isAllBranchesView, allowedBranchIds, branchId]);

  const scopedAttReports = useMemo(() => {
    if (isAllBranchesView) return attReports.filter((r) => !r.branchId || allowedBranchIds.has(r.branchId));
    return attReports.filter((r) => !r.branchId || r.branchId === branchId);
  }, [attReports, isAllBranchesView, allowedBranchIds, branchId]);

  const myTodayAtt = useMemo(
    () => attendance.find((a) => a.date === today && a.staffUid === myStaffUid) || null,
    [attendance, today, myStaffUid]
  );

  const cutoffTime = shop?.attendanceCutoffTime || '09:30';
  const attendanceMode = shop?.attendanceMode || 'daily'; // 'daily' | 'manual' | 'off'
  const nowHHMM = `${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}`;
  const showLateReminder = attendanceMode === 'daily' && !myTodayAtt && nowHHMM > cutoffTime;

  const handleCheckIn = async () => {
    const attId = `${today}_${myStaffUid}`;
    const isLate = nowHHMM > cutoffTime;
    await setDoc(
      doc(db, 'shops', shop.id, 'attendance', attId),
      {
        date: today,
        branchId,
        branchName: activeBranch?.name || 'Main Branch',
        staffUid: myStaffUid,
        staffName: userProfile.displayName || userProfile.loginId,
        checkInAt: serverTimestamp(),
        checkOutAt: null,
        status: isLate ? 'late' : 'present',
        isLate,
      },
      { merge: true }
    );
    await sendShopNotification({
      shopId: shop.id,
      branchId,
      title: `ဝန်ထမ်း အလုပ်ဝင် (${activeBranch?.name})`,
      message: `${userProfile.displayName || userProfile.loginId} သည် ${nowHHMM} တွင် Check-In ဝင်ပါသည် (${isLate ? 'နောက်ကျ' : 'အချိန်မှန်'})။`,
      type: 'attendance',
      targetRole: 'managers',
      createdByName: userProfile.displayName,
    });
  };

  const handleCheckOut = async () => {
    const attId = `${today}_${myStaffUid}`;
    await updateDoc(doc(db, 'shops', shop.id, 'attendance', attId), {
      checkOutAt: serverTimestamp(),
    });
    await sendShopNotification({
      shopId: shop.id,
      branchId,
      title: `ဝန်ထမ်း အလုပ်ဆင်း (${activeBranch?.name})`,
      message: `${userProfile.displayName || userProfile.loginId} သည် ${nowHHMM} တွင် Check-Out ဆင်းပါသည်။`,
      type: 'attendance',
      targetRole: 'managers',
      createdByName: userProfile.displayName,
    });
  };

  const handleSubmitAttendanceReport = async () => {
    const dayAtts = scopedAttendance.filter((a) => a.date === attReportDate);
    const presentUids = new Set(dayAtts.map((a) => a.staffUid));
    const nonOwnerStaff = uniqueStaff.filter((s) => s.role !== 'owner');
    const presentCount = dayAtts.length;
    const lateCount = dayAtts.filter((a) => a.isLate).length;
    const absentNames = nonOwnerStaff.filter((s) => !presentUids.has(s.uid)).map((s) => s.displayName);

    const reportId = `${attReportDate}_${branchId}`;
    await setDoc(doc(db, 'shops', shop.id, 'attendance_reports', reportId), {
      date: attReportDate,
      branchId,
      branchName: activeBranch?.name || 'Main Branch',
      presentCount,
      lateCount,
      absentCount: absentNames.length,
      absentNames,
      note: attReportNote.trim(),
      verifiedByUid: userProfile.uid,
      verifiedByName: userProfile.displayName || userProfile.loginId,
      submittedAt: serverTimestamp(),
    });

    await sendShopNotification({
      shopId: shop.id,
      branchId,
      title: `တက်ရောက်မှုစာရင်း တင်ပြပြီး (${activeBranch?.name} - ${attReportDate})`,
      message: `${userProfile.displayName} မှ စိစစ်တင်ပြသည် — တက်ရောက် ${presentCount}၊ နောက်ကျ ${lateCount}၊ ပျက်ကွက် ${absentNames.length} ဦး။`,
      type: 'attendance',
      targetRole: 'owner',
      createdByName: userProfile.displayName,
    });

    setAttReportNote('');
    alert(`${attReportDate} (${activeBranch?.name}) တက်ရောက်မှုစာရင်းကို ပိုင်ရှင်ထံ တင်ပြပြီးပါပြီ။`);
  };

  const handleRequestLeave = async (e) => {
    e.preventDefault();
    const d1 = new Date(leaveStart);
    const d2 = new Date(leaveEnd);
    const daysCount = Math.max(1, Math.round((d2 - d1) / 86400000) + 1);
    await addDoc(collection(db, 'shops', shop.id, 'leaves'), {
      branchId,
      branchName: activeBranch?.name || 'Main Branch',
      staffUid: myStaffUid,
      staffName: userProfile.displayName || userProfile.loginId,
      startDate: leaveStart,
      endDate: leaveEnd,
      daysCount,
      leaveType,
      reason: leaveReason.trim(),
      status: 'pending',
      reviewedByUid: null,
      createdAt: serverTimestamp(),
    });
    await sendShopNotification({
      shopId: shop.id,
      branchId,
      title: `ခွင့်တိုင်ကြားချက်အသစ် (${activeBranch?.name})`,
      message: `${userProfile.displayName} မှ ${leaveStart} ~ ${leaveEnd} (${daysCount} ရက်) ခွင့်တိုင်ထားပါသည်။`,
      type: 'leave',
      targetRole: 'managers',
      createdByName: userProfile.displayName,
    });
    setLeaveReason('');
    alert('ခွင့်တိုင်ကြားချက် ပေးပို့ပြီးပါပြီ။');
  };

  const handleReviewLeave = async (leaveItem, status) => {
    await updateDoc(doc(db, 'shops', shop.id, 'leaves', leaveItem.id), {
      status,
      reviewedByUid: userProfile.uid,
      reviewedByName: userProfile.displayName || userProfile.loginId,
      reviewedAt: serverTimestamp(),
    });
    await sendShopNotification({
      shopId: shop.id,
      branchId: leaveItem.branchId || branchId,
      title: status === 'approved' ? 'ခွင့်ပြုချက် ရရှိပါပြီ' : 'ခွင့်တိုင်ကြားချက် ငြင်းပယ်ခံရသည်',
      message: `${leaveItem.startDate} ~ ${leaveItem.endDate} ခွင့်ကို ${userProfile.displayName} မှ ${status === 'approved' ? 'ခွင့်ပြု' : 'ငြင်းပယ်'} လိုက်ပါသည်။`,
      type: 'leave',
      targetUid: leaveItem.staffUid,
      createdByName: userProfile.displayName,
    });
  };

  const handleCreateStaff = async (e) => {
    e.preventDefault();
    if (newAssignedBranches.length === 0) {
      alert('ဝန်ထမ်းတာဝန်ကျမည့် ဆိုင်ခွဲ အနည်းဆုံး ၁ ခု ရွေးချယ်ပါ။');
      return;
    }
    setBusy(true);
    try {
      const cleanId = sanitizeLoginId(newLoginId);
      const email = buildInternalEmail(cleanId, shop.shopCode);
      const { uid } = await createAccountWithSecondaryAuth(email, newPassword);
      const cleanGmail = newGoogleEmail.trim().toLowerCase();
      const assigned = newRole === 'area_manager' ? newAssignedBranches : [newAssignedBranches[0]];

      await setDoc(doc(db, 'users', uid), {
        uid,
        role: newRole,
        shopId: shop.id,
        shopCode: shop.shopCode,
        assignedBranchIds: assigned,
        loginId: cleanId,
        email,
        googleEmail: cleanGmail || '',
        displayName: newName.trim(),
        paymentAccounts: {
          kpayPhone: '',
          kpayName: '',
          wavePhone: '',
          bankName: '',
          bankAccountNo: '',
          bankAccountName: '',
        },
        status: 'active',
        isDeleted: false,
        createdAt: serverTimestamp(),
      });

      if (cleanGmail && cleanGmail.includes('@')) {
        await setDoc(doc(db, 'staff_invites', cleanGmail), {
          shopId: shop.id,
          shopCode: shop.shopCode,
          primaryUid: uid,
          assignedBranchIds: assigned,
          loginId: cleanId,
          role: newRole,
          displayName: newName.trim(),
          status: 'pending',
          createdAt: serverTimestamp(),
        });
      }

      await addDoc(collection(db, 'shops', shop.id, 'rate_versions'), {
        staffUid: uid,
        staffName: newName.trim(),
        baseSalary: toInt(newBaseSalary),
        commissionPercent: Number(newCommPercent || 0),
        effectiveFrom: today,
        createdByUid: userProfile.uid,
        createdAt: serverTimestamp(),
      });

      await logAuditEvent({
        shopId: shop.id,
        branchId: assigned[0],
        userProfile,
        action: 'STAFF_CREATE',
        targetCollection: 'users',
        targetId: uid,
        summary: `Created ${newRole} ${newName.trim()} (${cleanId}) for branches: ${assigned.join(', ')}`,
      });

      setStaffModal(false);
      setNewName('');
      setNewLoginId('');
      setNewPassword('');
      setNewGoogleEmail('');
      alert(`ဝန်ထမ်းအကောင့် ဖန်တီးပြီးပါပြီ။ (ID/Password${cleanGmail ? ' နှင့် Google Login ၂ မျိုးလုံး' : ''} သုံးနိုင်ပါသည်)`);
    } catch (err) {
      alert(err?.message || 'ဝန်ထမ်းအကောင့် ဖန်တီးမရပါ။');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveBranchAssignment = async (e) => {
    e.preventDefault();
    if (!branchEditStaff || editAssignedBranches.length === 0) return;
    await updateDoc(doc(db, 'users', branchEditStaff.uid), {
      assignedBranchIds: editAssignedBranches,
    });
    await logAuditEvent({
      shopId: shop.id,
      userProfile,
      action: 'STAFF_BRANCH_UPDATE',
      targetCollection: 'users',
      targetId: branchEditStaff.uid,
      summary: `Updated branches for ${branchEditStaff.displayName} -> ${editAssignedBranches.join(', ')}`,
    });
    setBranchEditStaff(null);
    alert('ဝန်ထမ်းတာဝန်ကျ ဆိုင်ခွဲများ ပြောင်းလဲသိမ်းဆည်းပြီးပါပြီ။');
  };

  const handleSaveMyPaymentAccounts = async (e) => {
    e.preventDefault();
    const accounts = {
      kpayPhone: myKpayPhone.trim(),
      kpayName: myKpayName.trim(),
      wavePhone: myWavePhone.trim(),
      bankName: myBankName.trim(),
      bankAccountNo: myBankNo.trim(),
      bankAccountName: myBankAccName.trim(),
    };
    await updateDoc(doc(db, 'users', userProfile.uid), { paymentAccounts: accounts });
    if (userProfile.linkedStaffUid && userProfile.linkedStaffUid !== userProfile.uid) {
      await updateDoc(doc(db, 'users', userProfile.linkedStaffUid), { paymentAccounts: accounts }).catch(() => {});
    }
    alert('ကိုယ်ပိုင် KPay / Wave / Bank အကောင့်များ သိမ်းဆည်းပြီးပါပြီ။');
  };

  const handleToggleStaffStatus = async (member) => {
    if (member.role === 'owner') return;
    const next = member.status === 'active' ? 'disabled' : 'active';
    if (!window.confirm(`${member.displayName} ကို ${next === 'disabled' ? 'ပိတ်ထား' : 'ပြန်ဖွင့်'} မည်လား?`)) return;
    await updateDoc(doc(db, 'users', member.uid), { status: next });
  };

  const getEffectiveRate = (uid, monthStr) => {
    const monthEnd = `${monthStr}-31`;
    const candidates = rates
      .filter((r) => r.staffUid === uid && String(r.effectiveFrom || '') <= monthEnd)
      .sort((a, b) => String(b.effectiveFrom || '').localeCompare(String(a.effectiveFrom || '')));
    return candidates[0] || { baseSalary: 0, commissionPercent: 0, effectiveFrom: '-' };
  };

  const handleAddRateVersion = async (e) => {
    e.preventDefault();
    if (!rateModalStaff) return;
    await addDoc(collection(db, 'shops', shop.id, 'rate_versions'), {
      staffUid: rateModalStaff.uid,
      staffName: rateModalStaff.displayName,
      baseSalary: toInt(rateSalary),
      commissionPercent: Number(rateComm || 0),
      effectiveFrom: rateEffectiveFrom,
      createdByUid: userProfile.uid,
      createdAt: serverTimestamp(),
    });
    setRateModalStaff(null);
    alert('လစာနှုန်းထားအသစ် သတ်မှတ်ပြီးပါပြီ။');
  };

  const getStaffPayrollPreview = (member) => {
    const targetUid = member.linkedStaffUid || member.uid;
    const rate = getEffectiveRate(targetUid, selectedMonth);
    const staffSalesTotal = sales
      .filter((s) => s.cashierUid === targetUid && String(s.saleDate || '').startsWith(selectedMonth))
      .reduce((sum, s) => sum + toInt(s.grandTotal), 0);
    const commissionAmount = Math.round((staffSalesTotal * Number(rate.commissionPercent || 0)) / 100);
    const unpaidLeaveDays = leaves
      .filter(
        (l) =>
          l.staffUid === targetUid &&
          l.status === 'approved' &&
          l.leaveType === 'unpaid' &&
          String(l.startDate || '').startsWith(selectedMonth)
      )
      .reduce((sum, l) => sum + toInt(l.daysCount), 0);
    const suggestedDeduction = Math.round((toInt(rate.baseSalary) / 30) * unpaidLeaveDays);
    const paidRecord = payrolls.find((p) => p.id === `${selectedMonth}_${targetUid}`) || null;
    return { rate, staffSalesTotal, commissionAmount, unpaidLeaveDays, suggestedDeduction, paidRecord };
  };

  const handlePaySalary = async (e) => {
    e.preventDefault();
    if (!payStaff) return;
    const targetUid = payStaff.linkedStaffUid || payStaff.uid;
    const payrollId = `${selectedMonth}_${targetUid}`;
    if (payrolls.some((p) => p.id === payrollId)) {
      alert('ဤဝန်ထမ်းအတွက် ယခုလ လစာရှင်းပြီးသား ဖြစ်နေပါသည်။');
      return;
    }

    const preview = getStaffPayrollPreview(payStaff);
    const bonus = toInt(payBonus);
    const deduction = toInt(payDeduction);
    const netPayable = Math.max(0, toInt(preview.rate.baseSalary) + preview.commissionAmount + bonus - deduction);
    const staffPrimaryBranch = (payStaff.assignedBranchIds || ['main'])[0] || 'main';

    const batch = writeBatch(db);
    batch.set(doc(db, 'shops', shop.id, 'payroll', payrollId), {
      month: selectedMonth,
      branchId: staffPrimaryBranch === 'ALL' ? 'main' : staffPrimaryBranch,
      staffUid: targetUid,
      staffName: payStaff.displayName,
      baseSalarySnapshot: toInt(preview.rate.baseSalary),
      salesTotalSnapshot: preview.staffSalesTotal,
      commissionAmount: preview.commissionAmount,
      unpaidLeaveDeduction: deduction,
      bonus,
      netPayable,
      paymentMethod: payMethod,
      paymentRef: payRef.trim(),
      status: 'paid',
      paidByUid: userProfile.uid,
      paidAt: serverTimestamp(),
    });

    batch.set(doc(db, 'shops', shop.id, 'ledger_entries', `PAY_${payrollId}`), {
      date: today,
      branchId: staffPrimaryBranch === 'ALL' ? 'main' : staffPrimaryBranch,
      branchName: branches.find((b) => b.id === staffPrimaryBranch)?.name || 'Main Branch',
      type: 'payroll',
      direction: 'out',
      amount: netPayable,
      cogsAmount: 0,
      paymentMethod: payMethod,
      refId: payrollId,
      description: `Salary ${selectedMonth}: ${payStaff.displayName} (${payMethod.toUpperCase()})`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();

    await sendShopNotification({
      shopId: shop.id,
      branchId: staffPrimaryBranch === 'ALL' ? null : staffPrimaryBranch,
      title: `လစာလွှဲပေးပြီးပါပြီ (${selectedMonth})`,
      message: `${payStaff.displayName} အတွက် လစာ ${formatMMK(netPayable)} ကို ${payMethod.toUpperCase()} ဖြင့် ရှင်းပေးပြီးပါပြီ။${payRef ? ` (Ref: ${payRef})` : ''}`,
      type: 'payroll',
      targetUid,
      createdByName: userProfile.displayName,
    });

    setPayStaff(null);
    alert(`${payStaff.displayName} လစာရှင်းပြီး Notification ပေးပို့ပြီးပါပြီ။`);
  };

  const leaderboard = useMemo(() => {
    const map = {};
    for (const s of sales) {
      if (!String(s.saleDate || '').startsWith(selectedMonth)) continue;
      const bId = s.branchId || 'main';
      if (isAllBranchesView) {
        if (!allowedBranchIds.has(bId)) continue;
      } else if (bId !== branchId) {
        continue;
      }
      const uid = s.cashierUid || 'unknown';
      if (!map[uid]) {
        map[uid] = { uid, name: s.cashierName || 'Staff', totalSales: 0, invoiceCount: 0, itemsCount: 0 };
      }
      map[uid].totalSales += toInt(s.grandTotal);
      map[uid].invoiceCount += 1;
      map[uid].itemsCount += (s.items || []).reduce((sum, i) => sum + toInt(i.qty), 0);
    }
    return Object.values(map).sort((a, b) => b.totalSales - a.totalSales);
  }, [sales, selectedMonth, isAllBranchesView, allowedBranchIds, branchId]);

  const handleGiveBonus = async (e) => {
    e.preventDefault();
    if (!bonusTarget) return;
    const amt = toInt(bonusAmt);
    if (amt <= 0) return;
    const bonusId = generateIdempotencyKey('BONUS');
    const batch = writeBatch(db);
    batch.set(doc(db, 'shops', shop.id, 'ledger_entries', bonusId), {
      date: today,
      branchId,
      branchName: activeBranch?.name || 'Main Branch',
      type: 'payroll',
      direction: 'out',
      amount: amt,
      cogsAmount: 0,
      paymentMethod: bonusMethod,
      refId: bonusTarget.uid,
      description: `Sales Bonus (${selectedMonth}): ${bonusTarget.name} — ${bonusNote.trim()}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();

    await sendShopNotification({
      shopId: shop.id,
      branchId,
      title: 'အရောင်းထူးချွန် Bonus ရရှိပါသည်',
      message: `${bonusTarget.name} အတွက် ${formatMMK(amt)} (${bonusMethod.toUpperCase()}) ချီးမြှင့်လိုက်ပါသည် — ${bonusNote.trim()}`,
      type: 'bonus',
      targetUid: bonusTarget.uid,
      createdByName: userProfile.displayName,
    });

    setBonusTarget(null);
    alert(`${bonusTarget.name} ထံ Bonus မှတ်တမ်းတင်ပြီး Notification ပေးပို့ပြီးပါပြီ။`);
  };

  const copyText = (txt) => {
    if (!txt) return;
    navigator.clipboard?.writeText(txt);
    alert(`Copy ကူးပြီးပါပြီ: ${txt}`);
  };

  const getBranchNamesLabel = (ids) => {
    if (!ids || ids.includes('ALL')) return 'ဆိုင်ခွဲအားလုံး';
    return ids.map((id) => branches.find((b) => b.id === id)?.name || id).join(', ');
  };

  return (
    <div className="space-y-4 pb-20 lg:pb-4">
      <div className="bg-white rounded-2xl border border-ivory-300 p-3 shadow-sm flex flex-wrap gap-2">
        {[
          { id: 'attendance', label: 'တက်/ဆင်း', icon: Clock },
          { id: 'leaves', label: 'ခွင့်တိုင်/ခွင့်ပြု', icon: Calendar },
          ...(can('canViewLeaderboard') ? [{ id: 'leaderboard', label: 'အရောင်းအကောင်းဆုံး', icon: Award }] : []),
          ...(isManagerOrOwner ? [{ id: 'staff', label: 'ဝန်ထမ်းများ', icon: UserCheck }] : []),
          { id: 'payroll', label: 'လစာ & ကော်မရှင်', icon: DollarSign },
          { id: 'my_payment', label: 'ကိုယ်ပိုင် KPay/Bank', icon: CreditCard },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${
                tab === t.id ? 'bg-plum-900 text-white' : 'bg-ivory-100 text-slate-700 hover:bg-ivory-200'
              }`}
            >
              <Icon className="w-4 h-4" /> {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Attendance */}
      {tab === 'attendance' && (
        <div className="space-y-4">
          {attendanceMode === 'off' ? (
            <div className="bg-white rounded-2xl border border-ivory-300 p-6 text-center text-xs text-slate-500">
              ဝန်ထမ်း တက်/ဆင်း စနစ်ကို ဆိုင်ပိုင်ရှင်မှ ယာယီပိတ်ထားပါသည် (Settings တွင် ပြန်ဖွင့်နိုင်သည်)။
            </div>
          ) : (
            <>
              {showLateReminder && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  သတိပေးချက်: ဆိုင်တက်ချိန် Cut-off ({cutoffTime}) ကျော်နေပါပြီ။ ယနေ့ Check-In မဝင်ရသေးပါ။
                </div>
              )}

              <div className="bg-white rounded-2xl border border-ivory-300 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="font-bold text-plum-900">
                    ယနေ့ အလုပ်တက်မှတ်တမ်း ({today} • {activeBranch?.name})
                    <span className="ml-2 px-2 py-0.5 rounded-full text-[10px] bg-ivory-200 text-plum-800">
                      {attendanceMode === 'daily' ? 'နေ့တိုင်းစနစ်' : 'Manual / အရေးကြီးနေ့'}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Cut-off: {cutoffTime} •{' '}
                    {myTodayAtt
                      ? `Check-In: ${formatDateTime(myTodayAtt.checkInAt)} (${myTodayAtt.isLate ? 'နောက်ကျ' : 'အချိန်မှန်'})`
                      : 'Check-In မဝင်ရသေးပါ'}
                  </p>
                </div>
                <div className="flex gap-2">
                  {!myTodayAtt ? (
                    <button onClick={handleCheckIn} className="px-5 py-2.5 rounded-xl bg-emerald-700 text-white font-bold text-sm hover:bg-emerald-800">
                      အလုပ်ဝင်မည် (Check-In)
                    </button>
                  ) : !myTodayAtt.checkOutAt ? (
                    <button onClick={handleCheckOut} className="px-5 py-2.5 rounded-xl bg-plum-900 text-white font-bold text-sm hover:bg-plum-800">
                      အလုပ်ဆင်းမည် (Check-Out)
                    </button>
                  ) : (
                    <span className="px-4 py-2 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-bold">ယနေ့ တက်/ဆင်း ပြီးစီးပါပြီ</span>
                  )}
                </div>
              </div>

              {can('canVerifyAttendance') && isManagerOrOwner && (
                <div className="bg-rosegold-50 border border-rosegold-200 rounded-2xl p-4 space-y-3">
                  <h4 className="font-bold text-plum-900 text-sm flex items-center gap-1.5">
                    <Send className="w-4 h-4 text-rosegold-700" />
                    ဝန်ထမ်းတက်/ဆင်း စိစစ်ပြီး ပိုင်ရှင်ထံ တင်ပြရန် ({activeBranch?.name})
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input type="date" value={attReportDate} onChange={(e) => setAttReportDate(e.target.value)} className="px-3 py-2 border border-ivory-300 rounded-xl bg-white text-xs font-bold" />
                    <input value={attReportNote} onChange={(e) => setAttReportNote(e.target.value)} placeholder="မန်နေဂျာ မှတ်ချက် (Optional)" className="px-3 py-2 border border-ivory-300 rounded-xl bg-white text-xs" />
                    <button onClick={handleSubmitAttendanceReport} className="py-2 px-4 rounded-xl bg-plum-900 text-white text-xs font-bold hover:bg-plum-800">
                      စိစစ်ပြီး ပိုင်ရှင်ထံ တင်ပြမည်
                    </button>
                  </div>
                  {scopedAttReports.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-rosegold-200">
                      <p className="text-[11px] font-bold text-plum-800">တင်ပြပြီးသော တက်ရောက်မှုစာရင်းများ</p>
                      {scopedAttReports.slice(0, 6).map((r) => (
                        <div key={r.id} className="p-2.5 rounded-xl bg-white border border-ivory-300 text-xs flex flex-wrap justify-between gap-2">
                          <div>
                            <strong className="font-mono">{r.date}</strong> ({r.branchName}) • တက်ရောက်: <strong className="text-emerald-700">{r.presentCount}</strong> • နောက်ကျ: <strong className="text-amber-700">{r.lateCount}</strong> • ပျက်ကွက်: <strong className="text-red-600">{r.absentCount}</strong>
                            {r.absentNames?.length > 0 && <span className="text-slate-500"> ({r.absentNames.join(', ')})</span>}
                            {r.note && <p className="text-slate-500 mt-0.5">မှတ်ချက်: {r.note}</p>}
                          </div>
                          <span className="text-[11px] text-slate-400">စိစစ်သူ: {r.verifiedByName}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="bg-white rounded-2xl border border-ivory-300 p-4 shadow-sm">
                <h4 className="font-bold text-plum-900 text-sm mb-3">အလုပ်တက်မှတ်တမ်း စာရင်း</h4>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-ivory-200 text-slate-500">
                        <th className="py-2">ရက်စွဲ</th>
                        <th className="py-2">ဆိုင်ခွဲ</th>
                        <th className="py-2">ဝန်ထမ်း</th>
                        <th className="py-2">Check-In</th>
                        <th className="py-2">Check-Out</th>
                        <th className="py-2">အခြေအနေ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-ivory-100">
                      {scopedAttendance.slice(0, 30).map((a) => (
                        <tr key={a.id}>
                          <td className="py-2 font-mono">{a.date}</td>
                          <td className="py-2 text-slate-500">{a.branchName || 'Main'}</td>
                          <td className="py-2 font-semibold">{a.staffName}</td>
                          <td className="py-2">{formatDateTime(a.checkInAt)}</td>
                          <td className="py-2">{formatDateTime(a.checkOutAt)}</td>
                          <td className="py-2">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${a.isLate ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'}`}>
                              {a.isLate ? 'Late' : 'Present'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: Leaves */}
      {tab === 'leaves' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <form onSubmit={handleRequestLeave} className="lg:col-span-4 bg-white rounded-2xl border border-ivory-300 p-4 shadow-sm space-y-3 h-fit">
            <h3 className="font-bold text-plum-900 text-sm">ခွင့်တိုင်ကြားရန်</h3>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">စတင်ရက်</label>
                <input type="date" value={leaveStart} onChange={(e) => setLeaveStart(e.target.value)} className="w-full px-2.5 py-2 border border-ivory-300 rounded-xl text-xs" required />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">ပြီးဆုံးရက်</label>
                <input type="date" value={leaveEnd} onChange={(e) => setLeaveEnd(e.target.value)} className="w-full px-2.5 py-2 border border-ivory-300 rounded-xl text-xs" required />
              </div>
            </div>
            <select value={leaveType} onChange={(e) => setLeaveType(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl bg-white text-sm">
              <option value="paid">လစာပြည့်ခွင့် (Paid Leave)</option>
              <option value="unpaid">လစာမဲ့ခွင့် (Unpaid Leave)</option>
              <option value="medical">ဆေးခွင့် (Medical Leave)</option>
            </select>
            <input required value={leaveReason} onChange={(e) => setLeaveReason(e.target.value)} placeholder="ခွင့်ယူရသည့်အကြောင်းရင်း..." className="w-full px-3 py-2 border border-ivory-300 rounded-xl text-sm" />
            <button type="submit" className="w-full py-2.5 rounded-xl bg-plum-900 text-white font-semibold text-sm">ခွင့်တင်မည်</button>
          </form>

          <div className="lg:col-span-8 bg-white rounded-2xl border border-ivory-300 p-4 shadow-sm space-y-2.5">
            <h3 className="font-bold text-plum-900 text-sm">ခွင့်တိုင်မှတ်တမ်းများ ({leaves.length})</h3>
            {leaves.map((l) => (
              <div key={l.id} className="p-3 rounded-xl bg-ivory-100 border border-ivory-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-bold text-plum-900">{l.staffName} ({l.branchName || 'Main'}) • {l.startDate} ~ {l.endDate} ({l.daysCount} ရက်)</p>
                  <p className="text-slate-600 mt-0.5">[{l.leaveType}] {l.reason}</p>
                </div>
                <div className="flex items-center gap-2">
                  {l.status === 'pending' && can('canApproveLeaves') ? (
                    <>
                      <button onClick={() => handleReviewLeave(l, 'approved')} className="px-2.5 py-1.5 rounded-lg bg-emerald-700 text-white font-semibold flex items-center gap-1"><Check className="w-3.5 h-3.5" /> ခွင့်ပြု</button>
                      <button onClick={() => handleReviewLeave(l, 'rejected')} className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white font-semibold flex items-center gap-1"><X className="w-3.5 h-3.5" /> ငြင်းပယ်</button>
                    </>
                  ) : (
                    <span className={`px-2.5 py-1 rounded-full font-bold ${l.status === 'approved' ? 'bg-emerald-100 text-emerald-700' : l.status === 'rejected' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'}`}>
                      {l.status}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: Best Seller Leaderboard & Bonus */}
      {tab === 'leaderboard' && (
        <div className="bg-white rounded-2xl border border-ivory-300 p-4 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold text-plum-900 flex items-center gap-2">
              <Award className="w-5 h-5 text-rosegold-600" />
              အရောင်းအကောင်းဆုံး ဝန်ထမ်းစာရင်း ({isAllBranchesView ? 'ဆိုင်ခွဲအားလုံး' : activeBranch?.name})
            </h3>
            <input type="month" value={selectedMonth} onChange={(e) => setSelectedMonth(e.target.value)} className="px-2.5 py-1.5 border border-ivory-300 rounded-xl text-xs font-bold" />
          </div>

          {leaderboard.length === 0 ? (
            <p className="text-center text-xs text-slate-400 py-8">ယခုလ အရောင်းမှတ်တမ်း မရှိသေးပါ။</p>
          ) : (
            <div className="space-y-2.5">
              {leaderboard.map((row, idx) => (
                <div key={row.uid} className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${idx === 0 ? 'bg-rosegold-50 border-rosegold-300' : 'bg-ivory-100 border-ivory-300'}`}>
                  <div className="flex items-center gap-3">
                    <div className={`w-9 h-9 rounded-full flex items-center justify-center font-extrabold text-sm ${idx === 0 ? 'bg-plum-900 text-rosegold-200' : 'bg-ivory-200 text-plum-900'}`}>
                      #{idx + 1}
                    </div>
                    <div>
                      <p className="font-bold text-plum-900 text-sm">{row.name}</p>
                      <p className="text-xs text-slate-600">ဘောင်ချာ {row.invoiceCount} စောင် • အရေအတွက် {row.itemsCount}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 justify-between sm:justify-end">
                    <p className="font-extrabold text-emerald-700 text-base">{formatMMK(row.totalSales)}</p>
                    {isOwner && (
                      <button
                        onClick={() => { setBonusTarget(row); setBonusAmt('30000'); }}
                        className="px-3 py-1.5 rounded-xl bg-plum-900 text-white font-bold text-xs flex items-center gap-1 hover:bg-plum-800"
                      >
                        <Gift className="w-3.5 h-3.5 text-rosegold-300" /> Bonus ပေးမည်
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: Staff Management (Multi-Branch Assignment + Dual Login) */}
      {tab === 'staff' && isManagerOrOwner && (
        <div className="bg-white rounded-2xl border border-ivory-300 p-4 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-bold text-plum-900">ဝန်ထမ်း အကောင့်များ ({uniqueStaff.length})</h3>
              <p className="text-xs text-slate-500">Shop Code: <strong className="font-mono">{shop?.shopCode}</strong></p>
            </div>
            {isOwner && (
              <button
                onClick={() => { setNewAssignedBranches([branchId]); setStaffModal(true); }}
                className="px-3.5 py-2 rounded-xl bg-plum-900 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> ဝန်ထမ်းအသစ် ထည့်
              </button>
            )}
          </div>

          <div className="divide-y divide-ivory-200">
            {uniqueStaff.map((m) => {
              const rate = getEffectiveRate(m.uid, getMonthStr());
              const pa = m.paymentAccounts || {};
              return (
                <div key={m.uid} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="space-y-0.5">
                    <p className="font-bold text-plum-900 text-sm">
                      {m.displayName} <span className="font-mono text-xs text-slate-500">({m.loginId})</span>
                      {m.googleEmail && <span className="ml-1.5 text-[10px] px-2 py-0.5 rounded bg-blue-50 text-blue-700">Google: {m.googleEmail}</span>}
                    </p>
                    <p className="text-slate-600">
                      {ROLE_LABELS[m.role] || m.role} • ဆိုင်ခွဲ: <strong>{getBranchNamesLabel(m.assignedBranchIds)}</strong>
                    </p>
                    <p className="text-slate-500">
                      လစာ: <strong>{formatMMK(rate.baseSalary)}</strong> • Commission: <strong>{rate.commissionPercent || 0}%</strong>
                      {pa.kpayPhone ? ` • KPay: ${pa.kpayPhone}` : ''}
                    </p>
                  </div>
                  {isOwner && m.role !== 'owner' && (
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        onClick={() => { setBranchEditStaff(m); setEditAssignedBranches(m.assignedBranchIds || ['main']); }}
                        className="px-2.5 py-1.5 rounded-lg bg-ivory-200 text-plum-900 font-semibold flex items-center gap-1"
                      >
                        <GitBranch className="w-3.5 h-3.5" /> ဆိုင်ခွဲ
                      </button>
                      <button
                        onClick={() => { setRateModalStaff(m); setRateSalary(String(rate.baseSalary || 0)); setRateComm(String(rate.commissionPercent || 0)); setRateEffectiveFrom(today); }}
                        className="px-2.5 py-1.5 rounded-lg bg-rosegold-100 text-plum-900 font-semibold"
                      >
                        လစာနှုန်းပြင်
                      </button>
                      <button onClick={() => handleToggleStaffStatus(m)} className={`px-2.5 py-1.5 rounded-lg font-semibold flex items-center gap-1 ${m.status === 'active' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'}`}>
                        {m.status === 'active' ? <Ban className="w-3.5 h-3.5" /> : <CheckCircle className="w-3.5 h-3.5" />}
                        {m.status === 'active' ? 'ပိတ်ထား' : 'ပြန်ဖွင့်'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 5: Payroll & Commission */}
      {tab === 'payroll' && (
        <div className="bg-white rounded-2xl border border-ivory-300 p-4 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-plum-900">လစဉ်လစာရှင်းတမ်း (KPay / Bank / Cash)</h3>
              <input type="month" value={selectedMonth} onChange={(e) => setSelectedMonth(e.target.value)} className="px-2.5 py-1.5 border border-ivory-300 rounded-xl text-xs font-bold" />
            </div>
            {isOwner && (
              <button
                onClick={() =>
                  exportToExcel(
                    [{
                      name: `Payroll_${selectedMonth}`,
                      rows: payrolls.filter((p) => p.month === selectedMonth).map((p) => ({
                        Month: p.month, Staff: p.staffName, BaseSalary: toInt(p.baseSalarySnapshot),
                        Commission: toInt(p.commissionAmount), Bonus: toInt(p.bonus), Deduction: toInt(p.unpaidLeaveDeduction),
                        NetPaidMMK: toInt(p.netPayable), Method: p.paymentMethod, Ref: p.paymentRef || '',
                      })),
                    }],
                    `${shop?.shopCode || 'SC'}_Payroll_${selectedMonth}`
                  )
                }
                className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold flex items-center gap-1"
              >
                <FileSpreadsheet className="w-4 h-4" /> Excel
              </button>
            )}
          </div>

          <div className="space-y-2.5">
            {(isOwner ? uniqueStaff : [userProfile]).map((m) => {
              const info = getStaffPayrollPreview(m);
              return (
                <div key={m.uid} className="p-3.5 rounded-xl bg-ivory-100 border border-ivory-300 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
                  <div className="space-y-0.5">
                    <p className="font-bold text-plum-900 text-sm">{m.displayName} ({ROLE_LABELS[m.role] || m.role})</p>
                    <p className="text-slate-600">
                      အခြေခံလစာ: <strong>{formatMMK(info.rate.baseSalary)}</strong> • အရောင်း: {formatMMK(info.staffSalesTotal)} • Commission ({info.rate.commissionPercent || 0}%): <strong>{formatMMK(info.commissionAmount)}</strong>
                    </p>
                    {info.unpaidLeaveDays > 0 && <p className="text-amber-800">လစာမဲ့ခွင့် {info.unpaidLeaveDays} ရက် (ဖြတ်ရန်: {formatMMK(info.suggestedDeduction)})</p>}
                  </div>
                  <div>
                    {info.paidRecord ? (
                      <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                        ရှင်းပြီး • {formatMMK(info.paidRecord.netPayable)} ({info.paidRecord.paymentMethod})
                      </span>
                    ) : isOwner ? (
                      <button
                        onClick={() => { setPayStaff(m); setPayBonus('0'); setPayDeduction(String(info.suggestedDeduction)); setPayMethod('kpay'); setPayRef(''); }}
                        className="px-4 py-2 rounded-xl bg-plum-900 text-white font-semibold"
                      >
                        လစာရှင်းမည်
                      </button>
                    ) : (
                      <span className="px-3 py-1 rounded-full bg-ivory-200 text-slate-600 font-semibold">မရှင်းရသေး</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 6: My Payment Accounts */}
      {tab === 'my_payment' && (
        <form onSubmit={handleSaveMyPaymentAccounts} className="bg-white rounded-2xl border border-ivory-300 p-5 shadow-sm space-y-4 max-w-xl">
          <div>
            <h3 className="font-bold text-plum-900 text-base">ကိုယ်ပိုင် လစာလက်ခံမည့် KPay / Wave / Bank အကောင့်များ</h3>
            <p className="text-xs text-slate-500 mt-0.5">ဆိုင်ပိုင်ရှင်မှ လစာလွှဲပေးရာတွင် ၁ ချက်နှိပ် Copy ကူး၍ လွှဲပေးနိုင်ရန် ဖြည့်ထားပါ။</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">KBZPay ဖုန်းနံပါတ်</label>
              <input value={myKpayPhone} onChange={(e) => setMyKpayPhone(e.target.value)} placeholder="09-..." className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">KBZPay အကောင့်အမည်</label>
              <input value={myKpayName} onChange={(e) => setMyKpayName(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-600 mb-1">WavePay ဖုန်းနံပါတ်</label>
              <input value={myWavePhone} onChange={(e) => setMyWavePhone(e.target.value)} placeholder="09-..." className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">ဘဏ်အမည် (KBZ / AYA / CB / UAB)</label>
              <input value={myBankName} onChange={(e) => setMyBankName(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">ဘဏ်အကောင့်နံပါတ်</label>
              <input value={myBankNo} onChange={(e) => setMyBankNo(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-600 mb-1">ဘဏ်အကောင့်ပိုင်ရှင်အမည်</label>
              <input value={myBankAccName} onChange={(e) => setMyBankAccName(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
            </div>
          </div>
          <button type="submit" className="px-5 py-2.5 rounded-xl bg-plum-900 text-white font-semibold text-sm">သိမ်းဆည်းမည်</button>
        </form>
      )}

      {/* Create Staff Modal */}
      {staffModal && (
        <div className="fixed inset-0 z-50 bg-plum-950/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-3 my-6">
            <div className="flex justify-between items-center pb-2 border-b border-ivory-200">
              <h3 className="font-bold text-plum-900">ဝန်ထမ်းအကောင့်အသစ် ဖန်တီးရန်</h3>
              <button onClick={() => setStaffModal(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handleCreateStaff} className="space-y-3">
              <input required value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="ဝန်ထမ်းအမည် *" className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              <select value={newRole} onChange={(e) => setNewRole(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl bg-white">
                <option value="cashier">Sales / Cashier (သီးသန့်ဆိုင်ခွဲ ၁ ခု)</option>
                <option value="branch_manager">Branch Manager (သီးသန့်ဆိုင်ခွဲ ၁ ခု မန်နေဂျာ)</option>
                <option value="area_manager">Area Manager (ဆိုင်ခွဲများစွာ စီမံခွင့်)</option>
              </select>

              <div className="bg-ivory-100 border border-ivory-300 rounded-xl p-3 space-y-1.5">
                <p className="text-xs font-bold text-plum-900">တာဝန်ကျ ဆိုင်ခွဲ ရွေးချယ်ပါ</p>
                {branches.map((b) => (
                  <label key={b.id} className="flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type={newRole === 'area_manager' ? 'checkbox' : 'radio'}
                      name="assignBranch"
                      checked={newAssignedBranches.includes(b.id)}
                      onChange={() => {
                        if (newRole === 'area_manager') {
                          setNewAssignedBranches((prev) =>
                            prev.includes(b.id) ? prev.filter((x) => x !== b.id) : [...prev, b.id]
                          );
                        } else {
                          setNewAssignedBranches([b.id]);
                        }
                      }}
                    />
                    <span>{b.name} ({b.code})</span>
                  </label>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input required value={newLoginId} onChange={(e) => setNewLoginId(e.target.value)} placeholder="Login ID (e.g. staff1)" className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
                <input required minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Password (6+ လုံး)" className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-plum-700">Google Gmail (Optional — Google ဖြင့်ပါ ဝင်နိုင်ရန်)</label>
                <input type="email" value={newGoogleEmail} onChange={(e) => setNewGoogleEmail(e.target.value)} placeholder="staff@gmail.com" className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-semibold text-slate-600">အခြေခံလစာ (Ks)</label>
                  <input type="number" value={newBaseSalary} onChange={(e) => setNewBaseSalary(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600">Commission (%)</label>
                  <input type="number" step="0.1" value={newCommPercent} onChange={(e) => setNewCommPercent(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
                </div>
              </div>
              <button type="submit" disabled={busy} className="w-full py-2.5 rounded-xl bg-plum-900 text-white font-semibold">
                {busy ? 'ဖန်တီးနေသည်...' : 'ဝန်ထမ်းအကောင့် ဖန်တီးမည်'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Edit Staff Branch Assignment Modal */}
      {branchEditStaff && (
        <div className="fixed inset-0 z-50 bg-plum-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl space-y-3">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold text-plum-900 text-sm">ဆိုင်ခွဲတာဝန် ပြောင်းရန် — {branchEditStaff.displayName}</h3>
              <button onClick={() => setBranchEditStaff(null)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handleSaveBranchAssignment} className="space-y-2.5 text-xs">
              {branches.map((b) => (
                <label key={b.id} className="flex items-center gap-2 p-2.5 rounded-xl bg-ivory-100 border border-ivory-300 cursor-pointer">
                  <input
                    type={branchEditStaff.role === 'area_manager' ? 'checkbox' : 'radio'}
                    name="editBr"
                    checked={editAssignedBranches.includes(b.id)}
                    onChange={() => {
                      if (branchEditStaff.role === 'area_manager') {
                        setEditAssignedBranches((prev) =>
                          prev.includes(b.id) ? prev.filter((x) => x !== b.id) : [...prev, b.id]
                        );
                      } else {
                        setEditAssignedBranches([b.id]);
                      }
                    }}
                  />
                  <span className="font-semibold text-plum-900">{b.name} ({b.code})</span>
                </label>
              ))}
              <button type="submit" className="w-full py-2.5 rounded-xl bg-plum-900 text-white font-semibold text-sm">သိမ်းဆည်းမည်</button>
            </form>
          </div>
        </div>
      )}

      {/* Rate Versioning Modal */}
      {rateModalStaff && (
        <div className="fixed inset-0 z-50 bg-plum-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl space-y-3">
            <div className="flex justify-between items-center pb-2 border-b">
              <h3 className="font-bold text-plum-900">လစာနှုန်းထားအသစ် ({rateModalStaff.displayName})</h3>
              <button onClick={() => setRateModalStaff(null)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handleAddRateVersion} className="space-y-3">
              <input type="date" required value={rateEffectiveFrom} onChange={(e) => setRateEffectiveFrom(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              <input type="number" required value={rateSalary} onChange={(e) => setRateSalary(e.target.value)} placeholder="အခြေခံလစာ (Ks)" className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              <input type="number" step="0.1" value={rateComm} onChange={(e) => setRateComm(e.target.value)} placeholder="Commission (%)" className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              <button type="submit" className="w-full py-2.5 rounded-xl bg-plum-900 text-white font-semibold">သိမ်းမည်</button>
            </form>
          </div>
        </div>
      )}

      {/* Pay Salary Modal */}
      {payStaff && (
        <div className="fixed inset-0 z-50 bg-plum-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-3">
            <div className="flex justify-between items-center pb-2 border-b">
              <h3 className="font-bold text-plum-900">လစာရှင်းမည် — {payStaff.displayName}</h3>
              <button onClick={() => setPayStaff(null)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <div className="bg-rosegold-50 border border-rosegold-200 rounded-xl p-3 text-xs space-y-1.5">
              <p className="font-bold text-plum-900">ဝန်ထမ်း၏ လစာလက်ခံအကောင့်များ</p>
              {payStaff.paymentAccounts?.kpayPhone && (
                <div className="flex items-center justify-between">
                  <span>KPay: <strong>{payStaff.paymentAccounts.kpayPhone}</strong> ({payStaff.paymentAccounts.kpayName})</span>
                  <button type="button" onClick={() => copyText(payStaff.paymentAccounts.kpayPhone)} className="text-plum-800 font-bold flex items-center gap-0.5"><Copy className="w-3 h-3" /> Copy</button>
                </div>
              )}
              {payStaff.paymentAccounts?.wavePhone && (
                <div className="flex items-center justify-between">
                  <span>Wave: <strong>{payStaff.paymentAccounts.wavePhone}</strong></span>
                  <button type="button" onClick={() => copyText(payStaff.paymentAccounts.wavePhone)} className="text-plum-800 font-bold flex items-center gap-0.5"><Copy className="w-3 h-3" /> Copy</button>
                </div>
              )}
              {payStaff.paymentAccounts?.bankAccountNo && (
                <div className="flex items-center justify-between">
                  <span>{payStaff.paymentAccounts.bankName}: <strong>{payStaff.paymentAccounts.bankAccountNo}</strong></span>
                  <button type="button" onClick={() => copyText(payStaff.paymentAccounts.bankAccountNo)} className="text-plum-800 font-bold flex items-center gap-0.5"><Copy className="w-3 h-3" /> Copy</button>
                </div>
              )}
              {!payStaff.paymentAccounts?.kpayPhone && !payStaff.paymentAccounts?.bankAccountNo && (
                <p className="text-slate-500">ဝန်ထမ်းဘက်မှ KPay/Bank မဖြည့်ရသေးပါ (Cash ဖြင့် ရှင်းနိုင်သည်)။</p>
              )}
            </div>
            <form onSubmit={handlePaySalary} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-semibold text-slate-600">Bonus (Ks)</label>
                  <input type="number" value={payBonus} onChange={(e) => setPayBonus(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
                </div>
                <div>
                  <label className="font-semibold text-slate-600">ဖြတ်တောက်ငွေ (Ks)</label>
                  <input type="number" value={payDeduction} onChange={(e) => setPayDeduction(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
                </div>
              </div>
              <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl bg-white">
                {enabledPayMethods.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
              <input value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="KPay / Bank Transaction Ref (Optional)" className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold text-sm">
                လစာရှင်းပြီး Notification ပို့မည်
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Quick Bonus Modal */}
      {bonusTarget && (
        <div className="fixed inset-0 z-50 bg-plum-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl space-y-3">
            <div className="flex justify-between items-center pb-2 border-b">
              <h3 className="font-bold text-plum-900">Bonus ချီးမြှင့်မည် — {bonusTarget.name}</h3>
              <button onClick={() => setBonusTarget(null)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handleGiveBonus} className="space-y-3 text-xs">
              <input type="number" required min={1} value={bonusAmt} onChange={(e) => setBonusAmt(e.target.value)} placeholder="Bonus ပမာဏ (Ks)" className="w-full px-3 py-2 border border-ivory-300 rounded-xl font-bold" />
              <select value={bonusMethod} onChange={(e) => setBonusMethod(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl bg-white">
                {enabledPayMethods.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
              <input value={bonusNote} onChange={(e) => setBonusNote(e.target.value)} placeholder="မှတ်ချက်" className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              <button type="submit" className="w-full py-2.5 rounded-xl bg-plum-900 text-white font-bold text-sm">Bonus ပေးပြီး Notification ပို့မည်</button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
