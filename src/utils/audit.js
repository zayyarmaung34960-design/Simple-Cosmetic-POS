import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase/firebase.js';

export async function logAuditEvent({
  shopId,
  branchId = null,
  branchName = '',
  userProfile,
  action,
  targetCollection = '',
  targetId = '',
  summary = '',
  before = null,
  after = null,
}) {
  if (!shopId || !action) return;
  try {
    await addDoc(collection(db, 'shops', shopId, 'audit_logs'), {
      branchId,
      branchName,
      actorUid: userProfile?.uid || 'system',
      actorName: userProfile?.displayName || userProfile?.loginId || 'Unknown',
      actorRole: userProfile?.role || 'unknown',
      action,
      targetCollection,
      targetId,
      summary,
      before,
      after,
      timestamp: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Audit log write failed:', err?.message);
  }
}
