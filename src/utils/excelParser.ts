import * as XLSX from 'xlsx';
import {
  ImportedInventoryRow,
  ImportTargetField,
  InventoryItem,
  ParsedSheetResult,
  RawPendingCosting,
  ReportConfig,
  TransactionBucket,
} from '../types/inventory';
import { calculateItemMetrics, parseLocaleNumber } from './calculations';

export type ImportModeKind = 'master' | 'movement' | 'fisik' | 'harga';

const HEADER_KEYWORDS = [
  'product code',
  'product name',
  'opname qty',
  'opname value',
  'transaction type',
  'value per unit',
  'qty in',
  'qty out',
  'qty balance',
  'document date',
  'document code',
  'kode',
  'code',
  'sku',
  'nama',
  'item',
  'barang',
  'harga',
  'price',
  'awal',
  'opening',
  'masuk',
  'retur',
  'akhir',
  'ending',
  'fisik',
  'opname',
  'kategori',
  'category',
  'qty',
];

export function detectHeaderRowIndex(matrix: unknown[][]): number {
  let bestIndex = 0;
  let bestScore = -1;

  const scanLimit = Math.min(matrix.length, 25);
  for (let i = 0; i < scanLimit; i++) {
    const row = matrix[i];
    if (!Array.isArray(row)) continue;

    let nonEmptyCount = 0;
    let keywordMatches = 0;
    for (const cell of row) {
      const text = String(cell ?? '')
        .trim()
        .toLowerCase();
      if (!text) continue;
      nonEmptyCount++;
      if (HEADER_KEYWORDS.some((kw) => text.includes(kw))) {
        keywordMatches++;
      }
    }

    const score = keywordMatches * 10 + nonEmptyCount;
    if (keywordMatches > 0 && score > bestScore) {
      bestScore = score;
      bestIndex = i;
    }
  }

  // If no header keywords found at all, check whether row 0 is already headerless data (e.g., Name | Price)
  if (bestScore === -1 && matrix.length > 0) {
    const firstRow = matrix[0] || [];
    const hasNumericCell = firstRow.some((cell) => {
      if (typeof cell === 'number') return true;
      const str = String(cell ?? '').trim();
      return str !== '' && /^[\d.,()Rp\s-]+$/.test(str) && /\d/.test(str);
    });
    if (hasNumericCell) {
      return -1; // Signal headerless data starting at row 0
    }
  }

  return bestIndex;
}

export function extractSheetRows(
  workbook: XLSX.WorkBook,
  sheetName: string,
  customHeaderRow?: number
): Omit<ParsedSheetResult, 'fileName' | 'sheetNames'> {
  const worksheet = workbook.Sheets[sheetName];
  const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
    header: 1,
    defval: '',
    raw: true,
  });

  const headerRowIndex =
    customHeaderRow !== undefined
      ? customHeaderRow
      : detectHeaderRowIndex(rawMatrix);

  // Headerless mode: headerRowIndex === -1 means row 0 is already data
  if (headerRowIndex === -1) {
    const maxCols = rawMatrix.reduce(
      (max, row) => Math.max(max, Array.isArray(row) ? row.length : 0),
      0
    );
    const uniqueHeaders = Array.from(
      { length: maxCols },
      (_, idx) => `Kolom ${idx + 1}`
    );

    const rows: Record<string, unknown>[] = [];
    for (let r = 0; r < rawMatrix.length; r++) {
      const rowArr = rawMatrix[r];
      if (!Array.isArray(rowArr)) continue;
      const hasAnyValue = rowArr.some(
        (val) => val !== null && val !== undefined && String(val).trim() !== ''
      );
      if (!hasAnyValue) continue;
      const rowObj: Record<string, unknown> = {};
      for (let c = 0; c < uniqueHeaders.length; c++) {
        rowObj[uniqueHeaders[c]] = rowArr[c] ?? '';
      }
      rows.push(rowObj);
    }

    return {
      selectedSheet: sheetName,
      headerRowIndex: -1,
      headers: uniqueHeaders,
      rows,
      rawMatrix,
    };
  }

  const rawHeaderRow = rawMatrix[headerRowIndex] || [];
  const nextRow = rawMatrix[headerRowIndex + 1] || [];

  const headers: string[] = [];
  const maxCols = Math.max(rawHeaderRow.length, nextRow.length);

  for (let c = 0; c < maxCols; c++) {
    const topCell = String(rawHeaderRow[c] ?? '').trim();
    const subCell = String(nextRow[c] ?? '').trim();

    if (topCell) {
      headers.push(topCell);
    } else if (subCell) {
      headers.push(subCell);
    } else {
      headers.push(`Kolom ${c + 1}`);
    }
  }

  const seen = new Map<string, number>();
  const uniqueHeaders = headers.map((h) => {
    const count = seen.get(h) ?? 0;
    seen.set(h, count + 1);
    return count === 0 ? h : `${h} (${count + 1})`;
  });

  const rows: Record<string, unknown>[] = [];
  for (let r = headerRowIndex + 1; r < rawMatrix.length; r++) {
    const rowArr = rawMatrix[r];
    if (!Array.isArray(rowArr)) continue;

    const hasAnyValue = rowArr.some(
      (val) => val !== null && val !== undefined && String(val).trim() !== ''
    );
    if (!hasAnyValue) continue;

    const joined = rowArr
      .map((v) => String(v ?? '').toLowerCase())
      .join(' ');
    if (
      r === headerRowIndex + 1 &&
      (joined.includes('pecah') ||
        joined.includes('rusak') ||
        joined.includes('pemakaian'))
    ) {
      for (let c = 0; c < uniqueHeaders.length; c++) {
        const subVal = String(rowArr[c] ?? '').trim();
        if (
          subVal &&
          (uniqueHeaders[c].startsWith('Kolom ') ||
            uniqueHeaders[c].toLowerCase().includes('costing'))
        ) {
          uniqueHeaders[c] = subVal;
        }
      }
      continue;
    }

    const rowObj: Record<string, unknown> = {};
    for (let c = 0; c < uniqueHeaders.length; c++) {
      rowObj[uniqueHeaders[c]] = rowArr[c] ?? '';
    }
    rows.push(rowObj);
  }

  return {
    selectedSheet: sheetName,
    headerRowIndex,
    headers: uniqueHeaders,
    rows,
    rawMatrix,
  };
}

