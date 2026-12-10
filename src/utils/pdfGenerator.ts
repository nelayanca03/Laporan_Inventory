import jsPDF from 'jspdf';
import autoTable, { RowInput } from 'jspdf-autotable';
import { InventoryItem, ReportConfig } from '../types/inventory';
import {
  calculateItemMetrics,
  calculateReportSummary,
  formatAccounting,
  formatIdNumber,
} from './calculations';

// 17 columns summing to 198mm (A4 Portrait 210mm - 12mm margins)
const COL_WIDTHS = {
  0: { cellWidth: 6, halign: 'center' as const }, // No
  1: { cellWidth: 12.5, halign: 'center' as const }, // KODE STOK
  2: { cellWidth: 45.5, halign: 'left' as const }, // Nama Item
  3: { cellWidth: 13, halign: 'right' as const }, // @Harga
  4: { cellWidth: 9, halign: 'right' as const }, // Awal (Fisik)
  5: { cellWidth: 9, halign: 'right' as const }, // Barang Masuk
  6: { cellWidth: 8.5, halign: 'right' as const }, // BT Retur
  7: { cellWidth: 7.5, halign: 'right' as const }, // Costing 1
  8: { cellWidth: 7.5, halign: 'right' as const }, // Costing 2
  9: { cellWidth: 8.5, halign: 'right' as const }, // Costing 3
  10: { cellWidth: 7.5, halign: 'right' as const }, // Costing 4
  11: { cellWidth: 8.5, halign: 'right' as const }, // Costing 5
  12: { cellWidth: 9.5, halign: 'right' as const }, // Saldo Akhir
  13: { cellWidth: 9, halign: 'right' as const }, // Fisik
  14: { cellWidth: 8, halign: 'right' as const }, // +/-
  15: { cellWidth: 15, halign: 'right' as const }, // Selisih (Rp)
  16: { cellWidth: 13.5, halign: 'center' as const }, // Kategori
};

