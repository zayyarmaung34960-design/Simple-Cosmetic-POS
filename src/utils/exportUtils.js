import * as XLSX from 'xlsx';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

/**
 * Safely exports a Blob on Android Capacitor WebView, iOS Safari & Desktop browsers.
 * Uses Web Share API (navigator.share) on mobile when supported so files never silently fail in WebView.
 */
export async function saveOrShareBlob(blob, fileName, mimeType) {
  try {
    if (typeof navigator !== 'undefined' && navigator.share && navigator.canShare) {
      const file = new File([blob], fileName, { type: mimeType || blob.type });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ title: fileName, files: [file] });
        return 'shared';
      }
    }
  } catch (err) {
    // If user cancelled share dialog, do not trigger fallback download
    if (err?.name === 'AbortError') return 'cancelled';
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1000);
  return 'downloaded';
}

export async function exportToExcel(sheets, fileBaseName = 'Report') {
  const wb = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const rows = sheet.rows && sheet.rows.length > 0 ? sheet.rows : [{ Notice: 'No data' }];
    const ws = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, String(sheet.name || 'Sheet1').slice(0, 31));
  }
  const arrayBuf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([arrayBuf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  return saveOrShareBlob(
    blob,
    `${fileBaseName}.xlsx`,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
}

export async function exportElementToPDF(element, fileBaseName = 'Report') {
  if (!element) return;
  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    backgroundColor: '#ffffff',
  });
  const imgData = canvas.toDataURL('image/png');
  const pdf = new jsPDF('p', 'mm', 'a4');
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const imgWidth = pageWidth - 16;
  const imgHeight = (canvas.height * imgWidth) / canvas.width;

  let heightLeft = imgHeight;
  let position = 8;
  pdf.addImage(imgData, 'PNG', 8, position, imgWidth, imgHeight);
  heightLeft -= pageHeight - 16;

  while (heightLeft > 0) {
    position = heightLeft - imgHeight + 8;
    pdf.addPage();
    pdf.addImage(imgData, 'PNG', 8, position, imgWidth, imgHeight);
    heightLeft -= pageHeight - 16;
  }

  const blob = pdf.output('blob');
  return saveOrShareBlob(blob, `${fileBaseName}.pdf`, 'application/pdf');
}

export async function downloadJsonBackup(dataObj, shopCode = 'SC') {
  const jsonStr = JSON.stringify(dataObj, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const stamp = new Date().toISOString().slice(0, 10);
  return saveOrShareBlob(blob, `${shopCode}_Backup_${stamp}.json`, 'application/json');
}