export async function parseSpreadsheetFile(
  file: File
): Promise<{ workbook: XLSX.WorkBook; parsed: ParsedSheetResult }> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const selectedSheet = workbook.SheetNames[0];
  const sheetData = extractSheetRows(workbook, selectedSheet);

  return {
    workbook,
    parsed: {
      fileName: file.name,
      sheetNames: workbook.SheetNames,
      ...sheetData,
    },
  };
}

export function isTransactionalMapping(
  mapping: Record<string, ImportTargetField>
): boolean {
  const vals = Object.values(mapping);
  const hasTxType = vals.includes('transactionType');
  const hasQtyInOrOut = vals.includes('qtyIn') || vals.includes('qtyOut');
  return hasTxType && hasQtyInOrOut;
}

export function autoMapHeaders(
  headers: string[],
  costingLabels: [string, string, string, string, string],
  mode: ImportModeKind = 'movement',
  sampleRows?: Record<string, unknown>[]
): Record<string, ImportTargetField> {
  const mapping: Record<string, ImportTargetField> = {};
  const usedTargets = new Set<ImportTargetField>();

  // Special handling for headerless 2-column or 3-column Price List (e.g. Nama Item | Harga)
  const isAllGenericHeaders = headers.every((h) => /^Kolom \d+$/.test(h));
  if (mode === 'harga' && isAllGenericHeaders && sampleRows && sampleRows.length > 0) {
    const first = sampleRows[0];
    if (headers.length === 2) {
      mapping[headers[0]] = 'namaItem';
      mapping[headers[1]] = 'harga';
      return mapping;
    }
    // Try classifying by sample data types
    for (const h of headers) {
      const val = String(first[h] ?? '').trim();
      const isNum = val !== '' && /^[\d.,()Rp\s-]+$/.test(val) && /\d/.test(val);
      if (isNum && !usedTargets.has('harga')) {
        mapping[h] = 'harga';
        usedTargets.add('harga');
      } else if (!isNum && /^[A-Z]{2,5}\d{3,}$/i.test(val) && !usedTargets.has('kodeStok')) {
        mapping[h] = 'kodeStok';
        usedTargets.add('kodeStok');
      } else if (!isNum && val.length > 2 && !usedTargets.has('namaItem')) {
        mapping[h] = 'namaItem';
        usedTargets.add('namaItem');
      } else {
        mapping[h] = 'ignore';
      }
    }
    return mapping;
  }

  const lowerHeaders = headers.map((h) => h.toLowerCase().trim());
  const looksTransactional =
    mode === 'movement' &&
    lowerHeaders.some((h) => h.includes('transaction type')) &&
    lowerHeaders.some((h) => h.includes('qty in') || h.includes('qty out'));

  let rules: { field: ImportTargetField; exact?: string[]; patterns: string[] }[];

  if (mode === 'fisik') {
    // Same structure as Master Barang Awal, EXCEPT Opname Qty maps to `fisik`!
    rules = [
      {
        field: 'kodeStok',
        exact: ['product code', 'kode stok', 'item code', 'sku'],
        patterns: ['product code', 'kode stok', 'kode_stok', 'kode barang', 'item code', 'sku', 'kode', 'code'],
      },
      {
        field: 'namaItem',
        exact: ['product name', 'nama item', 'nama barang', 'item name'],
        patterns: ['product name', 'nama item', 'nama_item', 'nama barang', 'item name', 'description', 'nama'],
      },
      {
        field: 'fisik',
        exact: ['opname qty', 'fisik', 'qty fisik', 'stock opname', 'physical', 'actual', 'qty'],
        patterns: ['opname qty', 'fisik', 'stock opname', 'physical', 'actual', 'opname', 'qty'],
      },
      {
        field: 'opnameValue',
        exact: ['opname value', 'nilai opname'],
        patterns: ['opname value', 'nilai opname'],
      },
      {
        field: 'harga',
        exact: ['@harga', 'harga', 'unit price'],
        patterns: ['@harga', 'harga', 'price'],
      },
      {
        field: 'kategori',
        exact: ['category', 'kategori'],
        patterns: ['kategori', 'category'],
      },
    ];
  } else if (mode === 'harga') {
    rules = [
      {
        field: 'kodeStok',
        exact: ['product code', 'kode stok', 'item code', 'sku'],
        patterns: ['product code', 'kode stok', 'kode barang', 'item code', 'sku', 'kode'],
      },
      {
        field: 'namaItem',
        exact: ['product name', 'nama item', 'nama barang', 'item name', 'nama'],
        patterns: ['product name', 'nama item', 'nama barang', 'item name', 'description', 'nama'],
      },
      {
        field: 'harga',
        exact: ['@harga', 'harga', 'harga satuan', 'value per unit', 'unit price', 'unit cost', 'price'],
        patterns: ['@harga', 'harga', 'value per unit', 'unit price', 'unit cost', 'hpp', 'price', 'cost'],
      },
    ];
  } else if (looksTransactional) {
    rules = [
      {
        field: 'kodeStok',
        exact: ['product code', 'kode stok', 'item code'],
        patterns: ['product code', 'kode stok', 'item code', 'sku', 'kode'],
      },
      {
        field: 'namaItem',
        exact: ['product name', 'nama item', 'item name'],
        patterns: ['product name', 'nama item', 'nama barang', 'item name'],
      },
      {
        field: 'branch',
        exact: ['branch', 'cabang'],
        patterns: ['branch', 'cabang'],
      },
      {
        field: 'location',
        exact: ['location', 'lokasi', 'warehouse', 'gudang'],
        patterns: ['location', 'lokasi', 'warehouse'],
      },
      {
        field: 'transactionType',
        exact: ['transaction type', 'tipe transaksi', 'jenis transaksi'],
        patterns: ['transaction type', 'tipe transaksi', 'jenis transaksi', 'trx type'],
      },
      {
        field: 'referenceNumber',
        exact: ['reference number', 'ref no', 'no referensi'],
        patterns: ['reference number', 'reference', 'referensi'],
      },
      {
        field: 'documentCode',
        exact: ['document code', 'doc code', 'no dokumen'],
        patterns: ['document code', 'doc code', 'no dokumen'],
      },
      {
        field: 'documentDate',
        exact: ['document date', 'tanggal', 'date', 'trx date'],
        patterns: ['document date', 'tgl', 'tanggal', 'date'],
      },
      {
        field: 'valuePerUnit',
        exact: ['value per unit', 'unit cost', 'unit price', '@harga', 'harga'],
        patterns: ['value per unit', 'unit cost', 'unit price', 'harga', 'price'],
      },
      {
        field: 'qtyIn',
        exact: ['qty in', 'qty masuk', 'in qty'],
        patterns: ['qty in', 'qty masuk', 'in qty'],
      },
      {
        field: 'qtyOut',
        exact: ['qty out', 'qty keluar', 'out qty'],
        patterns: ['qty out', 'qty keluar', 'out qty'],
      },
      {
        field: 'qtyBalance',
        exact: ['qty balance', 'balance qty', 'saldo akhir'],
        patterns: ['qty balance', 'balance qty', 'saldo akhir'],
      },
      {
        field: 'kategori',
        exact: ['category', 'kategori'],
        patterns: ['kategori'],
      },
    ];
  } else {
    rules = [
      {
        field: 'kodeStok',
        exact: ['product code', 'kode stok', 'item code', 'sku'],
        patterns: [
          'product code',
          'kode stok',
          'kode_stok',
          'kode barang',
          'item code',
          'sku',
          'plu',
          'kode',
          'code',
        ],
      },
      {
        field: 'namaItem',
        exact: ['product name', 'nama item', 'nama barang', 'item name'],
        patterns: [
          'product name',
          'nama item',
          'nama_item',
          'nama barang',
          'item name',
          'description',
          'deskripsi',
          'nama',
        ],
      },
      {
        field: 'harga',
        exact: ['@harga', 'harga', 'value per unit', 'unit price', 'unit cost'],
        patterns: [
          '@harga',
          'harga satuan',
          'value per unit',
          'harga',
          'unit price',
          'unit cost',
          'hpp',
          'price',
        ],
      },
      {
        field: 'opnameValue',
        exact: ['opname value', 'nilai opname'],
        patterns: ['opname value', 'nilai opname'],
      },
      {
        field: 'awalFisik',
        exact: ['opname qty', 'awal (fisik)', 'saldo awal', 'stok awal', 'beginning'],
        patterns: [
          'opname qty',
          'awal (fisik)',
          'saldo awal',
          'stok awal',
          'awal',
          'opening',
          'begin',
          'initial',
        ],
      },
      {
        field: 'barangMasuk',
        exact: ['barang masuk', 'qty in', 'masuk'],
        patterns: ['barang masuk', 'qty in', 'masuk', 'receiving', 'pembelian', 'purchase'],
      },
      {
        field: 'btRetur',
        exact: ['bt retur', 'retur', 'return'],
        patterns: ['bt retur', 'bt_retur', 'retur', 'return'],
      },
      {
        field: 'costing1',
        patterns: [costingLabels[0].toLowerCase(), 'pecah', 'broken'],
      },
      {
        field: 'costing2',
        patterns: [costingLabels[1].toLowerCase(), 'rusak', 'damaged'],
      },
      {
        field: 'costing3',
        patterns: [costingLabels[2].toLowerCase(), 'pemakaian', 'usage', 'qty out'],
      },
      {
        field: 'costing4',
        patterns: [costingLabels[3].toLowerCase(), 'sompel', 'chipped'],
      },
      {
        field: 'costing5',
        patterns: [costingLabels[4].toLowerCase(), 'tambahan', 'tamu', 'lainnya'],
      },
      {
        field: 'saldoAkhir',
        exact: ['saldo akhir', 'qty balance', 'stok akhir', 'ending'],
        patterns: ['saldo akhir', 'qty balance', 'stok akhir', 'qty akhir', 'akhir', 'ending', 'closing'],
      },
      {
        field: 'fisik',
        exact: ['fisik', 'stock opname', 'physical', 'actual'],
        patterns: ['fisik', 'stock opname', 'physical', 'actual'],
      },
      {
        field: 'kategori',
        exact: ['category', 'kategori'],
        patterns: ['kategori', 'category'],
      },
    ];
  }

  // Pass 1: exact matches first
  for (const header of headers) {
    const lower = header.toLowerCase().trim();
    if (
      lower === 'no' ||
      lower === 'no.' ||
      lower === '#' ||
      lower === 'unit' ||
      lower === 'uom' ||
      lower === 'sub category' ||
      lower === 'amount in' ||
      lower === 'amount out' ||
      lower === 'amount balance'
    ) {
      mapping[header] = 'ignore';
      continue;
    }

    for (const rule of rules) {
      if (usedTargets.has(rule.field)) continue;
      if (rule.exact?.includes(lower)) {
        mapping[header] = rule.field;
        usedTargets.add(rule.field);
        break;
      }
    }
  }

  // Pass 2: fuzzy substring matches
  for (const header of headers) {
    if (mapping[header] !== undefined) continue;
    const lower = header.toLowerCase().trim();

    let matched: ImportTargetField = 'ignore';
    for (const rule of rules) {
      if (usedTargets.has(rule.field)) continue;
      if (
        rule.patterns.some(
          (pat) => pat && (lower === pat || lower.includes(pat))
        )
      ) {
        matched = rule.field;
        usedTargets.add(rule.field);
        break;
      }
    }
    mapping[header] = matched;
  }

  return mapping;
}

