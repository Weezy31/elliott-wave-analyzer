/**
 * Chart export utilities for PNG and PDF.
 * Uses html2canvas for screenshots and jsPDF for PDF generation.
 * Both libraries are dynamically imported to avoid loading until needed.
 */

/**
 * Options for customizing chart exports.
 */
export interface ExportOptions {
  /** Watermark text (bottom-right corner). Defaults to 'Elliott Wave Analyzer'. */
  watermark?: string;
  /** Scenario name to include in title/watermark. Defaults to 'Primary'. */
  scenarioName?: string;
  /** Custom branding text line (below watermark). */
  brandingText?: string;
  /** If true, append a multi-timeframe summary table to the PDF. */
  includeMultiTfSummary?: boolean;
  /** Multi-TF summary data: array of { timeframe, trend, waveCount, confidence }. */
  multiTfData?: MultiTfEntry[];
}

export interface MultiTfEntry {
  timeframe: string;
  trend: string;
  waveCount: string;
  confidence: number;
}

/**
 * Export the chart area as a PNG image.
 * @param containerEl - The DOM element containing all chart panels
 * @param symbol - Current ticker symbol
 * @param timeframe - Current timeframe
 * @param options - Export customization options
 */
export async function exportChartAsPng(
  containerEl: HTMLElement,
  symbol: string,
  timeframe: string,
  options: ExportOptions = {},
): Promise<void> {
  const html2canvas = (await import('html2canvas')).default;

  const canvas = await html2canvas(containerEl, {
    backgroundColor: '#1E1E1E',
    scale: 2, // Higher resolution
    useCORS: true,
    logging: false,
  });

  // Add watermark + scenario name
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const watermark = options.watermark ?? 'Elliott Wave Analyzer';
    const scenario = options.scenarioName ?? 'Primary';
    const text = `${watermark} | ${scenario}`;

    ctx.font = '24px monospace';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.textAlign = 'right';
    ctx.fillText(text, canvas.width - 20, canvas.height - 20);

    if (options.brandingText) {
      ctx.font = '16px monospace';
      ctx.fillText(options.brandingText, canvas.width - 20, canvas.height - 44);
    }
  }

  // Trigger download
  const link = document.createElement('a');
  const date = new Date().toISOString().slice(0, 10);
  link.download = `${symbol}_${timeframe}_${date}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

/**
 * Export the current chart view as a single-page PDF.
 * Optionally includes a multi-timeframe summary table.
 * @param containerEl - The DOM element containing all chart panels
 * @param symbol - Current ticker symbol
 * @param timeframe - Current timeframe
 * @param options - Export customization options
 */
export async function exportChartAsPdf(
  containerEl: HTMLElement,
  symbol: string,
  timeframe: string,
  options: ExportOptions = {},
): Promise<void> {
  const html2canvas = (await import('html2canvas')).default;
  const { jsPDF } = await import('jspdf');

  const canvas = await html2canvas(containerEl, {
    backgroundColor: '#1E1E1E',
    scale: 2,
    useCORS: true,
    logging: false,
  });

  const imgData = canvas.toDataURL('image/png');

  const scenario = options.scenarioName ?? 'Primary';
  const hasMultiTf = options.includeMultiTfSummary && options.multiTfData?.length;

  // Create landscape PDF sized to the chart aspect ratio
  const imgWidth = canvas.width;
  const imgHeight = canvas.height;
  const pdfWidth = 297; // A4 landscape width in mm
  const pdfHeight = (imgHeight * pdfWidth) / imgWidth;
  const summaryHeight = hasMultiTf ? 50 : 0; // Extra space for multi-TF table

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [pdfWidth, Math.max(pdfHeight + 25 + summaryHeight, 210)],
  });

  const pageHeight = Math.max(pdfHeight + 25 + summaryHeight, 210);

  // Background
  doc.setFillColor(30, 30, 30);
  doc.rect(0, 0, pdfWidth, pageHeight, 'F');

  // Title with scenario name
  doc.setFontSize(16);
  doc.setTextColor(255, 255, 255);
  doc.text(`${symbol} — ${timeframe} Analysis (${scenario})`, 10, 12);

  // Timestamp
  doc.setFontSize(8);
  doc.setTextColor(150, 150, 150);
  doc.text(`Generated: ${new Date().toLocaleString()}`, 10, 18);

  // Chart image
  doc.addImage(imgData, 'PNG', 5, 22, pdfWidth - 10, pdfHeight - 5);

  // Watermark / branding
  const watermark = options.watermark ?? 'Elliott Wave Analyzer';
  doc.setFontSize(8);
  doc.setTextColor(100, 100, 100);
  doc.text(watermark, pdfWidth - 10, pdfHeight + 20, { align: 'right' });

  if (options.brandingText) {
    doc.text(options.brandingText, pdfWidth - 10, pdfHeight + 24, { align: 'right' });
  }

  // Multi-timeframe summary table
  if (hasMultiTf && options.multiTfData) {
    const tableTop = pdfHeight + 30;

    doc.setFontSize(12);
    doc.setTextColor(255, 255, 255);
    doc.text('Multi-Timeframe Summary', 10, tableTop);

    // Table headers
    const colX = [10, 45, 100, 180, 230];
    const headerY = tableTop + 8;

    doc.setFontSize(9);
    doc.setTextColor(176, 176, 176);
    doc.text('Timeframe', colX[0], headerY);
    doc.text('Trend', colX[1], headerY);
    doc.text('Wave Count', colX[2], headerY);
    doc.text('Confidence', colX[3], headerY);

    // Header underline
    doc.setDrawColor(61, 61, 61);
    doc.setLineWidth(0.3);
    doc.line(colX[0], headerY + 1.5, 270, headerY + 1.5);

    // Table rows
    doc.setFontSize(9);
    options.multiTfData.forEach((entry, i) => {
      const rowY = headerY + 7 + i * 6;

      doc.setTextColor(224, 224, 224);
      doc.text(entry.timeframe.toUpperCase(), colX[0], rowY);

      // Color-code trend
      if (entry.trend.toLowerCase().includes('bull')) {
        doc.setTextColor(38, 166, 154); // green
      } else if (entry.trend.toLowerCase().includes('bear')) {
        doc.setTextColor(239, 83, 80); // red
      } else {
        doc.setTextColor(176, 176, 176); // neutral
      }
      doc.text(entry.trend, colX[1], rowY);

      doc.setTextColor(224, 224, 224);
      doc.text(entry.waveCount, colX[2], rowY);

      const confPct = `${(entry.confidence * 100).toFixed(0)}%`;
      doc.setTextColor(176, 176, 176);
      doc.text(confPct, colX[3], rowY);
    });
  }

  const date = new Date().toISOString().slice(0, 10);
  doc.save(`${symbol}_${timeframe}_${date}.pdf`);
}
