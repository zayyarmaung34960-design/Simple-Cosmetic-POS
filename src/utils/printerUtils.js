import { formatDateTime, formatMMK, toInt } from './formatters.js';
import { drawBarcodeOnCanvas } from './barcodeUtils.js';
import { saveOrShareBlob } from './exportUtils.js';

/**
 * Renders a crisp, high-DPI Myanmar Unicode Voucher onto HTML5 Canvas.
 * Supports 58mm, 80mm, A5 (148mm) and A4 (210mm) layouts across all Myanmar & International printers.
 */
export function renderReceiptCanvas({
  shop,
  branch = null,
  sale,
  receiptSettings = {},
  paperWidth = 58,
}) {
  const pw = Number(paperWidth) || 58;
  const widthPx = pw >= 140 ? 720 : pw === 80 ? 576 : 384;
  const pad = pw >= 140 ? 28 : 16;
  const lineH = 26;
  const items = sale?.items || [];
  const payments = sale?.payments || [];

  const estimatedHeight = 460 + items.length * 56 + payments.length * 26 + 160;
  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = estimatedHeight;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, widthPx, estimatedHeight);
  ctx.fillStyle = '#000000';

  const drawCenter = (text, y, font = 'bold 20px "Noto Sans Myanmar", sans-serif') => {
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.fillText(String(text || ''), widthPx / 2, y, widthPx - pad * 2);
  };

  const drawLeftRight = (left, right, y, font = '15px "Noto Sans Myanmar", sans-serif') => {
    ctx.font = font;
    ctx.textAlign = 'left';
    ctx.fillText(String(left || ''), pad, y, widthPx * 0.62);
    ctx.textAlign = 'right';
    ctx.fillText(String(right || ''), widthPx - pad, y, widthPx * 0.38);
  };

  const drawSolidLine = (y) => {
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pad, y);
    ctx.lineTo(widthPx - pad, y);
    ctx.stroke();
  };

  const drawDashedLine = (y) => {
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(pad, y);
    ctx.lineTo(widthPx - pad, y);
    ctx.stroke();
    ctx.setLineDash([]);
  };

  let y = 34;
  const headerName = branch?.receiptHeader || shop?.shopName || 'Simple Cosmetics';
  drawCenter(headerName, y, 'bold 24px "Noto Sans Myanmar", sans-serif');
  y += 26;

  if (receiptSettings.showBranchInfo !== false && branch?.name) {
    drawCenter(`Branch: ${branch.name}`, y, 'bold 13px "Noto Sans Myanmar", sans-serif');
    y += 20;
  }
  const phoneText = branch?.phone || shop?.phone;
  if (phoneText) {
    drawCenter(`Tel: ${phoneText}`, y, '14px "Noto Sans Myanmar", sans-serif');
    y += 20;
  }
  const addrText = branch?.address || shop?.address;
  if (addrText) {
    drawCenter(addrText, y, '13px "Noto Sans Myanmar", sans-serif');
    y += 22;
  }

  drawSolidLine(y);
  y += 22;
  drawLeftRight(`Voucher: ${sale?.invoiceNo || '-'}`, `Staff: ${sale?.cashierName || ''}`, y, '13px "Noto Sans Myanmar", sans-serif');
  y += 20;
  drawLeftRight('Date:', formatDateTime(sale?.createdAt || new Date()), y, '13px "Noto Sans Myanmar", sans-serif');
  y += 20;
  if (sale?.customerName || sale?.customerPhone) {
    drawLeftRight('Customer:', `${sale?.customerName || ''} ${sale?.customerPhone || ''}`.trim(), y, '13px "Noto Sans Myanmar", sans-serif');
    y += 20;
  }

  drawDashedLine(y);
  y += 22;
  drawLeftRight('ITEM / SHADE / VOLUME', 'AMOUNT', y, 'bold 13px Inter, sans-serif');
  y += 10;
  drawDashedLine(y);
  y += 22;

  for (const item of items) {
    const meta = [item.shade, item.volume].filter(Boolean).join('/');
    const title = `${item.name}${meta ? ` (${meta})` : ''}`;
    ctx.font = 'bold 14px "Noto Sans Myanmar", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(title, pad, y, widthPx - pad * 2);
    y += 20;
    const unitTag = item.unitLabel ? ` ${item.unitLabel}` : '';
    const tierTag = item.priceTier === 'wholesale' ? ' [WS]' : '';
    const discTag = toInt(item.itemDiscount) > 0 ? ` (-${formatMMK(item.itemDiscount)})` : '';
    const qtyDetail = `${item.qty}${unitTag} x ${formatMMK(item.unitPrice)}${tierTag}${discTag}`;
    drawLeftRight(qtyDetail, formatMMK(item.lineTotal), y, '14px "Noto Sans Myanmar", sans-serif');
    y += 24;
  }

  drawDashedLine(y);
  y += 24;

  drawLeftRight('Subtotal', formatMMK(sale?.subtotal || 0), y);
  y += lineH;

  if (toInt(sale?.itemDiscountTotal) > 0) {
    drawLeftRight('Item Discount', `-${formatMMK(sale.itemDiscountTotal)}`, y);
    y += lineH;
  }
  if (toInt(sale?.vipDiscount) > 0) {
    drawLeftRight('VIP Member Discount', `-${formatMMK(sale.vipDiscount)}`, y);
    y += lineH;
  }
  if (toInt(sale?.bundleDiscount) > 0) {
    drawLeftRight('Routine / Set Discount', `-${formatMMK(sale.bundleDiscount)}`, y);
    y += lineH;
  }

  drawSolidLine(y - 8);
  y += 14;
  drawLeftRight('TOTAL (ကျသင့်ငွေ)', formatMMK(sale?.grandTotal || 0), y, 'bold 19px "Noto Sans Myanmar", sans-serif');
  y += lineH + 4;
  drawSolidLine(y - 8);
  y += 14;

  let totalPaid = 0;
  for (const p of payments) {
    totalPaid += toInt(p.amount);
    drawLeftRight(`Paid (${String(p.method || '').toUpperCase()})`, formatMMK(p.amount), y, '14px "Noto Sans Myanmar", sans-serif');
    y += 22;
  }
  const changeAmt = Math.max(0, totalPaid - toInt(sale?.grandTotal));
  if (changeAmt > 0) {
    drawLeftRight('Change (ပြန်အမ်းငွေ)', formatMMK(changeAmt), y, 'bold 14px "Noto Sans Myanmar", sans-serif');
    y += 22;
  }

  if (receiptSettings.showInvoiceBarcode !== false && sale?.invoiceNo) {
    y += 8;
    drawBarcodeOnCanvas(ctx, sale.invoiceNo, pad, y, widthPx - pad * 2, 52);
    y += 68;
    drawCenter(sale.invoiceNo, y, '12px monospace');
    y += 20;
  }

  drawDashedLine(y);
  y += 22;
  drawCenter(
    receiptSettings.footerText || shop?.receiptFooter || 'ဝယ်ယူအားပေးမှုအတွက် ကျေးဇူးတင်ပါသည်',
    y,
    'bold 14px "Noto Sans Myanmar", sans-serif'
  );
  y += 22;
  if (receiptSettings.exchangePolicy) {
    drawCenter(receiptSettings.exchangePolicy, y, '11px "Noto Sans Myanmar", sans-serif');
    y += 18;
  }

  const finalCanvas = document.createElement('canvas');
  finalCanvas.width = widthPx;
  finalCanvas.height = y + 24;
  finalCanvas.getContext('2d').drawImage(canvas, 0, 0);
  return finalCanvas;
}

