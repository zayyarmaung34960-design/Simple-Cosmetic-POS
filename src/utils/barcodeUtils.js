import { formatMMK } from './formatters.js';
import { saveOrShareBlob } from './exportUtils.js';

const CODE128_PATTERNS = [
  '11011001100','11001101100','11001100110','10010011000','10010001100','10001001100',
  '10011001000','10011000100','10001100100','11001001000','11001000100','11000100100',
  '10110011100','10011011100','10011001110','10111001100','10011101100','10011100110',
  '11001110010','11001011100','11001001110','11011100100','11001110100','11101101110',
  '11101001100','11100101100','11100100110','11101100100','11100110100','11100110010',
  '11011011000','11011000110','11000110110','10100011000','10001011000','10001000110',
  '10110001000','10001101000','10001100010','11010001000','11000101000','11000100010',
  '10110111000','10110001110','10001101110','10111011000','10111000110','10001110110',
  '11101110110','11010001110','11000101110','11011101000','11011100010','11011101110',
  '11101011000','11101000110','11100010110','11101101000','11101100010','11100011010',
  '11101111010','11001000010','11110001010','10100110000','10100001100','10010110000',
  '10010000110','10000101100','10000100110','10110010000','10110000100','10011010000',
  '10011000010','10000110100','10000110010','11000010010','11001010000','11110111010',
  '11000010100','10001111010','10100111100','10010111100','10010011110','10111100100',
  '10011110100','10011110010','11110100100','11110010100','11110010010','11011011110',
  '11011110110','11110110110','10101111000','10100011110','10001011110','10111101000',
  '10111100010','11110101000','11110100010','10111011110','10111101110','11101011110',
  '11110101110','11010000100','11010010000','11010011100','1100011101011'
];

export function encodeCode128B(text) {
  const safe = String(text || '000000').replace(/[^\x20-\x7E]/g, '').slice(0, 28) || '000000';
  const START_B = 104;
  const STOP = 106;
  let checksum = START_B;
  const codes = [START_B];
  for (let i = 0; i < safe.length; i++) {
    const val = safe.charCodeAt(i) - 32;
    codes.push(val);
    checksum += val * (i + 1);
  }
  codes.push(checksum % 103);
  codes.push(STOP);
  return codes.map((c) => CODE128_PATTERNS[c]).join('');
}

export function drawBarcodeOnCanvas(ctx, text, x, y, maxWidth, height) {
  const bits = encodeCode128B(text);
  const moduleWidth = Math.max(1, Math.floor(maxWidth / (bits.length + 20)));
  const totalWidth = bits.length * moduleWidth;
  const startX = Math.floor(x + (maxWidth - totalWidth) / 2);

  ctx.fillStyle = '#000000';
  for (let i = 0; i < bits.length; i++) {
    if (bits[i] === '1') {
      ctx.fillRect(startX + i * moduleWidth, y, moduleWidth, height);
    }
  }
}

export function renderBarcodeStickerCanvas({
  shopName,
  productName,
  shade,
  volume,
  expiryDate,
  price,
  barcode,
}) {
  const w = 440;
  const h = 250;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  ctx.fillStyle = '#1E1B24';
  ctx.textAlign = 'center';
  ctx.font = 'bold 16px "Noto Sans Myanmar", sans-serif';
  ctx.fillText(String(shopName || 'Simple Cosmetics'), w / 2, 28, w - 24);

  const variantLine = [shade, volume].filter(Boolean).join(' / ');
  ctx.font = 'bold 15px "Noto Sans Myanmar", sans-serif';
  ctx.fillText(`${productName || ''}${variantLine ? ` (${variantLine})` : ''}`, w / 2, 54, w - 24);

  const priceExp = expiryDate ? `${formatMMK(price || 0)}  |  EXP: ${expiryDate}` : formatMMK(price || 0);
  ctx.font = 'bold 18px "Noto Sans Myanmar", sans-serif';
  ctx.fillText(priceExp, w / 2, 82, w - 24);

  drawBarcodeOnCanvas(ctx, barcode, 18, 96, w - 36, 94);

  ctx.font = 'bold 15px monospace';
  ctx.fillText(String(barcode || ''), w / 2, 220, w - 24);

  return canvas;
}

export async function printOrDownloadBarcodeSticker({
  shopName,
  productName,
  shade,
  volume,
  expiryDate,
  price,
  barcode,
  copies = 1,
  mode = 'print', // 'print' | 'rawbt' | 'download'
}) {
  const canvas = renderBarcodeStickerCanvas({
    shopName,
    productName,
    shade,
    volume,
    expiryDate,
    price,
    barcode,
  });
  const dataUrl = canvas.toDataURL('image/png');

  if (mode === 'rawbt') {
    const base64 = dataUrl.split(',')[1];
    window.location.href = `rawbt:data:image/png;base64,${base64}`;
    return;
  }

  if (mode === 'download') {
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    await saveOrShareBlob(blob, `Barcode_${barcode}.png`, 'image/png');
    return;
  }

  const count = Math.max(1, Math.min(40, Number(copies) || 1));
  const imgs = Array.from({ length: count })
    .map(() => `<img src="${dataUrl}" style="width:50mm;height:auto;border:1px dashed #cbd5e1;margin:2mm;" />`)
    .join('');

  const win = window.open('', '_blank', 'width=640,height=720');
  if (!win) {
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    await saveOrShareBlob(blob, `Barcode_${barcode}.png`, 'image/png');
    return;
  }
  win.document.write(`
    <html>
      <head><title>Barcode Labels - ${barcode}</title></head>
      <body style="margin:8mm;display:flex;flex-wrap:wrap;gap:2mm;background:#fff;">
        ${imgs}
        <script>window.onload=function(){window.print();setTimeout(function(){window.close();},700);}</script>
      </body>
    </html>
  `);
  win.document.close();
}
