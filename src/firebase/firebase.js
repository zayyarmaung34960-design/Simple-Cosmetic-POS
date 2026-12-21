import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  signOut as fbSignOut,
} from 'firebase/auth';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import { INTERNAL_EMAIL_DOMAIN } from '../config/constants.js';

// Replace these values with your Firebase Project Web App Config from Firebase Console -> Project Settings
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'REPLACE_WITH_YOUR_API_KEY',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'REPLACE_WITH_YOUR_AUTH_DOMAIN',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'REPLACE_WITH_YOUR_PROJECT_ID',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'REPLACE_WITH_YOUR_STORAGE_BUCKET',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || 'REPLACE_WITH_YOUR_SENDER_ID',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || 'REPLACE_WITH_YOUR_APP_ID',
};

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
export const auth = getAuth(app);

export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager(),
  }),
});

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

/**
 * Sanitizes loginId and shopCode to pure lowercase ASCII so Firebase Auth never rejects
 * spaces or Myanmar characters when creating accounts.
 */
export function sanitizeLoginId(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '');
}

export function buildInternalEmail(loginId, shopCode) {
  const cleanId = sanitizeLoginId(loginId);
  const cleanShop = String(shopCode || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  if (!cleanId || !cleanShop) {
    throw new Error('Shop Code နှင့် Login ID ကို အင်္ဂလိပ်အက္ခရာ/ဂဏန်းဖြင့် မှန်ကန်စွာ ဖြည့်ပါ။');
  }
  return `${cleanId}.${cleanShop}@${INTERNAL_EMAIL_DOMAIN}`;
}

/**
 * Creates a new Owner/Staff Email+Password account using an isolated secondary Firebase App
 * so the currently signed-in Founder or Owner is NOT signed out.
 */
export async function createAccountWithSecondaryAuth(email, password) {
  const secName = `secondary_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const secApp = initializeApp(firebaseConfig, secName);
  const secAuth = getAuth(secApp);
  try {
    const cred = await createUserWithEmailAndPassword(secAuth, email, password);
    const uid = cred.user.uid;
    await fbSignOut(secAuth);
    return { uid, email };
  } finally {
    // Cleanup handled safely by garbage collection
  }
}
