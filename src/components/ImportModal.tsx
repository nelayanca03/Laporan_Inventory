import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  ImportedInventoryRow,
  ImportTargetField,
  InventoryItem,
  MovementImportOptions,
  ParsedSheetResult,
  TransactionBucket,
} from '../types/inventory';
import {
  formatIdNumber,
  normalizeCodeExact,
  normalizeCodeLoose,
  normalizeItemName,
} from '../utils/calculations';
import {
  aggregateTransactionalRows,
  analyzeTransactionalSheet,
  autoClassifyTransactionType,
  autoMapHeaders,
  buildItemsFromMappedRows,
  downloadFisikTemplate,
  downloadHargaTemplate,
  downloadMasterTemplate,
  downloadMovementTemplate,
  extractSheetRows,
  ImportModeKind,
  isTransactionalMapping,
  parseSpreadsheetFile,
} from '../utils/excelParser';

export type ImportModeType = ImportModeKind;

export interface FisikImportOptions {
  zeroUnmatchedMaster: boolean;
  addUnmatched: boolean;
}

interface ImportModalProps {
  mode: ImportModeType;
  costingLabels: [string, string, string, string, string];
  importRule: 'excel' | 'manual';
  existingItems: InventoryItem[];
  onClose: () => void;
  onImportMaster: (
    imported: ImportedInventoryRow[],
    strategy: 'replace' | 'merge'
  ) => void;
  onImportMovement: (
    imported: ImportedInventoryRow[],
    options: MovementImportOptions
  ) => void;
  onImportFisik: (
    imported: ImportedInventoryRow[],
    options: FisikImportOptions
  ) => void;
  onImportHarga: (imported: ImportedInventoryRow[]) => void;
}