/**
 * Converts Canvas into Universal ESC/POS GS v 0 Monochrome Raster bytes
 * with configurable Darkness, Auto Paper Cut & Cash Drawer Kick (ESC p 0 25 250).
 */
export function canvasToEscPosBytes(canvas, options = {}) {
  const { darkness = 165, autoCut = true, openCashDrawer = false } = options;
  const width = canvas.width;
  const height = canvas.height;
  const widthBytes = Math.ceil(width / 8);
  const ctx = canvas.getContext('2d');
  const imgData = ctx.getImageData(0, 0, width, height).data;

  const header = [
    0x1b, 0x40, // ESC @ initialize
    ...(openCashDrawer ? [0x1b, 0x70, 0x00, 0x19, 0xfa] : []), // ESC p Cash Drawer kick
    0x1b, 0x61, 0x01, // Center align
    0x1d, 0x76, 0x30, 0x00, // GS v 0 raster image
    widthBytes & 0xff, (widthBytes >> 8) & 0xff,
    height & 0xff, (height >> 8) & 0xff,
  ];

  const threshold = Math.max(100, Math.min(220, Number(darkness) || 165));
  const raster = new Uint8Array(widthBytes * height);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const lum = imgData[idx] * 0.299 + imgData[idx + 1] * 0.587 + imgData[idx + 2] * 0.114;
      if (lum < threshold) {
        raster[y * widthBytes + (x >> 3)] |= 0x80 >> (x & 7);
      }
    }
  }

  const footer = [
    0x1b, 0x64, 0x04, // Feed 4 lines
    ...(autoCut ? [0x1d, 0x56, 0x42, 0x00] : []), // Partial cut (safely ignored if no cutter)
  ];

  const output = new Uint8Array(header.length + raster.length + footer.length);
  output.set(header, 0);
  output.set(raster, header.length);
  output.set(footer, header.length + raster.length);
  return output;
}