export function buildInventoryPdfDocument(
  items: InventoryItem[],
  config: ReportConfig
): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const marginLeft = 6;
  const usableWidth = 198;
  const pageHeight = doc.internal.pageSize.getHeight();

  const headerFill: [number, number, number] = [238, 242, 230];
  const borderColor: [number, number, number] = [20, 20, 20];
  const costingPeriodText = config.costingPeriod || config.period;

  const headRows: RowInput[] = [
    [
      {
        content: `${config.title}\n${config.period}`,
        colSpan: 17,
        styles: {
          halign: 'center',
          valign: 'middle',
          fontStyle: 'bold',
          fontSize: 8,
          fillColor: headerFill,
          textColor: [15, 23, 42],
          cellPadding: { top: 1.8, right: 1.5, bottom: 1.8, left: 1.5 },
        },
      },
    ],
    [
      { content: 'No', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
      { content: 'KODE\nSTOK', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
      { content: 'Nama Item', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
      { content: '@Harga', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
      { content: 'Awal\n(Fisik)', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
      { content: 'Brg\nMasuk', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
      { content: 'BT\nRetur', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
      {
        content: `Costing Report\n(${costingPeriodText})`,
        colSpan: 5,
        styles: { halign: 'center', valign: 'middle', fontSize: 5 },
      },
      { content: 'Saldo\nAkhir', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
      { content: 'Fisik', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
      {
        content: config.diffQtyLabel || '+/-',
        rowSpan: 2,
        styles: { halign: 'center', valign: 'middle' },
      },
      {
        content: config.diffRpLabel || 'Selisih\n(Rp)',
        rowSpan: 2,
        styles: { halign: 'center', valign: 'middle' },
      },
      { content: 'Kategori', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
    ],
    [
      { content: config.costingLabels[0] || 'Pecah', styles: { halign: 'center', fontSize: 4.5 } },
      { content: config.costingLabels[1] || 'Rusak', styles: { halign: 'center', fontSize: 4.5 } },
      { content: config.costingLabels[2] || 'Pemakaian', styles: { halign: 'center', fontSize: 4.2 } },
      { content: config.costingLabels[3] || 'Sompel', styles: { halign: 'center', fontSize: 4.4 } },
      { content: config.costingLabels[4] || 'Tambahan', styles: { halign: 'center', fontSize: 4.2 } },
    ],
  ];

  const bodyRows: RowInput[] = items.map((item, idx) => {
    const { saldoAkhir, diffQty, diffRp } = calculateItemMetrics(item, config);

    const diffQtyColor: [number, number, number] =
      diffQty > 0 ? [21, 128, 61] : diffQty < 0 ? [185, 28, 28] : [15, 23, 42];
    const diffRpColor: [number, number, number] =
      diffRp > 0 ? [21, 128, 61] : diffRp < 0 ? [185, 28, 28] : [15, 23, 42];

    return [
      String(idx + 1),
      item.kodeStok || '-',
      item.namaItem || '-',
      formatIdNumber(item.harga, false),
      formatIdNumber(item.awalFisik, true),
      formatIdNumber(item.barangMasuk, false),
      formatIdNumber(item.btRetur, false),
      item.costing1 ? formatIdNumber(item.costing1, false) : '',
      item.costing2 ? formatIdNumber(item.costing2, false) : '',
      item.costing3 ? formatIdNumber(item.costing3, false) : '',
      item.costing4 ? formatIdNumber(item.costing4, false) : '',
      item.costing5 ? formatIdNumber(item.costing5, false) : '',
      formatIdNumber(saldoAkhir, true),
      formatIdNumber(item.fisik, true),
      {
        content: formatAccounting(diffQty, true),
        styles: { textColor: diffQtyColor },
      },
      {
        content: formatAccounting(diffRp, true),
        styles: { textColor: diffRpColor },
      },
      item.kategori || '',
    ];
  });

  if (bodyRows.length === 0) {
    bodyRows.push([
      {
        content: 'Belum ada data barang. Silakan import Master Barang Awal atau tambah barang baru.',
        colSpan: 17,
        styles: { halign: 'center', textColor: [100, 116, 139], cellPadding: 5 },
      },
    ]);
  }

  autoTable(doc, {
    startY: 7,
    margin: { left: marginLeft, right: marginLeft, top: 7, bottom: 11 },
    tableWidth: usableWidth,
    head: headRows,
    body: bodyRows,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 5.5,
      textColor: [15, 23, 42],
      lineColor: borderColor,
      lineWidth: 0.14,
      cellPadding: { top: 1.1, right: 0.8, bottom: 1.1, left: 0.8 },
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: headerFill,
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 5.2,
      lineColor: borderColor,
      lineWidth: 0.18,
      cellPadding: { top: 1, right: 0.5, bottom: 1, left: 0.5 },
    },
    columnStyles: COL_WIDTHS,
    showHead: 'everyPage',
  });

  // Render Summary Rows (TOTAL PLUS, TOTAL MINUS, SELISIH)
  const summary = calculateReportSummary(items, config);
  const lastAutoTable = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable;
  let currentY = (lastAutoTable?.finalY ?? 40) + 1.5;

  if (currentY + 22 > pageHeight - 10) {
    doc.addPage();
    currentY = 10;
  }

  const selisihColor: [number, number, number] =
    summary.selisih > 0
      ? [21, 128, 61]
      : summary.selisih < 0
      ? [185, 28, 28]
      : [15, 23, 42];

  autoTable(doc, {
    startY: currentY,
    margin: { left: marginLeft, right: marginLeft, bottom: 11 },
    tableWidth: usableWidth,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      fontStyle: 'bold',
      lineColor: borderColor,
      lineWidth: 0.22,
      cellPadding: { top: 1.8, right: 2, bottom: 1.8, left: 2 },
      fillColor: [255, 255, 255],
    },
    columnStyles: {
      0: { cellWidth: 169.5, halign: 'center' },
      1: { cellWidth: 28.5, halign: 'right' },
    },
    body: [
      [
        { content: 'TOTAL PLUS', styles: { textColor: [15, 23, 42] } },
        {
          content: formatAccounting(summary.totalPlus, true),
          styles: { textColor: [22, 163, 74] },
        },
      ],
      [
        { content: 'TOTAL MINUS', styles: { textColor: [15, 23, 42] } },
        {
          content: summary.totalMinus > 0 ? formatAccounting(-summary.totalMinus, true) : '-',
          styles: { textColor: [185, 28, 28] },
        },
      ],
      [
        { content: 'SELISIH', styles: { textColor: [15, 23, 42] } },
        {
          content: formatAccounting(summary.selisih, true),
          styles: { textColor: selisihColor },
        },
      ],
    ],
  });

  const summaryTableEnd =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? currentY + 22;

  // Render 4 Signature Boxes (2 left pair + wider middle gap + 2 right pair)
  let sigY = summaryTableEnd + 4.5;
  const sigBoxHeight = 25;
  const sigBoxWidth = 40;
  const pairGap = 7;
  const middleGap = usableWidth - 4 * sigBoxWidth - 2 * pairGap;

  if (sigY + sigBoxHeight > pageHeight - 10) {
    doc.addPage();
    sigY = 12;
  }

  const sigPositions = [
    marginLeft,
    marginLeft + sigBoxWidth + pairGap,
    marginLeft + 2 * sigBoxWidth + pairGap + middleGap,
    marginLeft + 3 * sigBoxWidth + 2 * pairGap + middleGap,
  ];

  config.signatures.forEach((sig, index) => {
    const x = sigPositions[index];
    doc.setDrawColor(20, 20, 20);
    doc.setLineWidth(0.25);
    doc.rect(x, sigY, sigBoxWidth, sigBoxHeight);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(15, 23, 42);
    doc.text(sig.title, x + sigBoxWidth / 2, sigY + sigBoxHeight - 6.2, {
      align: 'center',
    });
    doc.text(sig.subtitle, x + sigBoxWidth / 2, sigY + sigBoxHeight - 2.6, {
      align: 'center',
    });
  });

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Halaman ${p} dari ${totalPages}`,
      marginLeft + usableWidth,
      pageHeight - 4,
      { align: 'right' }
    );
  }

  return doc;
}

export function downloadInventoryPdf(
  items: InventoryItem[],
  config: ReportConfig
): void {
  const doc = buildInventoryPdfDocument(items, config);
  const safeTitle = config.title
    .replace(/[^a-zA-Z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '_');
  const safePeriod = config.period
    .replace(/[^a-zA-Z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '_');
  const fileName = `${safeTitle || 'Daftar_Inventory'}_${safePeriod || 'Report'}.pdf`;
  doc.save(fileName);
}

export function getInventoryPdfDataUri(
  items: InventoryItem[],
  config: ReportConfig
): string {
  const doc = buildInventoryPdfDocument(items, config);
  return doc.output('bloburl').toString();
}
