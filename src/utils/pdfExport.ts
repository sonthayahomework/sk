import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';

export async function exportElementsToPdf(
  elements: HTMLElement[],
  filename: string
): Promise<void> {
  if (!elements || elements.length === 0) {
    throw new Error('ไม่พบเอกสารสำหรับบันทึกเป็น PDF');
  }

  // Offscreen A4-width container forced to crisp white-paper light mode
  const host = document.createElement('div');
  host.className = 'paper-light';
  host.style.position = 'fixed';
  host.style.left = '-10000px';
  host.style.top = '0';
  host.style.width = '794px';
  host.style.backgroundColor = '#ffffff';
  host.style.color = '#000000';
  host.style.padding = '0';
  host.style.zIndex = '-1';
  document.body.appendChild(host);

  try {
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const pageWidth = pdf.internal.pageSize.getWidth(); // 210mm
    const pageHeight = pdf.internal.pageSize.getHeight(); // 297mm
    const marginX = 6;
    const marginY = 6;
    const printableWidth = pageWidth - marginX * 2; // 198mm
    const printableHeight = pageHeight - marginY * 2; // 285mm

    for (let i = 0; i < elements.length; i++) {
      const source = elements[i];
      host.innerHTML = '';

      const clone = source.cloneNode(true) as HTMLElement;
      clone.style.width = '794px';
      clone.style.maxWidth = '794px';
      clone.style.margin = '0';
      clone.style.backgroundColor = '#ffffff';
      host.appendChild(clone);

      // Let layout settle before capture
      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));

      const imgData = await toPng(clone, {
        pixelRatio: 2.5,
        backgroundColor: '#ffffff',
        skipFonts: false,
      });

      // Measure rendered image aspect ratio
      const img = new Image();
      img.src = imgData;
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('ไม่สามารถสร้างภาพหน้าเอกสาร PDF ได้'));
      });

      const aspect = img.height / img.width;
      let targetWidth = printableWidth;
      let targetHeight = targetWidth * aspect;

      if (targetHeight > printableHeight) {
        targetHeight = printableHeight;
        targetWidth = targetHeight / aspect;
      }

      const offsetX = marginX + (printableWidth - targetWidth) / 2;

      if (i > 0) {
        pdf.addPage('a4', 'portrait');
      }

      pdf.addImage(imgData, 'PNG', offsetX, marginY, targetWidth, targetHeight, undefined, 'FAST');
    }

    pdf.save(filename);
  } finally {
    document.body.removeChild(host);
  }
}
