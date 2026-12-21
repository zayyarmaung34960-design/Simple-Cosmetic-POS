import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  arrayUnion,
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
} from 'firebase/firestore';
import { Bell, CheckCheck, X } from 'lucide-react';
import { db } from '../firebase/firebase.js';
import { useAuth } from '../contexts/AuthContext.jsx';
import { formatDateTime } from '../utils/formatters.js';
import { requestSystemNotiPermission, showSystemNotification } from '../utils/notifications.js';

export default function NotificationBell() {
  const { shop, userProfile, isOwner, isManagerOrOwner, accessibleBranches } = useAuth();
  const [notis, setNotis] = useState([]);
  const [open, setOpen] = useState(false);
  const [banner, setBanner] = useState(null);
  const initializedRef = useRef(false);
  const seenIdsRef = useRef(new Set());

  useEffect(() => {
    requestSystemNotiPermission();
  }, []);

  useEffect(() => {
    if (!shop?.id || !userProfile?.uid) return;
    initializedRef.current = false;
    seenIdsRef.current = new Set();

    const q = query(
      collection(db, 'shops', shop.id, 'notifications'),
      orderBy('createdAt', 'desc'),
      limit(50)
    );

    const allowedBranchIds = new Set(accessibleBranches.map((b) => b.id));

    const unsub = onSnapshot(
      q,
      (snap) => {
        const all = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        const relevant = all.filter((n) => {
          if (n.targetUid) return n.targetUid === userProfile.uid || n.targetUid === userProfile.linkedStaffUid;
          if (!isOwner && n.branchId && !allowedBranchIds.has(n.branchId)) return false;
          if (n.targetRole === 'all') return true;
          if (n.targetRole === 'managers') return isManagerOrOwner;
          return n.targetRole === userProfile.role;
        });

        if (!initializedRef.current) {
          relevant.forEach((n) => seenIdsRef.current.add(n.id));
          initializedRef.current = true;
        } else {
          for (const n of relevant) {
            if (!seenIdsRef.current.has(n.id)) {
              seenIdsRef.current.add(n.id);
              const alreadyRead = (n.readBy || []).includes(userProfile.uid);
              if (!alreadyRead) {
                showSystemNotification(n.title, n.message);
                setBanner(n);
                setTimeout(() => setBanner((prev) => (prev?.id === n.id ? null : prev)), 5000);
              }
            }
          }
        }
        setNotis(relevant);
      },
      (err) => console.warn('Noti listener:', err?.message)
    );

    return () => unsub();
  }, [shop?.id, userProfile?.uid, userProfile?.role, userProfile?.linkedStaffUid, isOwner, isManagerOrOwner, accessibleBranches]);

  const unreadCount = useMemo(
    () => notis.filter((n) => !(n.readBy || []).includes(userProfile?.uid)).length,
    [notis, userProfile?.uid]
  );

  const markAsRead = async (noti) => {
    if (!shop?.id || !userProfile?.uid) return;
    if ((noti.readBy || []).includes(userProfile.uid)) return;
    await updateDoc(doc(db, 'shops', shop.id, 'notifications', noti.id), {
      readBy: arrayUnion(userProfile.uid),
    }).catch(() => {});
  };

  const markAllRead = async () => {
    const unread = notis.filter((n) => !(n.readBy || []).includes(userProfile?.uid));
    for (const n of unread) {
      await markAsRead(n);
    }
  };

  return (
    <>
      {banner && (
        <div className="fixed top-14 right-3 left-3 sm:left-auto sm:w-96 z-50 bg-plum-950 text-white p-3.5 rounded-2xl shadow-2xl border border-rosegold-400/50 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-bold text-xs text-rosegold-300">{banner.title}</p>
            <p className="text-xs text-ivory-100 mt-0.5 leading-snug">{banner.message}</p>
          </div>
          <button onClick={() => setBanner(null)} className="text-slate-400 hover:text-white shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <button
        onClick={() => setOpen(true)}
        className="relative p-2 rounded-xl bg-white/10 lg:bg-ivory-200 text-white lg:text-plum-900 hover:opacity-90"
        title="အသိပေးချက်များ"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 bg-plum-950/60 backdrop-blur-sm flex items-start justify-end p-3 sm:p-4">
          <div className="bg-white rounded-2xl w-full max-w-sm max-h-[82vh] flex flex-col shadow-2xl overflow-hidden text-plum-900">
            <div className="px-4 py-3 bg-plum-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-sm">
                <Bell className="w-4 h-4 text-rosegold-300" />
                <span>အသိပေးချက်များ ({unreadCount})</span>
              </div>
              <div className="flex items-center gap-2">
                {unreadCount > 0 && (
                  <button onClick={markAllRead} className="text-[11px] text-rosegold-300 hover:underline flex items-center gap-1">
                    <CheckCheck className="w-3.5 h-3.5" /> အားလုံးဖတ်ပြီး
                  </button>
                )}
                <button onClick={() => setOpen(false)} className="p-1 hover:bg-white/10 rounded-lg">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto divide-y divide-ivory-200 flex-1">
              {notis.length === 0 ? (
                <p className="text-center text-xs text-slate-400 py-10">အသိပေးချက် မရှိသေးပါ။</p>
              ) : (
                notis.map((n) => {
                  const isRead = (n.readBy || []).includes(userProfile?.uid);
                  return (
                    <div
                      key={n.id}
                      onClick={() => markAsRead(n)}
                      className={`p-3.5 cursor-pointer transition ${isRead ? 'bg-white' : 'bg-rosegold-50/70'}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className={`text-xs font-bold ${isRead ? 'text-slate-700' : 'text-plum-900'}`}>
                          {!isRead && <span className="inline-block w-2 h-2 rounded-full bg-rosegold-600 mr-1.5" />}
                          {n.title}
                        </p>
                        <span className="text-[10px] text-slate-400 shrink-0">{formatDateTime(n.createdAt)}</span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed">{n.message}</p>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
