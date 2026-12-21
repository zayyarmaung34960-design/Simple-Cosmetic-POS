import { useEffect, useRef } from 'react';
import { playScanBeep } from './notifications.js';

// Maps Myanmar Unicode digits & common Unicode QWERTY key positions back to ASCII
// so external USB/Bluetooth scanners never break when Myanmar keyboard is active!
const MYANMAR_TO_ASCII = {
  '၀': '0', '၁': '1', '၂': '2', '၃': '3', '၄': '4',
  '၅': '5', '၆': '6', '၇': '7', '၈': '8', '၉': '9',
  'ဆ': 'q', 'တ': 'w', 'န': 'e', 'မ': 'r', 'အ': 't', 'ပ': 'y', 'က': 'u', 'င': 'i', 'သ': 'o', 'စ': 'p',
  'ေ': 'a', 'ျ': 's', 'ိ': 'd', '်': 'f', 'ါ': 'g', '့': 'h', 'ြ': 'j', 'ု': 'k', 'ူ': 'l',
  'ဖ': 'z', 'ထ': 'x', 'ခ': 'c', 'လ': 'v', 'ဘ': 'b', 'ည': 'n', 'ာ': 'm',
  'ဈ': 'Q', 'ဝ': 'W', 'ဣ': 'E', '၎': 'R', 'ဤ': 'T', '၌': 'Y', 'ဥ': 'U', '၍': 'I', 'ဿ': 'O', 'ဏ': 'P',
  'ဗ': 'A', 'ှ': 'S', 'ီ': 'D', '္': 'F', 'ွ': 'G', 'ံ': 'H', 'ဲ': 'J', 'ဒ': 'K', 'ဓ': 'L',
  'ဇ': 'Z', 'ဌ': 'X', 'ဃ': 'C', 'ဠ': 'V', 'ယ': 'B', 'ဉ': 'N', 'ဦ': 'M',
};

/**
 * Strips CR/LF/Tab/Control characters and normalizes Myanmar keyboard output back into pure ASCII barcode text.
 */
export function normalizeBarcodeString(raw, normalizeMyanmar = true) {
  let str = String(raw || '').replace(/[\r\n\t\x00-\x1F]/g, '').trim();
  if (normalizeMyanmar) {
    let out = '';
    for (const ch of str) {
      out += MYANMAR_TO_ASCII[ch] !== undefined ? MYANMAR_TO_ASCII[ch] : ch;
    }
    str = out;
  }
  return str.trim();
}

/**
 * Universal External Hardware Barcode Scanner Hook:
 * - Works with ANY USB OTG, Bluetooth HID, 2.4G Wireless scanner (Honeywell, Zebra, Symbol, Datalogic, Netum, Syble, Sunlux, Xprinter, Mindeo)
 * - Works with Android Built-in PDA / Sunmi / Urovo Scan Intent broadcasts (window custom event 'smf-pda-scan')
 * - Adjustable speed threshold (default 85ms) & Myanmar keyboard auto-normalization
 */
export function useHardwareBarcodeScanner({
  enabled = true,
  speedMs = 85,
  normalizeMyanmar = true,
  onScan,
}) {
  const bufferRef = useRef('');
  const lastTimeRef = useRef(0);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (!enabled) return;

    const maxGap = Math.max(40, Math.min(250, Number(speedMs) || 85));

    const handleKeyDown = (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;

      const now = Date.now();
      const delta = now - lastTimeRef.current;
      const activeEl = document.activeElement;
      const activeTag = activeEl?.tagName;
      const isTypingInInput = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';
      const isBarcodeInput = activeEl?.dataset?.barcodeInput === 'true';

      if (e.key === 'Enter' || e.key === 'Tab') {
        const rawCode = bufferRef.current;
        bufferRef.current = '';
        const cleaned = normalizeBarcodeString(rawCode, normalizeMyanmar);
        if (cleaned.length >= 4 && delta < maxGap + 60) {
          if (!isTypingInInput || isBarcodeInput) {
            e.preventDefault();
            playScanBeep();
            onScanRef.current?.(cleaned);
          }
        }
        return;
      }

      if (e.key && e.key.length === 1) {
        if (delta > maxGap) {
          bufferRef.current = '';
        }
        bufferRef.current += e.key;
        lastTimeRef.current = now;
      }
    };

    // Support PDA / Sunmi / Urovo native broadcast bridge if present
    const handlePdaIntent = (ev) => {
      const cleaned = normalizeBarcodeString(ev?.detail?.code || ev?.detail, normalizeMyanmar);
      if (cleaned.length >= 3) {
        playScanBeep();
        onScanRef.current?.(cleaned);
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('cosmetics-pda-scan', handlePdaIntent);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('cosmetics-pda-scan', handlePdaIntent);
    };
  }, [enabled, speedMs, normalizeMyanmar]);
}