export function autoClassifyTransactionType(
  txType: string,
  costingLabels: [string, string, string, string, string]
): TransactionBucket {
  const normalized = txType
    .trim()
    .toLowerCase()
    .replace(/[_()./-]+/g, ' ')
    .replace(/\s+/g, ' ');
  if (!normalized) return 'ignore';

  // Explicit STF IN / IU IN -> Barang Masuk
  if (
    normalized === 'stf in' ||
    normalized.includes('stf in') ||
    normalized.includes('stock transfer in') ||
    normalized.includes('transfer in')
  ) {
    return 'barangMasuk';
  }

  if (
    normalized === 'iu in' ||
    normalized.includes('iu in') ||
    normalized.includes('internal usage in') ||
    normalized.includes('inventory usage in') ||
    normalized.includes('internal use in')
  ) {
    return 'barangMasuk';
  }

  // Explicit STF OUT -> BT Retur
  if (
    normalized === 'stf out' ||
    normalized.includes('stf out') ||
    normalized.includes('stock transfer out') ||
    normalized.includes('transfer out')
  ) {
    return 'btRetur';
  }

  // Explicit IU OUT -> Costing Report (pilih kolom via notifikasi)
  if (
    normalized === 'iu out' ||
    normalized.includes('iu out') ||
    normalized.includes('internal usage out') ||
    normalized.includes('inventory usage out') ||
    normalized.includes('internal use out')
  ) {
    return 'costingPending';
  }

  // Combined STF / Stock Transfer without explicit IN/OUT -> auto route by Qty In / Qty Out
  if (
    normalized === 'stf' ||
    normalized.startsWith('stf ') ||
    normalized.includes('stock transfer') ||
    normalized.includes('branch transfer') ||
    normalized === 'transfer'
  ) {
    return 'stfAuto';
  }

  // Combined IU / Internal Usage without explicit IN/OUT -> auto route by Qty In / Qty Out
  if (
    normalized === 'iu' ||
    normalized.startsWith('iu ') ||
    normalized.includes('internal usage') ||
    normalized.includes('inventory usage') ||
    normalized.includes('internal use')
  ) {
    return 'iuAuto';
  }

  if (
    normalized.includes('beginning') ||
    normalized.includes('opening') ||
    normalized.includes('saldo awal')
  ) {
    return 'awalFisik';
  }

  if (
    normalized.includes('goods receipt') ||
    normalized.includes('receiving') ||
    (normalized.includes('purchase') && !normalized.includes('return')) ||
    normalized.includes('stock in') ||
    normalized.includes('barang masuk') ||
    normalized.includes('pembelian')
  ) {
    return 'barangMasuk';
  }

  if (
    normalized.includes('return') ||
    normalized.includes('retur') ||
    normalized.startsWith('bt ')
  ) {
    return 'btRetur';
  }

  if (
    (costingLabels[0] && normalized.includes(costingLabels[0].toLowerCase())) ||
    normalized.includes('pecah') ||
    normalized.includes('broken')
  ) {
    return 'costing1';
  }

  if (
    (costingLabels[1] && normalized.includes(costingLabels[1].toLowerCase())) ||
    normalized.includes('rusak') ||
    normalized.includes('damaged') ||
    normalized.includes('waste') ||
    normalized.includes('spoil')
  ) {
    return 'costing2';
  }

  if (
    (costingLabels[2] && normalized.includes(costingLabels[2].toLowerCase())) ||
    normalized.includes('pemakaian') ||
    normalized.includes('usage') ||
    normalized.includes('stock out') ||
    normalized.includes('goods issue') ||
    normalized.includes('issue') ||
    normalized.includes('consumption')
  ) {
    return 'costing3';
  }

  if (
    (costingLabels[3] && normalized.includes(costingLabels[3].toLowerCase())) ||
    normalized.includes('sompel') ||
    normalized.includes('chipped')
  ) {
    return 'costing4';
  }

  if (
    (costingLabels[4] && normalized.includes(costingLabels[4].toLowerCase())) ||
    normalized.includes('tambahan') ||
    normalized.includes('adjustment')
  ) {
    return 'costing5';
  }

  return 'ignore';
}

