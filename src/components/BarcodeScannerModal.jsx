import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, Flashlight, RefreshCw, X } from 'lucide-react';
import { playScanBeep } from '../utils/notifications.js';

export default function BarcodeScannerModal({ open, continuous = false, onScan, onClose }) {
  const scannerRef = useRef(null);
  const lastScannedRef = useRef({ code: '', time: 0 });
  const [facingMode, setFacingMode] = useState('environment');
  const [torchOn, setTorchOn] = useState(false);
  const [error, setError] = useState('');
  const [lastCode, setLastCode] = useState('');

  useEffect(() => {
    if (!open) return;
    let active = true;
    const elementId = 'sc-barcode-reader';

    const startScanner = async () => {
      try {
        setError('');
        setTorchOn(false);
        const html5Qr = new Html5Qrcode(elementId);
        scannerRef.current = html5Qr;
        await html5Qr.start(
          { facingMode },
          {
            fps: 12,
            qrbox: { width: 260, height: 145 },
            aspectRatio: 1.5,
          },
          (decodedText) => {
            if (!active) return;
            const now = Date.now();
            if (lastScannedRef.current.code === decodedText && now - lastScannedRef.current.time < 1200) {
              return;
            }
            lastScannedRef.current = { code: decodedText, time: now };
            setLastCode(decodedText);
            playScanBeep();

            if (continuous) {
              onScan(decodedText);
            } else {
              active = false;
              html5Qr.stop().catch(() => {}).finally(() => {
                onScan(decodedText);
                onClose();
              });
            }
          },
          () => {}
        );
      } catch (err) {
        console.error('Camera start failed:', err);
        setError('ကင်မရာ ဖွင့်မရပါ။ စက်၏ Settings ထဲတွင် Camera ခွင့်ပြုချက် ဖွင့်ပေးပါ။');
      }
    };

    const timer = setTimeout(startScanner, 160);
    return () => {
      active = false;
      clearTimeout(timer);
      if (scannerRef.current) {
        scannerRef.current.stop().catch(() => {});
        scannerRef.current = null;
      }
    };
  }, [open, facingMode, continuous, onScan, onClose]);

  const toggleTorch = async () => {
    try {
      const next = !torchOn;
      await scannerRef.current?.applyVideoConstraints({ advanced: [{ torch: next }] });
      setTorchOn(next);
    } catch {
      // Torch unsupported
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-4 py-3 bg-plum-900 text-white">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <Camera className="w-5 h-5 text-rosegold-300" />
            <span>{continuous ? 'Continuous Barcode Scan' : 'Camera Barcode / QR Scan'}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
              className="p-1.5 rounded-lg hover:bg-white/10 text-white"
              title="ကင်မရာပြောင်းရန်"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={toggleTorch}
              className={`p-1.5 rounded-lg ${torchOn ? 'bg-rosegold-400 text-plum-950' : 'hover:bg-white/10 text-white'}`}
              title="မီးဖွင့်/ပိတ်"
            >
              <Flashlight className="w-4 h-4" />
            </button>
            <button onClick={onClose} className="p-1.5 hover:bg-white/10 rounded-lg">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-4 space-y-2.5">
          <div id="sc-barcode-reader" className="w-full rounded-xl overflow-hidden bg-plum-950 min-h-[250px]" />
          {lastCode && continuous && (
            <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs text-center font-mono font-semibold">
              ဖတ်ပြီး: {lastCode}
            </div>
          )}
          {error && <p className="text-xs text-red-600 text-center font-medium">{error}</p>}
          <p className="text-xs text-slate-500 text-center leading-relaxed">
            အလှကုန်ဘူးပေါ်ရှိ 1D/2D Barcode (EAN-13, Code128, QR) ကို လေးထောင့်ကွက်ထဲ ချိန်ပါ။
          </p>
        </div>
      </div>
    </div>
  );
}
