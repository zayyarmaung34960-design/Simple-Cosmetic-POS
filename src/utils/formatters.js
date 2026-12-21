export function toInt(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? Math.round(value) : 0;
  }
  const cleaned = String(value ?? '').replace(/[^0-9.-]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

export function formatMMK(value) {
  const n = toInt(value);
  return `${n.toLocaleString('en-US')} Ks`;
}

export function getTodayStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getMonthStr() {
  return getTodayStr().slice(0, 7);
}

export function formatDateShort(ts) {
  if (!ts) return '-';
  const d = ts?.toDate ? ts.toDate() : new Date(ts);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatDateTime(ts) {
  if (!ts) return '-';
  const d = ts?.toDate ? ts.toDate() : new Date(ts);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Returns number of days until a YYYY-MM-DD expiry date (negative if expired).
 */
export function daysUntilDate(dateStr) {
  if (!dateStr) return null;
  const target = new Date(`${dateStr}T23:59:59`);
  if (Number.isNaN(target.getTime())) return null;
  return Math.ceil((target.getTime() - Date.now()) / 86400000);
}

export function getExpiryStatus(expiryDateStr, thresholds = { critical: 30, warning: 60, notice: 90 }) {
  const days = daysUntilDate(expiryDateStr);
  if (days === null) return { level: 'none', days: null, label: '' };
  if (days < 0) return { level: 'expired', days, label: `ရက်လွန် (${Math.abs(days)} ရက်)` };
  if (days <= toInt(thresholds.critical || 30)) return { level: 'critical', days, label: `${days} ရက်ကျန်` };
  if (days <= toInt(thresholds.warning || 60)) return { level: 'warning', days, label: `${days} ရက်ကျန်` };
  if (days <= toInt(thresholds.notice || 90)) return { level: 'notice', days, label: `${days} ရက်ကျန်` };
  return { level: 'ok', days, label: expiryDateStr };
}

export function generateIdempotencyKey(prefix = 'TX') {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `${prefix}_${Date.now()}_${rand}`;
}

export function generateInvoiceNo(shopCode = 'SC', branchCode = 'M') {
  const now = new Date();
  const ymd = `${String(now.getFullYear()).slice(-2)}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const seq = String(Math.floor(1000 + Math.random() * 9000));
  const cleanShop = String(shopCode || 'SC').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  const cleanBr = String(branchCode || 'M').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  return `${cleanShop}-${cleanBr}-${ymd}-${seq}`;
}

export function generateBarcode(prefix = '885') {
  const body = String(Date.now()).slice(-7) + String(Math.floor(100 + Math.random() * 900));
  return `${prefix}${body}`;
}

export async function hashPin(pin) {
  const text = String(pin || '').trim();
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(`SC_POS_SALT_${text}`);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return `FALLBACK_${text}`;
}