export interface TransactionTypeSummary {
  type: string;
  count: number;
  totalQtyIn: number;
  totalQtyOut: number;
}

export function analyzeTransactionalSheet(
  rows: Record<string, unknown>[],
  mapping: Record<string, ImportTargetField>
): {
  transactionTypes: TransactionTypeSummary[];
  branches: string[];
  locations: string[];
  minDate: string | null;
  maxDate: string | null;
} {
  const reverseMap: Partial<Record<ImportTargetField, string>> = {};
  for (const [header, target] of Object.entries(mapping)) {
    if (target !== 'ignore' && !reverseMap[target]) {
      reverseMap[target] = header;
    }
  }

  const txMap = new Map<string, TransactionTypeSummary>();
  const branchSet = new Set<string>();
  const locationSet = new Set<string>();
  const dates: string[] = [];

  for (const row of rows) {
    if (reverseMap.branch) {
      const b = String(row[reverseMap.branch] ?? '').trim();
      if (b) branchSet.add(b);
    }
    if (reverseMap.location) {
      const loc = String(row[reverseMap.location] ?? '').trim();
      if (loc) locationSet.add(loc);
    }
    if (reverseMap.documentDate) {
      const rawDate = row[reverseMap.documentDate];
      if (rawDate !== undefined && rawDate !== null && String(rawDate).trim() !== '') {
        const dStr = formatExcelDateCell(rawDate);
        if (dStr) dates.push(dStr);
      }
    }
    if (reverseMap.transactionType) {
      const t = String(row[reverseMap.transactionType] ?? '').trim();
      if (!t) continue;
      const qtyIn = reverseMap.qtyIn ? parseLocaleNumber(row[reverseMap.qtyIn]) : 0;
      const qtyOut = reverseMap.qtyOut ? parseLocaleNumber(row[reverseMap.qtyOut]) : 0;
      const existing = txMap.get(t);
      if (existing) {
        existing.count += 1;
        existing.totalQtyIn += qtyIn;
        existing.totalQtyOut += qtyOut;
      } else {
        txMap.set(t, {
          type: t,
          count: 1,
          totalQtyIn: qtyIn,
          totalQtyOut: qtyOut,
        });
      }
    }
  }

  dates.sort();

  return {
    transactionTypes: Array.from(txMap.values()),
    branches: Array.from(branchSet).sort(),
    locations: Array.from(locationSet).sort(),
    minDate: dates.length > 0 ? dates[0] : null,
    maxDate: dates.length > 0 ? dates[dates.length - 1] : null,
  };
}