export const ImportModal: React.FC<ImportModalProps> = ({
  mode,
  costingLabels,
  importRule,
  existingItems,
  onClose,
  onImportMaster,
  onImportMovement,
  onImportFisik,
  onImportHarga,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [inputTab, setInputTab] = useState<'file' | 'paste'>(
    mode === 'harga' ? 'paste' : 'file'
  );
  const [pasteText, setPasteText] = useState('');
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [parsed, setParsed] = useState<ParsedSheetResult | null>(null);
  const [mapping, setMapping] = useState<Record<string, ImportTargetField>>({});
  const [txBucketMap, setTxBucketMap] = useState<Record<string, TransactionBucket>>({});
  const [branchFilter, setBranchFilter] = useState<string>('ALL');
  const [locationFilter, setLocationFilter] = useState<string>('ALL');
  const [showColumnMapping, setShowColumnMapping] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Strategy states
  const [masterStrategy, setMasterStrategy] = useState<'replace' | 'merge'>('replace');
  const [movementStrategy, setMovementStrategy] = useState<
    'merge_keep_master' | 'replace_all'
  >(existingItems.length > 0 ? 'merge_keep_master' : 'replace_all');
  const [addUnmatched, setAddUnmatched] = useState<boolean>(
    mode === 'movement' && existingItems.length === 0
  );
  const [keepMasterAwalFisik, setKeepMasterAwalFisik] = useState<boolean>(true);
  const [accumulateMutations, setAccumulateMutations] = useState<boolean>(true);
  const [zeroUnmatchedMaster, setZeroUnmatchedMaster] = useState<boolean>(false);
  const [previewFilter, setPreviewFilter] = useState<'matched' | 'all'>(
    mode !== 'master' && existingItems.length > 0 ? 'matched' : 'all'
  );

  const existingCodeSet = useMemo(() => {
    const s = new Set<string>();
    existingItems.forEach((it) => {
      const k = normalizeCodeExact(it.kodeStok);
      if (k) s.add(k);
    });
    return s;
  }, [existingItems]);

  const existingLooseCodeSet = useMemo(() => {
    const s = new Set<string>();
    existingItems.forEach((it) => {
      const k = normalizeCodeLoose(it.kodeStok);
      if (k) s.add(k);
    });
    return s;
  }, [existingItems]);

  const existingNameSet = useMemo(() => {
    const s = new Set<string>();
    existingItems.forEach((it) => {
      const k = normalizeItemName(it.namaItem);
      if (k) s.add(k);
    });
    return s;
  }, [existingItems]);

  const isRowMatched = (item: ImportedInventoryRow): boolean => {
    const exactCode = normalizeCodeExact(item.kodeStok);
    const normName = normalizeItemName(item.namaItem);
    const looseCode = normalizeCodeLoose(item.kodeStok);
    return (
      (exactCode !== '' && existingCodeSet.has(exactCode)) ||
      (normName !== '' && existingNameSet.has(normName)) ||
      (looseCode !== '' && existingLooseCodeSet.has(looseCode))
    );
  };

  const targetFieldOptions: { value: ImportTargetField; label: string }[] =
    useMemo(() => {
      if (mode === 'master') {
        return [
          { value: 'ignore', label: 'Abaikan Kolom' },
          { value: 'kodeStok', label: 'KODE STOK (Product Code)' },
          { value: 'namaItem', label: 'Nama Item (Product Name)' },
          { value: 'awalFisik', label: 'Awal / Fisik (Opname Qty)' },
          { value: 'harga', label: '@Harga Satuan' },
          { value: 'opnameValue', label: 'Opname Value (Total Nilai)' },
          { value: 'kategori', label: 'Kategori' },
        ];
      }
      if (mode === 'fisik') {
        return [
          { value: 'ignore', label: 'Abaikan Kolom' },
          { value: 'kodeStok', label: 'KODE STOK (Product Code)' },
          { value: 'namaItem', label: 'Nama Item (Product Name)' },
          { value: 'fisik', label: 'Fisik / Opname Akhir (Opname Qty)' },
          { value: 'harga', label: '@Harga Satuan (Opsional)' },
          { value: 'kategori', label: 'Kategori (Opsional)' },
        ];
      }
      if (mode === 'harga') {
        return [
          { value: 'ignore', label: 'Abaikan Kolom' },
          { value: 'kodeStok', label: 'KODE STOK (Product Code)' },
          { value: 'namaItem', label: 'Nama Item (Product Name)' },
          { value: 'harga', label: '@Harga' },
        ];
      }
      return [
        { value: 'ignore', label: 'Abaikan Kolom' },
        { value: 'kodeStok', label: 'KODE STOK (Product Code)' },
        { value: 'namaItem', label: 'Nama Item (Product Name)' },
        { value: 'transactionType', label: 'Transaction Type (ERP)' },
        { value: 'valuePerUnit', label: 'Value Per Unit (@Harga)' },
        { value: 'qtyIn', label: 'Qty In (Transaksional)' },
        { value: 'qtyOut', label: 'Qty Out (Transaksional)' },
        { value: 'qtyBalance', label: 'Qty Balance (Transaksional)' },
        { value: 'branch', label: 'Branch (Filter)' },
        { value: 'location', label: 'Location (Filter)' },
        { value: 'documentCode', label: 'Document Code' },
        { value: 'referenceNumber', label: 'Reference Number' },
        { value: 'documentDate', label: 'Document Date' },
        { value: 'harga', label: '@Harga (Format Ringkasan)' },
        { value: 'awalFisik', label: 'Awal (Fisik)' },
        { value: 'barangMasuk', label: 'Barang Masuk' },
        { value: 'btRetur', label: 'BT Retur' },
        { value: 'costing1', label: `Costing: ${costingLabels[0]}` },
        { value: 'costing2', label: `Costing: ${costingLabels[1]}` },
        { value: 'costing3', label: `Costing: ${costingLabels[2]}` },
        { value: 'costing4', label: `Costing: ${costingLabels[3]}` },
        { value: 'costing5', label: `Costing: ${costingLabels[4]}` },
        { value: 'saldoAkhir', label: 'Saldo Akhir (Opsional)' },
        { value: 'fisik', label: 'Fisik (Stock Opname)' },
        { value: 'kategori', label: 'Kategori' },
      ];
    }, [mode, costingLabels]);

  const txBucketOptions: { value: TransactionBucket; label: string }[] = useMemo(
    () => [
      { value: 'awalFisik', label: 'Awal (Fisik) / Opening' },
      { value: 'barangMasuk', label: 'Barang Masuk (STF IN / IU IN)' },
      { value: 'btRetur', label: 'BT Retur (STF OUT)' },
      {
        value: 'costingPending',
        label: 'Costing Report — Pilih Kolom via Notifikasi (IU OUT)',
      },
      {
        value: 'stfAuto',
        label: 'Otomatis STF: Qty In → Barang Masuk, Qty Out → BT Retur',
      },
      {
        value: 'iuAuto',
        label: 'Otomatis IU: Qty In → Barang Masuk, Qty Out → Notifikasi Costing',
      },
      { value: 'costing1', label: `Langsung ke Costing: ${costingLabels[0]}` },
      { value: 'costing2', label: `Langsung ke Costing: ${costingLabels[1]}` },
      { value: 'costing3', label: `Langsung ke Costing: ${costingLabels[2]}` },
      { value: 'costing4', label: `Langsung ke Costing: ${costingLabels[3]}` },
      { value: 'costing5', label: `Langsung ke Costing: ${costingLabels[4]}` },
      { value: 'ignore', label: 'Abaikan Transaksi Ini' },
    ],
    [costingLabels]
  );

  const initializeParsedSheet = (
    nextParsed: ParsedSheetResult,
    nextWorkbook: XLSX.WorkBook
  ) => {
    const autoMap = autoMapHeaders(
      nextParsed.headers,
      costingLabels,
      mode,
      nextParsed.rows
    );
    setWorkbook(nextWorkbook);
    setParsed(nextParsed);
    setMapping(autoMap);
    setBranchFilter('ALL');
    setLocationFilter('ALL');

    const transactional = mode === 'movement' && isTransactionalMapping(autoMap);
    setShowColumnMapping(!transactional);

    if (transactional) {
      const analysis = analyzeTransactionalSheet(nextParsed.rows, autoMap);
      const nextTxMap: Record<string, TransactionBucket> = {};
      for (const tx of analysis.transactionTypes) {
        nextTxMap[tx.type] = autoClassifyTransactionType(tx.type, costingLabels);
      }
      setTxBucketMap(nextTxMap);
    } else {
      setTxBucketMap({});
    }
  };

  const handleFileSelected = async (file: File) => {
    setErrorMsg(null);
    try {
      const result = await parseSpreadsheetFile(file);
      initializeParsedSheet(result.parsed, result.workbook);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `Gagal membaca file: ${err.message}`
          : 'Gagal membaca file Excel/CSV.'
      );
    }
  };

  const handleParsePaste = () => {
    setErrorMsg(null);
    const trimmed = pasteText.trim();
    if (!trimmed) {
      setErrorMsg('Tempel data tabel dari Excel atau CSV terlebih dahulu.');
      return;
    }

    try {
      const lines = trimmed
        .split(/\r?\n/)
        .map((line) => (line.includes('\t') ? line.split('\t') : line.split(',')));
      const ws = XLSX.utils.aoa_to_sheet(lines);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Tempel');
      const sheetData = extractSheetRows(wb, 'Tempel');
      const parsedResult: ParsedSheetResult = {
        fileName: 'Data Tempelan',
        sheetNames: ['Tempel'],
        ...sheetData,
      };
      initializeParsedSheet(parsedResult, wb);
    } catch {
      setErrorMsg('Format data tempelan tidak valid.');
    }
  };

  const handleSheetChange = (sheetName: string) => {
    if (!workbook || !parsed) return;
    const sheetData = extractSheetRows(workbook, sheetName);
    initializeParsedSheet({ ...parsed, ...sheetData }, workbook);
  };

  const handleHeaderRowChange = (newRowIdx: number) => {
    if (!workbook || !parsed) return;
    const sheetData = extractSheetRows(workbook, parsed.selectedSheet, newRowIdx);
    initializeParsedSheet({ ...parsed, ...sheetData }, workbook);
  };

  const handleMappingChange = (header: string, target: ImportTargetField) => {
    const nextMapping = { ...mapping, [header]: target };
    setMapping(nextMapping);
    if (parsed && mode === 'movement' && isTransactionalMapping(nextMapping)) {
      const analysis = analyzeTransactionalSheet(parsed.rows, nextMapping);
      setTxBucketMap((prev) => {
        const next = { ...prev };
        for (const tx of analysis.transactionTypes) {
          if (!next[tx.type]) {
            next[tx.type] = autoClassifyTransactionType(tx.type, costingLabels);
          }
        }
        return next;
      });
    }
  };

  const isTransactional = useMemo(
    () => mode === 'movement' && isTransactionalMapping(mapping),
    [mode, mapping]
  );

  const txAnalysis = useMemo(() => {
    if (!parsed || !isTransactional) return null;
    return analyzeTransactionalSheet(parsed.rows, mapping);
  }, [parsed, isTransactional, mapping]);

  const mappedItems = useMemo(() => {
    if (!parsed) return [];
    if (isTransactional) {
      return aggregateTransactionalRows(
        parsed.rows,
        mapping,
        txBucketMap,
        branchFilter,
        locationFilter,
        importRule
      );
    }
    return buildItemsFromMappedRows(parsed.rows, mapping);
  }, [parsed, isTransactional, mapping, txBucketMap, branchFilter, locationFilter, importRule]);

  const matchStats = useMemo(() => {
    let matched = 0;
    let unmatched = 0;
    let matchedWithStfIu = 0;
    let totalStfIn = 0;
    let totalIuIn = 0;
    let totalStfOut = 0;
    let totalIuOut = 0;

    for (const item of mappedItems) {
      if (isRowMatched(item)) {
        matched++;
        const stfIn = item.stfIn || 0;
        const iuIn = item.iuIn || 0;
        const stfOut = item.stfOut || 0;
        const iuOut = item.iuOut || 0;
        const hasActivity =
          stfIn > 0 ||
          iuIn > 0 ||
          stfOut > 0 ||
          iuOut > 0 ||
          (item.barangMasuk || 0) > 0 ||
          (item.btRetur || 0) > 0 ||
          (item.pendingCostings?.length || 0) > 0;
        if (hasActivity) matchedWithStfIu++;
        totalStfIn += stfIn;
        totalIuIn += iuIn;
        totalStfOut += stfOut;
        totalIuOut += iuOut;
      } else {
        unmatched++;
      }
    }
    return {
      matched,
      unmatched,
      matchedWithStfIu,
      totalStfIn,
      totalIuIn,
      totalStfOut,
      totalIuOut,
    };
  }, [mappedItems, existingCodeSet, existingLooseCodeSet, existingNameSet]);

  const previewRows = useMemo(() => {
    const showOnlyMatched =
      mode !== 'master' &&
      existingItems.length > 0 &&
      previewFilter === 'matched' &&
      matchStats.matched > 0;

    const base = showOnlyMatched
      ? mappedItems.filter((it) => isRowMatched(it))
      : mappedItems;

    if (mode === 'movement') {
      const sorted = [...base].sort((a, b) => {
        const scoreA =
          (a.barangMasuk || 0) +
          (a.btRetur || 0) +
          (a.iuOut || 0) +
          (a.pendingCostings?.reduce((s, e) => s + e.qty, 0) || 0);
        const scoreB =
          (b.barangMasuk || 0) +
          (b.btRetur || 0) +
          (b.iuOut || 0) +
          (b.pendingCostings?.reduce((s, e) => s + e.qty, 0) || 0);
        return scoreB - scoreA;
      });
      return sorted.slice(0, 10);
    }

    return base.slice(0, 8);
  }, [
    mappedItems,
    mode,
    existingItems.length,
    previewFilter,
    matchStats.matched,
    existingCodeSet,
    existingLooseCodeSet,
    existingNameSet,
  ]);

  const hasNameOrCodeMapping = useMemo(() => {
    const values = Object.values(mapping);
    return values.includes('namaItem') || values.includes('kodeStok');
  }, [mapping]);

  const modalTitle =
    mode === 'master'
      ? 'Import Nama Barang Awal (Kolom Awal Fisik)'
      : mode === 'fisik'
      ? 'Import Barang Fisik / Opname Akhir (Kolom Fisik)'
      : mode === 'harga'
      ? 'Import Daftar Harga (@Harga)'
      : 'Import Stock Movement Report';

  const modalSubtitle =
    mode === 'master'
      ? 'Format Product Name, Product Code, Category, Unit, Opname Qty → mengisi daftar barang & kolom Awal (Fisik).'
      : mode === 'fisik'
      ? 'Format sama seperti Import Barang Awal (Product Name, Product Code, Opname Qty), namun otomatis mengisi kolom Fisik (Opname Akhir).'
      : mode === 'harga'
      ? 'Tempel langsung 2 kolom (Nama Item & Harga) dari Excel atau unggah file .xlsx/.csv untuk memperbarui kolom @Harga.'
      : 'Mendukung laporan Stock Movement transaksional ERP (STF IN, IU IN, STF OUT, IU OUT, Value Per Unit).';

  const handleDownloadTemplate = () => {
    if (mode === 'master') downloadMasterTemplate();
    else if (mode === 'fisik') downloadFisikTemplate();
    else if (mode === 'harga') downloadHargaTemplate();
    else downloadMovementTemplate();
  };

  const templateButtonLabel =
    mode === 'master'
      ? 'Unduh Contoh Master (.xlsx)'
      : mode === 'fisik'
      ? 'Unduh Contoh Barang Fisik (.xlsx)'
      : mode === 'harga'
      ? 'Unduh Contoh Daftar Harga (.xlsx)'
      : 'Unduh Contoh Movement (.xlsx)';

  const handleConfirm = () => {
    if (!parsed || mappedItems.length === 0) {
      setErrorMsg('Tidak ada baris data valid yang bisa diimport.');
      return;
    }
    if (!hasNameOrCodeMapping) {
      setErrorMsg('Minimal petakan kolom "KODE STOK" atau "Nama Item".');
      return;
    }

    if (mode === 'master') {
      onImportMaster(mappedItems, masterStrategy);
    } else if (mode === 'fisik') {
      onImportFisik(mappedItems, {
        zeroUnmatchedMaster,
        addUnmatched,
      });
    } else if (mode === 'harga') {
      onImportHarga(mappedItems);
    } else {
      onImportMovement(mappedItems, {
        strategy: movementStrategy,
        addUnmatched,
        keepMasterAwalFisik,
        accumulateMutations,
      });
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{modalTitle}</h2>
            <p className="mt-0.5 text-xs text-slate-500">{modalSubtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Tutup modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* Source Selector & Template */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 rounded-md bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setInputTab('file')}
                className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  inputTab === 'file'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Unggah File Excel / CSV
              </button>
              <button
                type="button"
                onClick={() => setInputTab('paste')}
                className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  inputTab === 'paste'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tempel dari Excel
              </button>
            </div>

            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              {templateButtonLabel}
            </button>
          </div>

          {/* File Upload or Paste */}
          {inputTab === 'file' ? (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files?.[0];
                if (file) void handleFileSelected(file);
              }}
              onClick={() => fileInputRef.current?.click()}
              className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-6 py-6 text-center transition-colors hover:border-slate-400 hover:bg-slate-50"
            >
              <Upload className="h-6 w-6 text-slate-400" />
              <p className="mt-2 text-sm font-medium text-slate-800">
                {parsed
                  ? `File terpilih: ${parsed.fileName} (${parsed.rows.length} baris)`
                  : 'Klik atau seret file Excel (.xlsx, .xls) atau CSV ke sini'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {mode === 'fisik'
                  ? 'Kolom Product Code, Product Name, dan Opname Qty dipetakan otomatis ke kolom Fisik.'
                  : mode === 'harga'
                  ? 'Mendukung 2 kolom (Nama Item & Harga) baik dengan atau tanpa baris header.'
                  : mode === 'master'
                  ? 'Kolom Product Code, Product Name, dan Opname Qty dipetakan otomatis ke Awal (Fisik).'
                  : 'Baris transaksi per Product Code akan otomatis digabung dan dihitung totalnya.'}
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFileSelected(file);
                }}
              />
            </div>
          ) : (
            <div className="space-y-2">
              <textarea
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                rows={5}
                placeholder={
                  mode === 'harga'
                    ? 'Salin 2 kolom (Nama Item dan Harga) dari Excel lalu tempel langsung di sini — tanpa header pun bisa...'
                    : 'Salin baris dan kolom dari Excel (termasuk baris header), lalu tempel di sini...'
                }
                className="w-full rounded-md border border-slate-300 p-3 font-mono-tabular text-xs text-slate-800 focus:border-slate-900 focus:outline-none"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleParsePaste}
                  className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  Proses Data Tempelan
                </button>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Parsed Content */}
          {parsed && (
            <div className="space-y-4 border-t border-slate-200 pt-4">
              {/* Sheet, Header Row & Detection Info */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-4">
                  {parsed.sheetNames.length > 1 && (
                    <label className="flex items-center gap-2 text-xs text-slate-700">
                      <span className="font-medium">Sheet:</span>
                      <select
                        value={parsed.selectedSheet}
                        onChange={(e) => handleSheetChange(e.target.value)}
                        className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs"
                      >
                        {parsed.sheetNames.map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  <label className="flex items-center gap-2 text-xs text-slate-700">
                    <span className="font-medium">Baris Header:</span>
                    <select
                      value={parsed.headerRowIndex}
                      onChange={(e) => handleHeaderRowChange(Number(e.target.value))}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs"
                    >
                      <option value={-1}>
                        Tanpa Header (Data langsung mulai Baris 1)
                      </option>
                      {parsed.rawMatrix.slice(0, 15).map((row, idx) => {
                        const preview = (Array.isArray(row) ? row : [])
                          .filter(Boolean)
                          .slice(0, 4)
                          .join(' | ');
                        return (
                          <option key={idx} value={idx}>
                            Baris {idx + 1}
                            {preview ? ` — ${preview.slice(0, 45)}` : ''}
                          </option>
                        );
                      })}
                    </select>
                  </label>
                </div>

                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <span>
                    {isTransactional
                      ? `Format Transaksional ERP · ${parsed.rows.length} baris → ${mappedItems.length} produk unik`
                      : `${mappedItems.length} baris data terdeteksi`}
                  </span>
                  {txAnalysis?.minDate && txAnalysis?.maxDate && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">
                        {txAnalysis.minDate} s/d {txAnalysis.maxDate}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Transactional ERP Section */}
              {isTransactional && txAnalysis && (
                <div className="space-y-4 rounded-lg border border-slate-200 bg-slate-50/70 p-4">
                  {(txAnalysis.branches.length > 1 ||
                    txAnalysis.locations.length > 1) && (
                    <div className="flex flex-wrap items-center gap-4 border-b border-slate-200 pb-3">
                      {txAnalysis.branches.length > 1 && (
                        <label className="flex items-center gap-2 text-xs text-slate-700">
                          <span className="font-semibold">Filter Branch:</span>
                          <select
                            value={branchFilter}
                            onChange={(e) => setBranchFilter(e.target.value)}
                            className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs"
                          >
                            <option value="ALL">
                              Semua Branch ({txAnalysis.branches.length})
                            </option>
                            {txAnalysis.branches.map((b) => (
                              <option key={b} value={b}>
                                {b}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      {txAnalysis.locations.length > 1 && (
                        <label className="flex items-center gap-2 text-xs text-slate-700">
                          <span className="font-semibold">Filter Location:</span>
                          <select
                            value={locationFilter}
                            onChange={(e) => setLocationFilter(e.target.value)}
                            className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs"
                          >
                            <option value="ALL">
                              Semua Location ({txAnalysis.locations.length})
                            </option>
                            {txAnalysis.locations.map((loc) => (
                              <option key={loc} value={loc}>
                                {loc}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                    </div>
                  )}

                  <div>
                    <h3 className="text-xs font-semibold text-slate-900">
                      Pemetaan Transaction Type ke Kolom Laporan PDF
                    </h3>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {importRule === 'excel' && Object.values(mapping).includes('documentCode') ? (
                        <>Rumus Excel aktif: baris dikelompokkan dari awalan <strong>Document Code</strong> (STF / IU), <strong>IU OUT</strong> → {costingLabels[2]}. Baris selain STF/IU diabaikan, dan pilihan di tabel ini tidak berlaku.</>
                      ) : (
                        <>Aturan otomatis: <strong>STF IN</strong> &amp; <strong>IU IN</strong> → Barang Masuk, <strong>STF OUT</strong> → BT Retur, dan <strong>IU OUT</strong> → Notifikasi Costing Report agar Anda bisa memilih kolomnya.</>
                      )}
                    </p>

                    <div className="mt-2.5 overflow-x-auto rounded border border-slate-200 bg-white">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead className="bg-slate-100 text-[11px] text-slate-700">
                          <tr>
                            <th className="border-b border-slate-200 px-3 py-1.5">
                              Transaction Type di File
                            </th>
                            <th className="border-b border-slate-200 px-3 py-1.5 text-right">
                              Jumlah Baris
                            </th>
                            <th className="border-b border-slate-200 px-3 py-1.5 text-right">
                              Total Qty In
                            </th>
                            <th className="border-b border-slate-200 px-3 py-1.5 text-right">
                              Total Qty Out
                            </th>
                            <th className="border-b border-slate-200 px-3 py-1.5">
                              Masukkan ke Kolom Laporan
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {txAnalysis.transactionTypes.map((tx) => (
                            <tr key={tx.type}>
                              <td className="px-3 py-2 font-medium text-slate-900">
                                {tx.type}
                              </td>
                              <td className="px-3 py-2 text-right font-mono-tabular text-slate-600">
                                {tx.count}
                              </td>
                              <td className="px-3 py-2 text-right font-mono-tabular text-slate-700">
                                {formatIdNumber(tx.totalQtyIn, false)}
                              </td>
                              <td className="px-3 py-2 text-right font-mono-tabular text-slate-700">
                                {formatIdNumber(tx.totalQtyOut, false)}
                              </td>
                              <td className="px-3 py-1.5">
                                <select
                                  value={txBucketMap[tx.type] || 'ignore'}
                                  onChange={(e) =>
                                    setTxBucketMap((prev) => ({
                                      ...prev,
                                      [tx.type]: e.target
                                        .value as TransactionBucket,
                                    }))
                                  }
                                  className="w-full rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-900"
                                >
                                  {txBucketOptions.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* Column Mapping Grid */}
              <div className="rounded-md border border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowColumnMapping((v) => !v)}
                  className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <span>Pemetaan Kolom File ({parsed.headers.length} kolom terdeteksi)</span>
                  {showColumnMapping ? (
                    <ChevronUp className="h-4 w-4 text-slate-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-slate-400" />
                  )}
                </button>

                {showColumnMapping && (
                  <div className="grid grid-cols-1 gap-2 border-t border-slate-200 p-3 sm:grid-cols-2 lg:grid-cols-4">
                    {parsed.headers.map((header) => {
                      const sampleVal = parsed.rows[0]?.[header];
                      return (
                        <div
                          key={header}
                          className="flex flex-col justify-between rounded-md border border-slate-200 bg-slate-50/50 p-2"
                        >
                          <div className="mb-1.5">
                            <div
                              className="truncate text-xs font-medium text-slate-900"
                              title={header}
                            >
                              {header}
                            </div>
                            <div className="truncate text-[11px] text-slate-500">
                              Contoh:{' '}
                              {sampleVal !== undefined && sampleVal !== ''
                                ? String(sampleVal)
                                : '(kosong)'}
                            </div>
                          </div>
                          <select
                            value={mapping[header] || 'ignore'}
                            onChange={(e) =>
                              handleMappingChange(
                                header,
                                e.target.value as ImportTargetField
                              )
                            }
                            className={`rounded border px-2 py-1 text-xs ${
                              mapping[header] && mapping[header] !== 'ignore'
                                ? 'border-slate-900 bg-white font-medium text-slate-900'
                                : 'border-slate-300 bg-white text-slate-500'
                            }`}
                          >
                            {targetFieldOptions.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Merge Strategy Options */}
              <div className="space-y-2.5 rounded-md border border-slate-200 bg-slate-50 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-800">
                    Cara Penggabungan Data
                  </div>
                  {mode !== 'master' && existingItems.length > 0 && (
                    <div className="text-xs text-slate-600">
                      <span className="font-semibold text-emerald-700">
                        {matchStats.matched} cocok dengan daftar
                      </span>
                      <span className="mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      <span>
                        {matchStats.unmatched} tidak ada di daftar
                      </span>
                    </div>
                  )}
                </div>

                {mode === 'master' && (
                  <div className="flex flex-col gap-2 sm:flex-row sm:gap-6">
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                      <input
                        type="radio"
                        name="masterStrategy"
                        checked={masterStrategy === 'replace'}
                        onChange={() => setMasterStrategy('replace')}
                      />
                      <span>Ganti seluruh daftar barang dengan file Master ini</span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                      <input
                        type="radio"
                        name="masterStrategy"
                        checked={masterStrategy === 'merge'}
                        onChange={() => setMasterStrategy('merge')}
                      />
                      <span>Tambahkan / perbarui ke daftar barang saat ini</span>
                    </label>
                  </div>
                )}

                {mode === 'fisik' && (
                  <div className="space-y-2">
                    <p className="text-xs text-slate-600">
                      Mencocokkan berdasarkan <strong>Kode Stok</strong> atau <strong>Nama Item</strong>, lalu mengisi kolom <strong>Fisik</strong> (opname akhir) tanpa mengubah Awal (Fisik) maupun mutasi.
                    </p>
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={zeroUnmatchedMaster}
                        onChange={(e) => setZeroUnmatchedMaster(e.target.checked)}
                      />
                      <span>
                        Setel kolom <strong>Fisik = 0</strong> untuk barang di daftar yang tidak tercantum di file ini
                      </span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
                      <input
                        type="checkbox"
                        checked={addUnmatched}
                        onChange={(e) => setAddUnmatched(e.target.checked)}
                      />
                      <span>
                        Tambahkan {matchStats.unmatched} barang baru dari file Fisik jika belum ada di daftar
                      </span>
                    </label>
                  </div>
                )}

                {mode === 'harga' && (
                  <p className="text-xs text-slate-600">
                    Memperbarui kolom <strong>@Harga</strong> untuk setiap barang yang cocok berdasarkan <strong>Kode Stok</strong> atau <strong>Nama Item</strong>, dan otomatis menghitung ulang <strong>Selisih (Rp)</strong>.
                  </p>
                )}

                {mode === 'movement' && (
                  <div className="space-y-2">
                    <div className="flex flex-col gap-2 sm:flex-row sm:gap-6">
                      <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                        <input
                          type="radio"
                          name="movementStrategy"
                          checked={movementStrategy === 'merge_keep_master'}
                          onChange={() => setMovementStrategy('merge_keep_master')}
                        />
                        <span>
                          Cocokkan &amp; perbarui ke Master Barang Awal (hanya barang Master yang tampil di PDF)
                        </span>
                      </label>
                      <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                        <input
                          type="radio"
                          name="movementStrategy"
                          checked={movementStrategy === 'replace_all'}
                          onChange={() => setMovementStrategy('replace_all')}
                        />
                        <span>Ganti semua isi tabel dengan seluruh produk dari file ini</span>
                      </label>
                    </div>

                    {movementStrategy === 'merge_keep_master' && (
                      <div className="space-y-1.5 pl-5 pt-1">
                        <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                          <input
                            type="checkbox"
                            checked={accumulateMutations}
                            onChange={(e) =>
                              setAccumulateMutations(e.target.checked)
                            }
                          />
                          <span>
                            Tambahkan (akumulasi) nilai <strong>STF &amp; IU</strong> ke angka mutasi yang sudah ada di laporan (jangan hapus mutasi lama)
                          </span>
                        </label>
                        <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                          <input
                            type="checkbox"
                            checked={keepMasterAwalFisik}
                            onChange={(e) =>
                              setKeepMasterAwalFisik(e.target.checked)
                            }
                          />
                          <span>
                            Pertahankan angka <strong>Awal (Fisik)</strong> dari Master Barang Awal (Opname Qty)
                          </span>
                        </label>
                        <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
                          <input
                            type="checkbox"
                            checked={addUnmatched}
                            onChange={(e) => setAddUnmatched(e.target.checked)}
                          />
                          <span>
                            Ikut sertakan {matchStats.unmatched} produk lain dari Stock Movement yang tidak ada di Master
                          </span>
                        </label>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Preview Table */}
              {mappedItems.length > 0 && (
                <div>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-semibold text-slate-800">
                        Pratinjau Hasil Pengolahan
                        {mode === 'movement' &&
                        existingItems.length > 0 &&
                        previewFilter === 'matched' &&
                        matchStats.matched > 0
                          ? ` — Barang Cocok di Laporan (${matchStats.matched} item, ${matchStats.matchedWithStfIu} ada mutasi STF/IU)`
                          : ` (${previewRows.length} dari ${mappedItems.length} produk)`}
                      </h3>
                      {mode === 'movement' &&
                        existingItems.length > 0 &&
                        isTransactional && (
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-600 font-mono-tabular">
                            <span>
                              Total cocok: <strong>STF IN</strong>{' '}
                              {formatIdNumber(matchStats.totalStfIn, false)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              <strong>IU IN</strong>{' '}
                              {formatIdNumber(matchStats.totalIuIn, false)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              <strong>STF OUT</strong>{' '}
                              {formatIdNumber(matchStats.totalStfOut, false)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              <strong>IU OUT</strong>{' '}
                              {formatIdNumber(matchStats.totalIuOut, false)}
                            </span>
                          </div>
                        )}
                    </div>

                    {mode !== 'master' &&
                      existingItems.length > 0 &&
                      matchStats.matched > 0 && (
                        <div className="flex items-center gap-1 rounded-md bg-slate-100 p-0.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() => setPreviewFilter('matched')}
                            className={`rounded px-2 py-1 font-medium transition-colors ${
                              previewFilter === 'matched'
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            Cocok di Laporan ({matchStats.matched})
                          </button>
                          <button
                            type="button"
                            onClick={() => setPreviewFilter('all')}
                            className={`rounded px-2 py-1 font-medium transition-colors ${
                              previewFilter === 'all'
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            Semua ({mappedItems.length})
                          </button>
                        </div>
                      )}
                  </div>

                  <div className="overflow-x-auto rounded border border-slate-200">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="bg-slate-100 text-[11px] text-slate-700">
                        <tr>
                          <th className="border-b border-slate-200 px-2.5 py-1.5">
                            Kode Stok
                          </th>
                          <th className="border-b border-slate-200 px-2.5 py-1.5">
                            Nama Item
                          </th>
                          {(mode === 'master' || mode === 'harga' || mode === 'movement') && (
                            <th className="border-b border-slate-200 px-2.5 py-1.5 text-right">
                              @Harga
                            </th>
                          )}
                          {(mode === 'master' || (mode === 'movement' && !isTransactional)) && (
                            <th className="border-b border-slate-200 px-2.5 py-1.5 text-right">
                              Awal (Fisik)
                            </th>
                          )}
                          {mode === 'fisik' && (
                            <th className="border-b border-slate-200 px-2.5 py-1.5 text-right">
                              Fisik (Akhir)
                            </th>
                          )}
                          {mode === 'movement' && isTransactional && (
                            <>
                              <th className="border-b border-slate-200 px-2.5 py-1.5 text-right">
                                STF IN
                              </th>
                              <th className="border-b border-slate-200 px-2.5 py-1.5 text-right">
                                IU IN
                              </th>
                              <th className="border-b border-slate-200 px-2.5 py-1.5 text-right">
                                Barang Masuk
                              </th>
                              <th className="border-b border-slate-200 px-2.5 py-1.5 text-right">
                                STF OUT (BT Retur)
                              </th>
                              <th className="border-b border-slate-200 px-2.5 py-1.5 text-right">
                                IU OUT (Costing)
                              </th>
                            </>
                          )}
                          {mode === 'movement' && !isTransactional && (
                            <>
                              <th className="border-b border-slate-200 px-2.5 py-1.5 text-right">
                                Barang Masuk
                              </th>
                              <th className="border-b border-slate-200 px-2.5 py-1.5 text-right">
                                BT Retur
                              </th>
                              <th className="border-b border-slate-200 px-2.5 py-1.5 text-right">
                                Costing / IU OUT
                              </th>
                            </>
                          )}
                          {mode !== 'harga' && mode !== 'movement' && (
                            <th className="border-b border-slate-200 px-2.5 py-1.5">
                              Kategori
                            </th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono-tabular">
                        {previewRows.map((item, idx) => {
                          const totalCosting =
                            (item.costing1 || 0) +
                            (item.costing2 || 0) +
                            (item.costing3 || 0) +
                            (item.costing4 || 0) +
                            (item.costing5 || 0);
                          const pendingQty = (item.pendingCostings || []).reduce(
                            (sum, e) => sum + e.qty,
                            0
                          );
                          const matched = isRowMatched(item);
                          return (
                            <tr
                              key={idx}
                              className={
                                mode !== 'master' && matched
                                  ? 'bg-emerald-50/40'
                                  : undefined
                              }
                            >
                              <td className="px-2.5 py-1.5">
                                {item.kodeStok || '-'}
                              </td>
                              <td className="px-2.5 py-1.5 font-sans">
                                {item.namaItem || '-'}
                              </td>
                              {(mode === 'master' ||
                                mode === 'harga' ||
                                mode === 'movement') && (
                                <td className="px-2.5 py-1.5 text-right">
                                  {item.harga !== undefined
                                    ? formatIdNumber(item.harga, false)
                                    : '-'}
                                </td>
                              )}
                              {(mode === 'master' ||
                                (mode === 'movement' && !isTransactional)) && (
                                <td className="px-2.5 py-1.5 text-right">
                                  {item.awalFisik !== undefined
                                    ? formatIdNumber(item.awalFisik, false)
                                    : '-'}
                                </td>
                              )}
                              {mode === 'fisik' && (
                                <td className="px-2.5 py-1.5 text-right font-semibold text-slate-900">
                                  {item.fisik !== undefined
                                    ? formatIdNumber(item.fisik, false)
                                    : '-'}
                                </td>
                              )}
                              {mode === 'movement' && isTransactional && (
                                <>
                                  <td className="px-2.5 py-1.5 text-right text-slate-700">
                                    {formatIdNumber(item.stfIn ?? 0, false)}
                                  </td>
                                  <td className="px-2.5 py-1.5 text-right text-slate-700">
                                    {formatIdNumber(item.iuIn ?? 0, false)}
                                  </td>
                                  <td className="px-2.5 py-1.5 text-right font-semibold text-emerald-700">
                                    {formatIdNumber(item.barangMasuk ?? 0, false)}
                                  </td>
                                  <td className="px-2.5 py-1.5 text-right font-semibold text-slate-900">
                                    {formatIdNumber(item.btRetur ?? 0, false)}
                                  </td>
                                  <td className="px-2.5 py-1.5 text-right font-semibold text-amber-800">
                                    {pendingQty > 0
                                      ? `${formatIdNumber(pendingQty, false)} (Notif)`
                                      : formatIdNumber(totalCosting, false)}
                                  </td>
                                </>
                              )}
                              {mode === 'movement' && !isTransactional && (
                                <>
                                  <td className="px-2.5 py-1.5 text-right">
                                    {formatIdNumber(item.barangMasuk ?? 0, false)}
                                  </td>
                                  <td className="px-2.5 py-1.5 text-right">
                                    {formatIdNumber(item.btRetur ?? 0, false)}
                                  </td>
                                  <td className="px-2.5 py-1.5 text-right">
                                    {pendingQty > 0
                                      ? `${formatIdNumber(pendingQty, false)} (Notif)`
                                      : formatIdNumber(totalCosting, false)}
                                  </td>
                                </>
                              )}
                              {mode !== 'harga' && mode !== 'movement' && (
                                <td className="px-2.5 py-1.5 font-sans">
                                  {item.kategori || '-'}
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={!parsed || mappedItems.length === 0}
            onClick={handleConfirm}
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Check className="h-3.5 w-3.5" />
            {mode === 'fisik'
              ? `Update Kolom Fisik (${matchStats.matched} Cocok${
                  addUnmatched && matchStats.unmatched > 0
                    ? ` + ${matchStats.unmatched} Baru`
                    : ''
                })`
              : mode === 'harga'
              ? `Update @Harga (${matchStats.matched} Cocok)`
              : mode === 'movement' && movementStrategy === 'merge_keep_master'
              ? `Terapkan (${matchStats.matched} Cocok${
                  addUnmatched && matchStats.unmatched > 0
                    ? ` + ${matchStats.unmatched} Baru`
                    : ''
                })`
              : `Terapkan (${mappedItems.length} Produk)`}
          </button>
        </div>
      </div>
    </div>
  );
};
