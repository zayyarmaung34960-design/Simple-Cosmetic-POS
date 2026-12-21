import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase/firebase.js';

export function playNotiSound() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1174, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.11, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.24);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
  } catch {
    // Ignore autoplay policy restriction
  }
}

export function playScanBeep() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1420, ctx.currentTime);
    gain.gain.setValueAtTime(0.14, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.09);
  } catch {
    // Ignore
  }
}

export async function requestSystemNotiPermission() {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

export function showSystemNotification(title, body) {
  playNotiSound();
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    try { navigator.vibrate([100, 50, 100]); } catch {}
  }
  if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification(title, { body, icon: './icon.svg' });
    } catch {
      // Fallback handled by in-app toast
    }
  }
}

export async function sendShopNotification({
  shopId,
  branchId = null,
  title,
  message,
  type = 'info',
  targetRole = 'all', // 'all' | 'owner' | 'managers' | 'branch_manager' | 'cashier'
  targetUid = null,
  createdByName = '',
}) {
  if (!shopId || !title) return;
  try {
    await addDoc(collection(db, 'shops', shopId, 'notifications'), {
      branchId,
      title,
      message,
      type,
      targetRole,
      targetUid,
      createdByName,
      readBy: [],
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Notification write failed:', err?.message);
  }
}