function formatExcelDateCell(raw: unknown): string | null {
  if (typeof raw === 'number' && raw > 20000 && raw < 80000) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      const mm = String(parsed.m).padStart(2, '0');
      const dd = String(parsed.d).padStart(2, '0');
      return `${parsed.y}-${mm}-${dd}`;
    }
  }
  const str = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10);
  }
  return str || null;
}

export function aggregateTransactionalRows(
  rows: Record<string, unknown>[],
  mapping: Record<string, ImportTargetField>,
  txBucketMap: Record<string, TransactionBucket>,
  branchFilter: string,
  locationFilter: string,
  importRule: 'excel' | 'manual' = 'excel'
): ImportedInventoryRow[] {
  const reverseMap: Partial<Record<ImportTargetField, string>> = {};
  for (const [header, target] of Object.entries(mapping)) {
    if (target !== 'ignore' && !reverseMap[target]) {
      reverseMap[target] = header;
    }
  }

  interface AccItem {
    kodeStok: string;
    namaItem: string;
    harga: number;
    awalFisik: number;
    barangMasuk: number;
    btRetur: number;
    costing1: number;
    costing2: number;
    costing3: number;
    costing4: number;
    costing5: number;
    kategori: string;
    hasAwal: boolean;
    pendingCostings: RawPendingCosting[];
    stfIn: number;
    iuIn: number;
    stfOut: number;
    iuOut: number;
  }

  const grouped = new Map<string, AccItem>();

  for (const row of rows) {
    if (branchFilter !== 'ALL' && reverseMap.branch) {
      const b = String(row[reverseMap.branch] ?? '').trim();
      if (b !== branchFilter) continue;
    }
    if (locationFilter !== 'ALL' && reverseMap.location) {
      const loc = String(row[reverseMap.location] ?? '').trim();
      if (loc !== locationFilter) continue;
    }

    const kodeStok = reverseMap.kodeStok
      ? String(row[reverseMap.kodeStok] ?? '').trim()
      : '';
    const namaItem = reverseMap.namaItem
      ? String(row[reverseMap.namaItem] ?? '').trim()
      : '';

    if (!kodeStok && !namaItem) continue;

    const key = kodeStok
      ? kodeStok.toLowerCase()
      : namaItem.toLowerCase().replace(/\s+/g, ' ');
    let acc = grouped.get(key);
    if (!acc) {
      acc = {
        kodeStok,
        namaItem,
        harga: 0,
        awalFisik: 0,
        barangMasuk: 0,
        btRetur: 0,
        costing1: 0,
        costing2: 0,
        costing3: 0,
        costing4: 0,
        costing5: 0,
        kategori: reverseMap.kategori
          ? String(row[reverseMap.kategori] ?? '').trim()
          : '',
        hasAwal: false,
        pendingCostings: [],
        stfIn: 0,
        iuIn: 0,
        stfOut: 0,
        iuOut: 0,
      };
      grouped.set(key, acc);
    }

    if (!acc.namaItem && namaItem) acc.namaItem = namaItem;
    if (!acc.kodeStok && kodeStok) acc.kodeStok = kodeStok;

    const valUnit = reverseMap.valuePerUnit
      ? parseLocaleNumber(row[reverseMap.valuePerUnit])
      : reverseMap.harga
      ? parseLocaleNumber(row[reverseMap.harga])
      : 0;
    if (valUnit > 0) {
      acc.harga = Math.round(valUnit);
    }

    const txType = reverseMap.transactionType
      ? String(row[reverseMap.transactionType] ?? '').trim()
      : '';
    const docCode = reverseMap.documentCode
      ? String(row[reverseMap.documentCode] ?? '').trim()
      : '';
    const refNum = reverseMap.referenceNumber
      ? String(row[reverseMap.referenceNumber] ?? '').trim()
      : '';
    const docDate = reverseMap.documentDate
      ? formatExcelDateCell(row[reverseMap.documentDate]) || ''
      : '';

    const qtyIn = reverseMap.qtyIn ? parseLocaleNumber(row[reverseMap.qtyIn]) : 0;
    const qtyOut = reverseMap.qtyOut ? parseLocaleNumber(row[reverseMap.qtyOut]) : 0;

    let bucket: TransactionBucket = txBucketMap[txType] ?? 'ignore';

    // Fallback: if Transaction Type wasn't mapped, detect STF / IU from Document Code
    if (bucket === 'ignore' && docCode) {
      const upperDoc = docCode.toUpperCase();
      if (upperDoc.startsWith('STF')) {
        bucket = 'stfAuto';
      } else if (upperDoc.startsWith('IU')) {
        bucket = 'iuAuto';
      }
    }

    const txLower = txType.toLowerCase();

    // Rumus Excel (sheet LOOKUP_STF_IU): SUMIFS berdasarkan awalan Document Code.
    // STF*: Qty In -> Barang Masuk, Qty Out -> BT Retur
    // IU*:  Qty In -> Barang Masuk, Qty Out -> Pemakaian
    if (importRule === 'excel' && reverseMap.documentCode) {
      const prefix = docCode.toUpperCase();
      if (prefix.startsWith('STF')) {
        acc.barangMasuk += qtyIn;
        acc.stfIn += qtyIn;
        acc.btRetur += qtyOut;
        acc.stfOut += qtyOut;
      } else if (prefix.startsWith('IU')) {
        acc.barangMasuk += qtyIn;
        acc.iuIn += qtyIn;
        acc.costing3 += qtyOut;
        acc.iuOut += qtyOut;
      }
      continue;
    }

    if (bucket === 'awalFisik') {
      const qtyBalance = reverseMap.qtyBalance
        ? parseLocaleNumber(row[reverseMap.qtyBalance])
        : 0;
      const val = qtyIn > 0 ? qtyIn : qtyBalance;
      acc.awalFisik += val;
      acc.hasAwal = true;
    } else if (bucket === 'stfAuto') {
      if (qtyIn > 0) {
        acc.barangMasuk += qtyIn;
        acc.stfIn += qtyIn;
      }
      if (qtyOut > 0) {
        acc.btRetur += qtyOut;
        acc.stfOut += qtyOut;
      }
    } else if (bucket === 'iuAuto') {
      if (qtyIn > 0) {
        acc.barangMasuk += qtyIn;
        acc.iuIn += qtyIn;
      }
      if (qtyOut > 0) {
        const pendingQty = round2(qtyOut);
        acc.iuOut += pendingQty;
        acc.pendingCostings.push({
          qty: pendingQty,
          transactionType: txType || 'IU OUT',
          documentCode: docCode,
          documentDate: docDate,
          referenceNumber: refNum,
        });
      }
    } else if (bucket === 'barangMasuk') {
      const addVal = qtyIn > 0 ? qtyIn : qtyOut;
      acc.barangMasuk += addVal;
      if (txLower.includes('iu') || docCode.toUpperCase().startsWith('IU')) {
        acc.iuIn += addVal;
      } else if (txLower.includes('stf') || txLower.includes('transfer') || docCode.toUpperCase().startsWith('STF')) {
        acc.stfIn += addVal;
      }
    } else if (bucket === 'btRetur') {
      const addVal = qtyOut > 0 ? qtyOut : qtyIn;
      acc.btRetur += addVal;
      if (txLower.includes('stf') || txLower.includes('transfer') || docCode.toUpperCase().startsWith('STF')) {
        acc.stfOut += addVal;
      }
    } else if (bucket === 'costingPending') {
      const pendingQty = round2(qtyOut > 0 ? qtyOut : qtyIn);
      if (pendingQty > 0) {
        acc.iuOut += pendingQty;
        acc.pendingCostings.push({
          qty: pendingQty,
          transactionType: txType || 'IU OUT',
          documentCode: docCode,
          documentDate: docDate,
          referenceNumber: refNum,
        });
      }
    } else if (bucket === 'costing1') {
      acc.costing1 += qtyOut > 0 ? qtyOut : qtyIn;
    } else if (bucket === 'costing2') {
      acc.costing2 += qtyOut > 0 ? qtyOut : qtyIn;
    } else if (bucket === 'costing3') {
      acc.costing3 += qtyOut > 0 ? qtyOut : qtyIn;
    } else if (bucket === 'costing4') {
      acc.costing4 += qtyOut > 0 ? qtyOut : qtyIn;
    } else if (bucket === 'costing5') {
      acc.costing5 += qtyOut > 0 ? qtyOut : qtyIn;
    }
  }

  return Array.from(grouped.values()).map((acc) => ({
    kodeStok: acc.kodeStok,
    namaItem: acc.namaItem,
    harga: acc.harga,
    awalFisik: acc.hasAwal ? round2(acc.awalFisik) : undefined,
    barangMasuk: round2(acc.barangMasuk),
    btRetur: round2(acc.btRetur),
    costing1: round2(acc.costing1),
    costing2: round2(acc.costing2),
    costing3: round2(acc.costing3),
    costing4: round2(acc.costing4),
    costing5: round2(acc.costing5),
    kategori: acc.kategori || undefined,
    pendingCostings: acc.pendingCostings.length > 0 ? acc.pendingCostings : undefined,
    stfIn: round2(acc.stfIn),
    iuIn: round2(acc.iuIn),
    stfOut: round2(acc.stfOut),
    iuOut: round2(acc.iuOut),
  }));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function buildItemsFromMappedRows(
  rows: Record<string, unknown>[],
  mapping: Record<string, ImportTargetField>
): ImportedInventoryRow[] {
  const reverseMap: Partial<Record<ImportTargetField, string>> = {};
  for (const [header, target] of Object.entries(mapping)) {
    if (target !== 'ignore' && !reverseMap[target]) {
      reverseMap[target] = header;
    }
  }

  const results: ImportedInventoryRow[] = [];

  for (const row of rows) {
    const kodeStok = reverseMap.kodeStok
      ? String(row[reverseMap.kodeStok] ?? '').trim()
      : '';
    const namaItem = reverseMap.namaItem
      ? String(row[reverseMap.namaItem] ?? '').trim()
      : '';

    const checkText = `${kodeStok} ${namaItem}`.toLowerCase();
    if (!namaItem && !kodeStok) {
      continue;
    }
    if (
      checkText.includes('total plus') ||
      checkText.includes('total minus') ||
      checkText.includes('grand total') ||
      checkText === 'total' ||
      checkText === 'selisih'
    ) {
      continue;
    }

    const partial: ImportedInventoryRow = {
      kodeStok,
      namaItem,
    };

    const awalVal = reverseMap.awalFisik
      ? parseLocaleNumber(row[reverseMap.awalFisik])
      : undefined;

    if (awalVal !== undefined) partial.awalFisik = awalVal;

    const fisikVal = reverseMap.fisik
      ? parseLocaleNumber(row[reverseMap.fisik])
      : undefined;

    if (fisikVal !== undefined) partial.fisik = fisikVal;

    if (reverseMap.harga) {
      partial.harga = Math.round(parseLocaleNumber(row[reverseMap.harga]));
    } else if (reverseMap.valuePerUnit) {
      partial.harga = Math.round(parseLocaleNumber(row[reverseMap.valuePerUnit]));
    } else if (reverseMap.opnameValue) {
      const opVal = parseLocaleNumber(row[reverseMap.opnameValue]);
      const baseQty = awalVal || fisikVal || 0;
      if (opVal > 0 && baseQty > 0) {
        partial.harga = Math.round(opVal / baseQty);
      }
    }

    if (reverseMap.barangMasuk)
      partial.barangMasuk = parseLocaleNumber(row[reverseMap.barangMasuk]);
    if (reverseMap.btRetur)
      partial.btRetur = parseLocaleNumber(row[reverseMap.btRetur]);
    if (reverseMap.costing1)
      partial.costing1 = parseLocaleNumber(row[reverseMap.costing1]);
    if (reverseMap.costing2)
      partial.costing2 = parseLocaleNumber(row[reverseMap.costing2]);
    if (reverseMap.costing3)
      partial.costing3 = parseLocaleNumber(row[reverseMap.costing3]);
    if (reverseMap.costing4)
      partial.costing4 = parseLocaleNumber(row[reverseMap.costing4]);
    if (reverseMap.costing5)
      partial.costing5 = parseLocaleNumber(row[reverseMap.costing5]);
    if (reverseMap.kategori) {
      partial.kategori = String(row[reverseMap.kategori] ?? '').trim();
    }
    if (reverseMap.saldoAkhir) {
      partial.saldoAkhirOverride = parseLocaleNumber(row[reverseMap.saldoAkhir]);
    }

    results.push(partial);
  }

  return results;
}

export function downloadMasterTemplate(): void {
  const rows = [
    [
      'No',
      'Product Name',
      'Product Code',
      'Category',
      'Sub Category',
      'Unit',
      'Opname Qty',
      'Opname Value',
    ],
    [
      1,
      'STANDING LOLLIPOP AKRILIK 18*18 CM (16 LUBANG)',
      'STO1901',
      'GUDANG STOCK',
      'GUDANG STOCK',
      'PCS',
      4,
      '',
    ],
    [
      2,
      'CANGKIR ESPRESSO HITAM 170 ML + PIRING ALAS',
      'STO1781',
      'GUDANG STOCK',
      'GUDANG STOCK',
      'PCS',
      9,
      '',
    ],
    [
      3,
      'ASBAK ROKOK KERAMIK PUTIH',
      'STO0428',
      'GUDANG STOCK',
      'GUDANG STOCK',
      'PCS',
      13,
      '',
    ],
  ];

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 6 },
    { wch: 48 },
    { wch: 15 },
    { wch: 16 },
    { wch: 16 },
    { wch: 8 },
    { wch: 12 },
    { wch: 14 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Master_Barang_Awal');
  XLSX.writeFile(wb, 'Template_Master_Barang_Awal.xlsx');
}

export function downloadFisikTemplate(): void {
  const rows = [
    [
      'No',
      'Product Name',
      'Product Code',
      'Category',
      'Sub Category',
      'Unit',
      'Opname Qty',
      'Opname Value',
    ],
    [
      1,
      'STANDING LOLLIPOP AKRILIK 18*18 CM (16 LUBANG)',
      'STO1901',
      'GUDANG STOCK',
      'GUDANG STOCK',
      'PCS',
      4,
      '',
    ],
    [
      2,
      'CANGKIR ESPRESSO HITAM 170 ML + PIRING ALAS',
      'STO1781',
      'GUDANG STOCK',
      'GUDANG STOCK',
      'PCS',
      8,
      '',
    ],
    [
      3,
      'ASBAK ROKOK KERAMIK PUTIH',
      'STO0428',
      'GUDANG STOCK',
      'GUDANG STOCK',
      'PCS',
      11,
      '',
    ],
  ];

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 6 },
    { wch: 48 },
    { wch: 15 },
    { wch: 16 },
    { wch: 16 },
    { wch: 8 },
    { wch: 12 },
    { wch: 14 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Opname_Barang_Fisik');
  XLSX.writeFile(wb, 'Template_Barang_Fisik.xlsx');
}

export function downloadHargaTemplate(): void {
  const rows = [
    ['Nama Item', '@Harga'],
    ['STANDING LOLLIPOP AKRILIK 18*18 CM (16 LUBANG)', 138000],
    ['CANGKIR ESPRESSO HITAM 170 ML + PIRING ALAS', 1],
    ['ALAS STEAMAN 18"', 62100],
    ['ASBAK ROKOK KERAMIK PUTIH', 17300],
  ];

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 48 }, { wch: 16 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Daftar_Harga');
  XLSX.writeFile(wb, 'Template_Daftar_Harga.xlsx');
}

export function downloadMovementTemplate(): void {
  const rows = [
    [
      'Product Code',
      'Product Name',
      'Branch',
      'Location',
      'UoM',
      'Transaction Type',
      'Reference Number',
      'Document Code',
      'Document Date',
      'Value Per Unit',
      'Qty In',
      'Amount In',
      'Qty Out',
      'Amount Out',
      'Qty Balance',
      'Amount Balance',
    ],
    [
      'STO1901',
      'STANDING LOLLIPOP AKRILIK 18*18 CM (16 LUBANG)',
      'Nelayan Cafe Brastagi Cemara',
      'Nelayan Berastagi Cemara',
      'PCS',
      'Beginning',
      '',
      'Opening',
      '',
      138000,
      4,
      552000,
      0,
      0,
      4,
      552000,
    ],
    [
      'STO1901',
      'STANDING LOLLIPOP AKRILIK 18*18 CM (16 LUBANG)',
      'Nelayan Cafe Brastagi Cemara',
      'Nelayan Berastagi Cemara',
      'PCS',
      'STF IN',
      '',
      'STFI20261201001',
      '2026-12-01',
      138000,
      2,
      276000,
      0,
      0,
      6,
      828000,
    ],
    [
      'STO1901',
      'STANDING LOLLIPOP AKRILIK 18*18 CM (16 LUBANG)',
      'Nelayan Cafe Brastagi Cemara',
      'Nelayan Berastagi Cemara',
      'PCS',
      'IU IN',
      '',
      'IUI20261203001',
      '2026-12-03',
      138000,
      1,
      138000,
      0,
      0,
      7,
      966000,
    ],
    [
      'STO0428',
      'ASBAK ROKOK KERAMIK PUTIH',
      'Nelayan Cafe Brastagi Cemara',
      'Nelayan Berastagi Cemara',
      'PCS',
      'STF OUT',
      '',
      'STFO20261204001',
      '2026-12-04',
      17300,
      0,
      0,
      1,
      17300,
      12,
      207600,
    ],
    [
      'STO0428',
      'ASBAK ROKOK KERAMIK PUTIH',
      'Nelayan Cafe Brastagi Cemara',
      'Nelayan Berastagi Cemara',
      'PCS',
      'IU OUT',
      'Pecah di area hall',
      'IUO20261205001',
      '2026-12-05',
      17300,
      0,
      0,
      2,
      34600,
      10,
      173000,
    ],
  ];

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 14 },
    { wch: 44 },
    { wch: 24 },
    { wch: 24 },
    { wch: 10 },
    { wch: 16 },
    { wch: 20 },
    { wch: 18 },
    { wch: 13 },
    { wch: 14 },
    { wch: 10 },
    { wch: 14 },
    { wch: 10 },
    { wch: 14 },
    { wch: 12 },
    { wch: 15 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Stock_Movement_Report');
  XLSX.writeFile(wb, 'Template_Stock_Movement_Report.xlsx');
}

export function exportCurrentInventoryExcel(
  items: InventoryItem[],
  costingLabels: [string, string, string, string, string]
): void {
  const rows = [
    [
      'No',
      'KODE STOK',
      'Nama Item',
      '@Harga',
      'Awal (Fisik)',
      'Barang Masuk',
      'BT Retur',
      costingLabels[0],
      costingLabels[1],
      costingLabels[2],
      costingLabels[3],
      costingLabels[4],
      'Fisik',
      'Kategori',
    ],
    ...items.map((item, idx) => [
      idx + 1,
      item.kodeStok,
      item.namaItem,
      item.harga,
      item.awalFisik,
      item.barangMasuk,
      item.btRetur,
      item.costing1,
      item.costing2,
      item.costing3,
      item.costing4,
      item.costing5,
      item.fisik,
      item.kategori,
    ]),
  ];

  const ws = XLSX.utils.aoa_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Inventory');
  XLSX.writeFile(wb, 'Backup_Data_Inventory.xlsx');
}

// Export dengan rumus Excel aktif, mengikuti susunan kolom sheet "Operational" pada template.
export function exportInventoryWithFormulas(
  items: InventoryItem[],
  config: ReportConfig
): void {
  const labels = config.costingLabels;
  const ws = XLSX.utils.aoa_to_sheet([
    [`${config.title}\n${config.period}`],
    ['No', 'Nama Item', '@Harga', 'Awal (Fisik)', 'Barang Masuk', 'BT Retur',
      `Costing Report (${config.costingPeriod})`, '', '', '', '',
      'Saldo Akhir', '', 'Fisik', '+/-', 'Nominal', 'Nilai Fisik', 'Kategori', 'KODE STOK'],
    ['', '', '', '', '', '', ...labels],
  ]);

  const put = (ref: string, v: number, f: string) => {
    ws[ref] = { t: 'n', v, f, z: '#,##0.##;(#,##0.##);"-"' };
  };
  const sign = config.btReturSign === 'add' ? '+' : '-';
  const first = 4;
  let plus = 0;
  let minus = 0;

  items.forEach((item, idx) => {
    const r = first + idx;
    const m = calculateItemMetrics(item, config);
    XLSX.utils.sheet_add_aoa(
      ws,
      [[idx + 1, item.namaItem, item.harga, item.awalFisik, item.barangMasuk, item.btRetur,
        item.costing1, item.costing2, item.costing3, item.costing4, item.costing5,
        m.saldoAkhir, '', item.fisik, m.diffQty, m.diffRp, item.harga * item.fisik,
        item.kategori, item.kodeStok]],
      { origin: `A${r}` }
    );
    // Saldo yang diisi manual (override) tetap berupa angka
    if (item.saldoAkhirOverride === null || item.saldoAkhirOverride === undefined) {
      put(`L${r}`, m.saldoAkhir, `D${r}+E${r}-G${r}-H${r}-I${r}-J${r}-K${r}${sign}F${r}`);
    }
    put(`O${r}`, m.diffQty, `N${r}-L${r}`);
    put(`P${r}`, m.diffRp, `O${r}*C${r}`);
    put(`Q${r}`, item.harga * item.fisik, `C${r}*N${r}`);
    if (m.diffRp > 0) plus += m.diffRp;
    else minus += m.diffRp;
  });

  const last = first + items.length - 1;
  const totals: [string, number, string][] = [
    ['TOTAL PLUS', plus, `SUMIF(P${first}:P${last},">0")`],
    ['TOTAL MINUS', minus, `SUMIF(P${first}:P${last},"<0")`],
    ['SELISIH', plus + minus, `SUM(P${first}:P${last})`],
  ];
  totals.forEach(([label, value, formula], i) => {
    const r = last + 1 + i;
    XLSX.utils.sheet_add_aoa(ws, [[label]], { origin: `A${r}` });
    put(`P${r}`, value, formula);
  });

  ws['!merges'] = ['A1:S1', 'G2:K2', 'A2:A3', 'B2:B3', 'C2:C3', 'D2:D3', 'E2:E3', 'F2:F3',
    'L2:L3', 'N2:N3', 'O2:O3', 'P2:P3', 'Q2:Q3', 'R2:R3', 'S2:S3'].map((x) =>
    XLSX.utils.decode_range(x)
  );
  ws['!cols'] = [6, 48, 12, 12, 13, 10, 10, 10, 12, 10, 10, 12, 2, 10, 10, 15, 15, 16, 14].map(
    (wch) => ({ wch })
  );

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Operational');
  XLSX.writeFile(wb, 'Laporan_Inventory_Rumus.xlsx');
}