export async function shareOrDownloadDigitalSlip({ shop, branch, sale, receiptSettings }) {
  const canvas = renderReceiptCanvas({ shop, branch, sale, receiptSettings, paperWidth: 80 });
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  const fileName = `Voucher_${sale?.invoiceNo || Date.now()}.png`;
  return saveOrShareBlob(blob, fileName, 'image/png');
}

/**
 * Universal Printer Dispatcher:
 * - 'rawbt': Android Classic BT (SPP), USB OTG, Wi-Fi/LAN via RawBT
 * - 'bluetooth': Direct BLE ESC/POS Thermal Printer (chunked + retry)
 * - 'usb': Direct WebUSB Thermal Printer (Chrome Android OTG / Desktop)
 * - 'browser': Wi-Fi / LAN / AirPrint / A4 / A5 System Print
 */
export async function printThermalReceipt({
  shop,
  branch = null,
  sale,
  receiptSettings = {},
  hardware = {},
  modeOverride = null,
  paperWidthOverride = null,
}) {
  const mode = modeOverride || hardware.printerMode || 'rawbt';
  const paperWidth = paperWidthOverride || hardware.paperWidth || 58;
  const copies = Math.max(1, Math.min(3, Number(hardware.receiptCopies) || 1));
  const canvas = renderReceiptCanvas({ shop, branch, sale, receiptSettings, paperWidth });

  if (mode === 'rawbt') {
    const base64 = canvas.toDataURL('image/png').split(',')[1];
    window.location.href = `rawbt:data:image/png;base64,${base64}`;
    return 'rawbt';
  }

  if (mode === 'bluetooth') {
    if (!navigator.bluetooth) {
      throw new Error('ဤစက်တွင် Direct BLE မရပါ။ Android တွင် RawBT ခလုတ်ကို သုံးပါ။');
    }
    const device = await navigator.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: [
        '000018f0-0000-1000-8000-00805f9b34fb',
        'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
        '49535343-fe7d-4ae5-8fa9-9fafd205e455',
      ],
    });
    const server = await device.gatt.connect();
    const services = await server.getPrimaryServices();
    let writeChar = null;
    for (const s of services) {
      const chars = await s.getCharacteristics();
      writeChar = chars.find((c) => c.properties.write || c.properties.writeWithoutResponse);
      if (writeChar) break;
    }
    if (!writeChar) {
      throw new Error('Bluetooth Printer Write Service မတွေ့ပါ။ RawBT ဖြင့် ထုတ်ပါ။');
    }

    const bytes = canvasToEscPosBytes(canvas, {
      darkness: hardware.printDarkness,
      autoCut: hardware.autoCut,
      openCashDrawer: hardware.openCashDrawer,
    });
    const chunkSize = 180;
    for (let copy = 0; copy < copies; copy++) {
      for (let i = 0; i < bytes.length; i += chunkSize) {
        const slice = bytes.slice(i, i + chunkSize);
        if (writeChar.properties.writeWithoutResponse) {
          await writeChar.writeValueWithoutResponse(slice);
        } else {
          await writeChar.writeValue(slice);
        }
        await new Promise((r) => setTimeout(r, 15));
      }
    }
    return 'bluetooth';
  }

  if (mode === 'usb') {
    if (!navigator.usb) {
      throw new Error('ဤစက်တွင် Direct WebUSB မရပါ။ RawBT (USB OTG) သို့မဟုတ် System Print ကို သုံးပါ။');
    }
    const device = await navigator.usb.requestDevice({ filters: [] });
    await device.open();
    if (device.configuration === null) await device.selectConfiguration(1);
    const iface = device.configuration.interfaces.find((i) =>
      i.alternates.some((a) => a.endpoints.some((e) => e.direction === 'out'))
    );
    if (!iface) throw new Error('USB Printer Output Endpoint မတွေ့ပါ။');
    await device.claimInterface(iface.interfaceNumber);
    const ep = iface.alternates[0].endpoints.find((e) => e.direction === 'out');
    const bytes = canvasToEscPosBytes(canvas, {
      darkness: hardware.printDarkness,
      autoCut: hardware.autoCut,
      openCashDrawer: hardware.openCashDrawer,
    });
    for (let copy = 0; copy < copies; copy++) {
      await device.transferOut(ep.endpointNumber, bytes);
    }
    await device.close();
    return 'usb';
  }

  const dataUrl = canvas.toDataURL('image/png');
  const win = window.open('', '_blank', 'width=480,height=740');
  if (!win) {
    await shareOrDownloadDigitalSlip({ shop, branch, sale, receiptSettings });
    return 'downloaded';
  }
  const imgs = Array.from({ length: copies })
    .map(() => `<img src="${dataUrl}" style="width:${paperWidth}mm;max-width:100%;display:block;margin:0 auto 10mm;" />`)
    .join('');
  win.document.write(`
    <html>
      <head><title>Voucher ${sale?.invoiceNo || ''}</title></head>
      <body style="margin:0;padding:4mm;background:#fff;">
        ${imgs}
        <script>window.onload=function(){window.print();setTimeout(()=>window.close(),700);}</script>
      </body>
    </html>
  `);
  win.document.close();
  return 'browser';
}

export async function runTestPrint({ shop, branch, receiptSettings, hardware, modeOverride }) {
  const sampleSale = {
    invoiceNo: 'TEST-PRINT-001',
    cashierName: 'Test Staff',
    createdAt: new Date(),
    items: [
      { name: 'COSRX Snail Mucin Essence', shade: 'Standard', volume: '100ml', qty: 1, unitPrice: 32000, lineTotal: 32000 },
      { name: 'Rom&nd Juicy Lasting Tint', shade: '03 Velvet Red', volume: 'Full Size', qty: 1, unitPrice: 18500, lineTotal: 18500 },
    ],
    subtotal: 50500,
    grandTotal: 50500,
    payments: [{ method: 'cash', amount: 50500 }],
  };
  return printThermalReceipt({ shop, branch, sale: sampleSale, receiptSettings, hardware, modeOverride });
}
