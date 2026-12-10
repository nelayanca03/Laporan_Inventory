export interface PendingCostingEntry {
  id: string;
  itemId: string;
  kodeStok: string;
  namaItem: string;
  qty: number;
  transactionType: string;
  documentCode: string;
  documentDate: string;
  referenceNumber: string;
}

export interface InventoryItem {
  id: string;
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
  fisik: number;
  kategori: string;
  saldoAkhirOverride?: number | null;
}

export interface SignatureBox {
  title: string;
  subtitle: string;
}

export interface ReportConfig {
  title: string;
  period: string;
  costingPeriod: string;
  costingLabels: [string, string, string, string, string];
  btReturSign: 'subtract' | 'add';
  importRule: 'excel' | 'manual';
  diffQtyLabel: string;
  diffRpLabel: string;
  signatures: [SignatureBox, SignatureBox, SignatureBox, SignatureBox];
}

export interface CalculatedItemMetrics {
  costingTotal: number;
  saldoAkhir: number;
  diffQty: number;
  diffRp: number;
}

export interface ReportSummary {
  totalItems: number;
  totalValuation: number;
  totalPlus: number;
  totalMinus: number;
  selisih: number;
  itemsWithVariance: number;
}

export type ImportTargetField =
  | 'ignore'
  | 'kodeStok'
  | 'namaItem'
  | 'harga'
  | 'opnameValue'
  | 'awalFisik'
  | 'barangMasuk'
  | 'btRetur'
  | 'costing1'
  | 'costing2'
  | 'costing3'
  | 'costing4'
  | 'costing5'
  | 'saldoAkhir'
  | 'fisik'
  | 'kategori'
  // Transactional Stock Movement Report columns
  | 'transactionType'
  | 'valuePerUnit'
  | 'qtyIn'
  | 'qtyOut'
  | 'qtyBalance'
  | 'branch'
  | 'location'
  | 'documentDate'
  | 'documentCode'
  | 'referenceNumber';

export type TransactionBucket =
  | 'ignore'
  | 'awalFisik'
  | 'barangMasuk'
  | 'btRetur'
  | 'stfAuto'
  | 'iuAuto'
  | 'costingPending'
  | 'costing1'
  | 'costing2'
  | 'costing3'
  | 'costing4'
  | 'costing5';

export interface RawPendingCosting {
  qty: number;
  transactionType: string;
  documentCode: string;
  documentDate: string;
  referenceNumber: string;
}

export interface ImportedInventoryRow extends Partial<InventoryItem> {
  pendingCostings?: RawPendingCosting[];
  stfIn?: number;
  iuIn?: number;
  stfOut?: number;
  iuOut?: number;
}

export interface ParsedSheetResult {
  fileName: string;
  sheetNames: string[];
  selectedSheet: string;
  headerRowIndex: number;
  headers: string[];
  rows: Record<string, unknown>[];
  rawMatrix: unknown[][];
}

export interface MovementImportOptions {
  strategy: 'merge_keep_master' | 'replace_all';
  addUnmatched: boolean;
  keepMasterAwalFisik: boolean;
  accumulateMutations: boolean;
}
