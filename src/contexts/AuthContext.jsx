import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, googleProvider, buildInternalEmail } from '../firebase/firebase.js';
import {
  DEFAULT_MANAGER_PERMISSIONS,
  FOUNDER_EMAIL,
  ROLES,
  SUPPORT_CONTACT,
  mergeCustomizer,
} from '../config/constants.js';

const AuthContext = createContext(null);
const NativeGoogleAuth = registerPlugin('NativeGoogleAuth');

export function AuthProvider({ children }) {
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [shop, setShop] = useState(null);
  const [branches, setBranches] = useState([]);
  const [activeBranchId, setActiveBranchId] = useState(() => localStorage.getItem('sc_active_branch') || 'ALL');
  const [globalConfig, setGlobalConfig] = useState({
    founderName: SUPPORT_CONTACT.name,
    founderPhone: SUPPORT_CONTACT.phone,
    founderViber: SUPPORT_CONTACT.viber,
    announcement: '',
  });
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState('');
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Helper: Check pending owner_invites / staff_invites and claim or auto-recover stale shopId
  const tryClaimPendingInvite = async (fbUser, emailLower, existingUserData = null) => {
    if (!fbUser?.emailVerified || !emailLower) return false;
    const userRef = doc(db, 'users', fbUser.uid);

    // 1. Check owner_invites
    const ownerInviteRef = doc(db, 'owner_invites', emailLower);
    const ownerInviteSnap = await getDoc(ownerInviteRef);
    if (ownerInviteSnap.exists() && ownerInviteSnap.data().status === 'pending') {
      const invite = ownerInviteSnap.data();
      await setDoc(
        userRef,
        {
          uid: fbUser.uid,
          role: ROLES.OWNER,
          shopId: invite.shopId,
          shopCode: invite.shopCode || '',
          assignedBranchIds: ['ALL'],
          loginId: emailLower,
          email: emailLower,
          googleEmail: emailLower,
          displayName: invite.ownerName || fbUser.displayName || 'Shop Owner',
          status: 'active',
          isDeleted: false,
          updatedAt: serverTimestamp(),
          ...(existingUserData ? {} : { createdAt: serverTimestamp() }),
        },
        { merge: true }
      );
      await updateDoc(ownerInviteRef, {
        status: 'claimed',
        claimedUid: fbUser.uid,
        claimedAt: serverTimestamp(),
      });
      return true;
    }

    // 2. Check staff_invites (Dual Login for Branch/Area Manager & Cashier)
    const staffInviteRef = doc(db, 'staff_invites', emailLower);
    const staffInviteSnap = await getDoc(staffInviteRef);
    if (staffInviteSnap.exists() && staffInviteSnap.data().status === 'pending') {
      const invite = staffInviteSnap.data();
      await setDoc(
        userRef,
        {
          uid: fbUser.uid,
          role: invite.role || ROLES.CASHIER,
          shopId: invite.shopId,
          shopCode: invite.shopCode || '',
          assignedBranchIds: invite.assignedBranchIds || ['main'],
          loginId: invite.loginId || emailLower,
          email: emailLower,
          googleEmail: emailLower,
          linkedStaffUid: invite.primaryUid || fbUser.uid,
          displayName: invite.displayName || fbUser.displayName || 'Staff',
          paymentAccounts: invite.paymentAccounts || {
            kpayPhone: '',
            kpayName: '',
            wavePhone: '',
            bankName: '',
            bankAccountNo: '',
            bankAccountName: '',
          },
          status: 'active',
          isDeleted: false,
          updatedAt: serverTimestamp(),
          ...(existingUserData ? {} : { createdAt: serverTimestamp() }),
        },
        { merge: true }
      );
      await updateDoc(staffInviteRef, {
        status: 'claimed',
        claimedUid: fbUser.uid,
        claimedAt: serverTimestamp(),
      });
      return true;
    }

    return false;
  };

  useEffect(() => {
    let unsubProfile = null;
    let unsubShop = null;
    let unsubBranches = null;
    let unsubGlobal = null;

    const cleanupSubs = () => {
      if (unsubProfile) { unsubProfile(); unsubProfile = null; }
      if (unsubShop) { unsubShop(); unsubShop = null; }
      if (unsubBranches) { unsubBranches(); unsubBranches = null; }
      if (unsubGlobal) { unsubGlobal(); unsubGlobal = null; }
    };

    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      cleanupSubs();
      setAuthError('');

      if (!fbUser) {
        setFirebaseUser(null);
        setUserProfile(null);
        setShop(null);
        setBranches([]);
        setLoading(false);
        return;
      }

      setFirebaseUser(fbUser);
      setLoading(true);

      unsubGlobal = onSnapshot(
        doc(db, 'system_config', 'global'),
        (snap) => {
          if (snap.exists()) {
            setGlobalConfig((prev) => ({ ...prev, ...snap.data() }));
          }
        },
        () => {}
      );

      const emailLower = (fbUser.email || '').toLowerCase();

      // Founder Login (Google Only)
      if (emailLower === FOUNDER_EMAIL.toLowerCase() && fbUser.emailVerified) {
        const founderRef = doc(db, 'users', fbUser.uid);
        try {
          const existing = await getDoc(founderRef);
          if (!existing.exists()) {
            await setDoc(founderRef, {
              uid: fbUser.uid,
              role: ROLES.FOUNDER,
              shopId: null,
              shopCode: null,
              loginId: 'founder',
              email: emailLower,
              displayName: fbUser.displayName || 'Founder',
              status: 'active',
              isDeleted: false,
              createdAt: serverTimestamp(),
            });
          }
        } catch (err) {
          console.error('Founder init error:', err);
        }

        setUserProfile({
          uid: fbUser.uid,
          role: ROLES.FOUNDER,
          shopId: null,
          email: emailLower,
          displayName: fbUser.displayName || 'Founder',
          status: 'active',
          isDeleted: false,
        });
        setShop(null);
        setBranches([]);
        setLoading(false);
        return;
      }

      try {
        const userRef = doc(db, 'users', fbUser.uid);
        let userSnap = await getDoc(userRef);

        if (!userSnap.exists()) {
          const claimed = await tryClaimPendingInvite(fbUser, emailLower, null);
          if (claimed) userSnap = await getDoc(userRef);
        } else {
          // AUTO-RECOVERY FIX: If user doc exists but linked shop was deleted/missing, check for new pending invite!
          const uData = userSnap.data();
          if (uData?.shopId) {
            const linkedShopSnap = await getDoc(doc(db, 'shops', uData.shopId)).catch(() => null);
            const shopGone = !linkedShopSnap || !linkedShopSnap.exists() || linkedShopSnap.data()?.isDeleted;
            if (shopGone || uData.isDeleted || uData.status !== 'active') {
              const recovered = await tryClaimPendingInvite(fbUser, emailLower, uData);
              if (recovered) userSnap = await getDoc(userRef);
            }
          }
        }

        if (!userSnap.exists()) {
          setAuthError('ဤအကောင့်သည် စနစ်ထဲတွင် မှတ်ပုံတင်ထားခြင်း မရှိပါ။ Founder သို့မဟုတ် ဆိုင်ပိုင်ရှင်ထံ ဆက်သွယ်ပါ။');
          setUserProfile(null);
          setShop(null);
          setLoading(false);
          return;
        }

        unsubProfile = onSnapshot(
          userRef,
          (snap) => {
            if (!snap.exists()) {
              setUserProfile(null);
              setLoading(false);
              return;
            }
            const pData = { uid: fbUser.uid, ...snap.data() };
            setUserProfile(pData);

            if (pData.shopId && !unsubShop) {
              unsubShop = onSnapshot(
                doc(db, 'shops', pData.shopId),
                (shopSnap) => {
                  if (shopSnap.exists()) {
                    setShop({ id: shopSnap.id, ...shopSnap.data() });
                  } else {
                    setShop(null);
                  }
                  setLoading(false);
                },
                (err) => {
                  console.error('Shop listen error:', err);
                  setLoading(false);
                }
              );

              unsubBranches = onSnapshot(
                collection(db, 'shops', pData.shopId, 'branches'),
                (brSnap) => {
                  const list = brSnap.docs
                    .map((d) => ({ id: d.id, ...d.data() }))
                    .filter((b) => !b.isDeleted);
                  if (list.length === 0) {
                    setBranches([{ id: 'main', name: 'Main Branch (ပင်မဆိုင်)', code: 'M', isMain: true, status: 'active' }]);
                  } else {
                    list.sort((a, b) => (b.isMain ? 1 : 0) - (a.isMain ? 1 : 0));
                    setBranches(list);
                  }
                },
                () => {
                  setBranches([{ id: 'main', name: 'Main Branch (ပင်မဆိုင်)', code: 'M', isMain: true, status: 'active' }]);
                }
              );
            } else if (!pData.shopId) {
              setLoading(false);
            }
          },
          (err) => {
            console.error('Profile listen error:', err);
            setAuthError('အကောင့်အချက်အလက် ဖတ်ယူရာတွင် အမှားဖြစ်ပွားပါသည်။');
            setLoading(false);
          }
        );
      } catch (err) {
        console.error('Auth error:', err);
        setAuthError(err.message || 'ဝင်ရောက်ရာတွင် အမှားဖြစ်ပွားပါသည်။');
        setLoading(false);
      }
    });

    return () => {
      cleanupSubs();
      unsubAuth();
    };
  }, []);

  const isFounder = userProfile?.role === ROLES.FOUNDER;
  const isOwner = userProfile?.role === ROLES.OWNER;
  const isAreaManager = userProfile?.role === ROLES.AREA_MANAGER;
  const isBranchManager = userProfile?.role === ROLES.BRANCH_MANAGER;
  const isCashier = userProfile?.role === ROLES.CASHIER;
  const isManagerOrOwner = isOwner || isAreaManager || isBranchManager;

  // Accessible branches strictly enforced by role & assignedBranchIds
  const accessibleBranches = useMemo(() => {
    const activeOnly = branches.filter((b) => b.status !== 'inactive');
    if (isOwner || isFounder) return activeOnly;
    const assigned = userProfile?.assignedBranchIds || ['main'];
    if (assigned.includes('ALL')) return activeOnly;
    const matched = activeOnly.filter((b) => assigned.includes(b.id));
    return matched.length > 0 ? matched : activeOnly.slice(0, 1);
  }, [branches, isOwner, isFounder, userProfile?.assignedBranchIds]);

  const canViewAllBranches = isOwner || (isAreaManager && accessibleBranches.length > 1);

  // Keep activeBranchId valid for the logged-in user's scope
  useEffect(() => {
    if (accessibleBranches.length === 0) return;
    if (activeBranchId === 'ALL' && canViewAllBranches) return;
    const exists = accessibleBranches.some((b) => b.id === activeBranchId);
    if (!exists) {
      const nextId = accessibleBranches[0].id;
      setActiveBranchId(nextId);
      localStorage.setItem('sc_active_branch', nextId);
    }
  }, [accessibleBranches, activeBranchId, canViewAllBranches]);

  const selectBranch = (branchId) => {
    setActiveBranchId(branchId);
    localStorage.setItem('sc_active_branch', branchId);
  };

  // Resolved operational branch (for POS/Stock writes when user is on 'ALL', falls back to Main Branch)
  const activeBranch = useMemo(() => {
    if (activeBranchId === 'ALL') return accessibleBranches[0] || { id: 'main', name: 'Main Branch', code: 'M' };
    return accessibleBranches.find((b) => b.id === activeBranchId) || accessibleBranches[0] || { id: 'main', name: 'Main Branch', code: 'M' };
  }, [accessibleBranches, activeBranchId]);

  const customizer = useMemo(() => mergeCustomizer(shop?.customizer), [shop?.customizer]);

  // Branch-scoped granular permission resolver
  const can = (permissionKey, targetBranchId = null) => {
    if (isOwner || isFounder) return true;
    if (!isAreaManager && !isBranchManager) return false;
    const brId = targetBranchId || activeBranch?.id;
    const globalPerms = { ...DEFAULT_MANAGER_PERMISSIONS, ...(shop?.managerPermissions || {}) };
    const branchOverride = shop?.branchPermissionOverrides?.[brId] || {};
    const userOverride = userProfile?.permissionOverrides || {};
    const merged = { ...globalPerms, ...branchOverride, ...userOverride };
    return Boolean(merged[permissionKey]);
  };

  const loginWithGoogle = async () => {
    setAuthError('');
    try {
      if (Capacitor.isNativePlatform()) {
        const res = await NativeGoogleAuth.signIn();
        if (!res?.idToken) {
          throw new Error('Google ID Token မရရှိပါ။ SHA-1 ကို Firebase Console ထဲ ထည့်ပေးပါ။');
        }
        const credential = GoogleAuthProvider.credential(res.idToken);
        await signInWithCredential(auth, credential);
      } else {
        await signInWithPopup(auth, googleProvider);
      }
    } catch (err) {
      const code = err?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === '12501' || code === 'CANCELLED') {
        setAuthError('Google ဝင်ရောက်ခြင်းကို ပိတ်လိုက်ပါသည်။');
      } else if (code === 'auth/unauthorized-domain') {
        setAuthError('ဤ Website Domain ကို Firebase Authorized Domains ထဲ ထည့်ပေးရန် လိုအပ်ပါသည်။');
      } else {
        setAuthError(err?.message || 'Google ဖြင့် ဝင်ရောက်မရပါ။');
      }
      throw err;
    }
  };

  const loginWithIdPassword = async (shopCode, loginId, password) => {
    setAuthError('');
    try {
      const email = loginId.includes('@')
        ? loginId.trim().toLowerCase()
        : buildInternalEmail(loginId, shopCode);
      await signInWithEmailAndPassword(auth, email, password);
    } catch (err) {
      const code = err?.code || '';
      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
        setAuthError('Shop Code၊ Login ID သို့မဟုတ် Password မှားယွင်းနေပါသည်။');
      } else if (code === 'auth/too-many-requests') {
        setAuthError('အကြိမ်ရေများစွာ မှားယွင်းထားသဖြင့် ခဏစောင့်ပြီးမှ ပြန်ဝင်ပါ။');
      } else {
        setAuthError(err?.message || 'ဝင်ရောက်ရာတွင် အမှားဖြစ်ပွားပါသည်။');
      }
      throw err;
    }
  };

  const logout = async () => {
    try {
      if (Capacitor.isNativePlatform()) {
        await NativeGoogleAuth.signOut().catch(() => {});
      }
      await signOut(auth);
    } catch (err) {
      console.error('Sign out error:', err);
    }
  };

  const lockState = useMemo(() => {
    if (!userProfile || isFounder) return { locked: false, reason: '' };
    if (userProfile.isDeleted || userProfile.status !== 'active') {
      return {
        locked: true,
        title: 'အကောင့် ပိတ်ထားပါသည်',
        reason: 'သင့်ဝန်ထမ်းအကောင့်ကို ယာယီပိတ်ထား သို့မဟုတ် ဖျက်သိမ်းထားပါသည်။ ဆိုင်ပိုင်ရှင်ထံ ဆက်သွယ်ပါ။',
      };
    }
    if (!shop) {
      return {
        locked: true,
        title: 'ဆိုင်အချက်အလက် မတွေ့ပါ',
        reason: 'သင့်ဆိုင်အကောင့်ကို ရှာမတွေ့ပါ။ Founder ထံ ဆက်သွယ်စစ်ဆေးပါ။',
      };
    }
    if (shop.isDeleted || shop.status === 'deleted') {
      return {
        locked: true,
        title: 'ဆိုင်အကောင့် ဖျက်သိမ်းထားပါသည်',
        reason: 'ဤဆိုင်အကောင့်ကို Recycle Bin ထဲသို့ ရွှေ့ထားပါသည်။ ပြန်ဖွင့်ရန် Founder ထံ ဆက်သွယ်ပါ။',
      };
    }
    if (shop.status === 'suspended') {
      return {
        locked: true,
        title: 'ဆိုင်အကောင့် ယာယီရပ်ဆိုင်းထားပါသည်',
        reason: 'အကောင့်ပြန်လည်ဖွင့်လှစ်ရန် Founder ထံ ဆက်သွယ်ပေးပါ။',
      };
    }
    const expiryDate = shop.expiryDate?.toDate ? shop.expiryDate.toDate() : null;
    if (expiryDate && expiryDate.getTime() < Date.now()) {
      return {
        locked: true,
        title: 'လစဉ်/နှစ်စဉ် သက်တမ်းကုန်ဆုံးသွားပါပြီ',
        reason: `သက်တမ်းကုန်ဆုံးရက် (${expiryDate.toLocaleDateString('en-GB')}) ကျော်လွန်သွားပါပြီ။ သက်တမ်းတိုးရန် Ph/Viber (${globalConfig.founderPhone || SUPPORT_CONTACT.phone}) သို့ ဆက်သွယ်ပါ။`,
      };
    }
    return { locked: false, reason: '' };
  }, [userProfile, shop, isFounder, globalConfig.founderPhone]);

  const value = {
    firebaseUser,
    userProfile,
    shop,
    branches,
    accessibleBranches,
    activeBranchId,
    activeBranch,
    isAllBranchesView: activeBranchId === 'ALL' && canViewAllBranches,
    canViewAllBranches,
    selectBranch,
    customizer,
    globalConfig,
    loading,
    authError,
    setAuthError,
    isOnline,
    lockState,
    loginWithGoogle,
    loginWithIdPassword,
    logout,
    isFounder,
    isOwner,
    isAreaManager,
    isBranchManager,
    isCashier,
    isManagerOrOwner,
    can,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
