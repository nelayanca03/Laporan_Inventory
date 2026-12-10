import { useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  FileDown,
  FileSpreadsheet,
  FolderInput,
  Plus,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { AddSingleItemModal } from './components/AddSingleItemModal';
import {
  CostingAllocationModal,
  CostingColumnKey,
} from './components/CostingAllocationModal';
import {
  FisikImportOptions,
  ImportModal,
  ImportModeType,
} from './components/ImportModal';
import { InventoryTable } from './components/InventoryTable';
import { PdfPreviewPanel } from './components/PdfPreviewPanel';
import { ReportSettings } from './components/ReportSettings';
import {
  DEFAULT_REPORT_CONFIG,
  INITIAL_SAMPLE_ITEMS,
} from './data/sampleData';
import {
  ImportedInventoryRow,
  InventoryItem,
  MovementImportOptions,
  PendingCostingEntry,
  ReportConfig,
} from './types/inventory';
import {
  calculateItemMetrics,
  calculateReportSummary,
  formatAccounting,
  formatIdNumber,
  normalizeCodeExact,
  normalizeCodeLoose,
  normalizeItemName,
} from './utils/calculations';
import { downloadInventoryPdf } from './utils/pdfGenerator';

const STORAGE_ITEMS_KEY = 'inventory_pdf_builder_items_v1';
const STORAGE_CONFIG_KEY = 'inventory_pdf_builder_config_v1';
const STORAGE_PENDING_KEY = 'inventory_pdf_builder_pending_costing_v1';

type ActiveSection = 'workspace' | 'preview' | 'settings';

function createEmptyItem(partial?: Partial<InventoryItem>): InventoryItem {
  const randomId = `item-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const awal = partial?.awalFisik ?? 0;
  const masuk = partial?.barangMasuk ?? 0;
  const retur = partial?.btRetur ?? 0;
  const c1 = partial?.costing1 ?? 0;
  const c2 = partial?.costing2 ?? 0;
  const c3 = partial?.costing3 ?? 0;
  const c4 = partial?.costing4 ?? 0;
  const c5 = partial?.costing5 ?? 0;
  const fallbackFisik =
    partial?.fisik !== undefined
      ? partial.fisik
      : partial?.saldoAkhirOverride !== undefined &&
        partial.saldoAkhirOverride !== null
      ? partial.saldoAkhirOverride
      : awal + masuk - retur - (c1 + c2 + c3 + c4 + c5);

  return {
    id: partial?.id || randomId,
    kodeStok: partial?.kodeStok ?? '',
    namaItem: partial?.namaItem ?? '',
    harga: partial?.harga ?? 0,
    awalFisik: awal,
    barangMasuk: masuk,
    btRetur: retur,
    costing1: c1,
    costing2: c2,
    costing3: c3,
    costing4: c4,
    costing5: c5,
    fisik: fallbackFisik,
    kategori: partial?.kategori ?? '',
    saldoAkhirOverride: partial?.saldoAkhirOverride ?? null,
  };
}

export default function App() {
  const [items, setItems] = useState<InventoryItem[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_ITEMS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage read error
    }
    return INITIAL_SAMPLE_ITEMS;
  });

  const [config, setConfig] = useState<ReportConfig>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_CONFIG_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          return {
            ...DEFAULT_REPORT_CONFIG,
            ...parsed,
            costingPeriod:
              parsed.costingPeriod ||
              parsed.period ||
              DEFAULT_REPORT_CONFIG.costingPeriod,
          };
        }
      }
    } catch {
      // ignore storage read error
    }
    return DEFAULT_REPORT_CONFIG;
  });

  const [pendingCostings, setPendingCostings] = useState<PendingCostingEntry[]>(
    () => {
      try {
        const saved = localStorage.getItem(STORAGE_PENDING_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch {
        // ignore storage read error
      }
      return [];
    }
  );

  const [activeSection, setActiveSection] = useState<ActiveSection>('workspace');
  const [importModalMode, setImportModalMode] = useState<ImportModeType | null>(
    null
  );
  const [showAddSingleModal, setShowAddSingleModal] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [showCostingModal, setShowCostingModal] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ITEMS_KEY, JSON.stringify(items));
    } catch {
      // ignore storage write error
    }
  }, [items]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CONFIG_KEY, JSON.stringify(config));
    } catch {
      // ignore storage write error
    }
  }, [config]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PENDING_KEY, JSON.stringify(pendingCostings));
    } catch {
      // ignore storage write error
    }
  }, [pendingCostings]);

  const summary = useMemo(
    () => calculateReportSummary(items, config),
    [items, config]
  );

  const pendingCostingTotalQty = useMemo(
    () => pendingCostings.reduce((acc, e) => acc + e.qty, 0),
    [pendingCostings]
  );

  const handleUpdateItem = (id: string, patch: Partial<InventoryItem>) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  };

  const handleSaveNewSingleItem = (
    data: {
      kodeStok: string;
      namaItem: string;
      harga: number;
      awalFisik: number;
      fisik: number;
      kategori: string;
    },
    keepOpen: boolean
  ) => {
    const newItem = createEmptyItem({
      kodeStok: data.kodeStok,
      namaItem: data.namaItem,
      harga: data.harga,
      awalFisik: data.awalFisik,
      fisik: data.fisik,
      kategori: data.kategori,
    });
    setItems((prev) => [...prev, newItem]);
    if (!keepOpen) {
      setNotice(
        `Barang baru "${data.namaItem}" ditambahkan (Harga: Rp ${formatIdNumber(
          data.harga,
          false
        )}, Fisik Awal: ${formatIdNumber(data.awalFisik, false)}).`
      );
    }
  };

  const handleDeleteItem = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
    setPendingCostings((prev) => prev.filter((p) => p.itemId !== id));
  };

  const handleSyncFisikToSaldo = () => {
    setItems((prev) =>
      prev.map((item) => {
        const { saldoAkhir } = calculateItemMetrics(item, config);
        return { ...item, fisik: saldoAkhir };
      })
    );
    setNotice('Kolom Fisik disamakan dengan Saldo Akhir untuk semua barang.');
  };

  const handleImportMaster = (
    imported: ImportedInventoryRow[],
    strategy: 'replace' | 'merge'
  ) => {
    if (strategy === 'replace') {
      const nextItems = imported.map((row) => createEmptyItem(row));
      setItems(nextItems);
      setPendingCostings([]);
      setNotice(`Berhasil mengimport ${nextItems.length} nama barang awal.`);
      return;
    }

    setItems((prev) => {
      const updated = [...prev];
      const byCodeExact = new Map<string, number>();
      const byCodeLoose = new Map<string, number>();
      const byName = new Map<string, number>();
      updated.forEach((it, idx) => {
        const ce = normalizeCodeExact(it.kodeStok);
        const cl = normalizeCodeLoose(it.kodeStok);
        const nm = normalizeItemName(it.namaItem);
        if (ce) byCodeExact.set(ce, idx);
        if (cl) byCodeLoose.set(cl, idx);
        if (nm) byName.set(nm, idx);
      });

      let addedCount = 0;
      let updatedCount = 0;

      for (const row of imported) {
        const ce = normalizeCodeExact(row.kodeStok);
        const cl = normalizeCodeLoose(row.kodeStok);
        const nm = normalizeItemName(row.namaItem);
        const codeExactIdx = ce ? byCodeExact.get(ce) : undefined;
        const nameIdx = nm ? byName.get(nm) : undefined;
        const codeLooseIdx = cl ? byCodeLoose.get(cl) : undefined;
        const matchIdx =
          codeExactIdx !== undefined
            ? codeExactIdx
            : nameIdx !== undefined
            ? nameIdx
            : codeLooseIdx;

        if (matchIdx !== undefined) {
          const existing = updated[matchIdx];
          updated[matchIdx] = {
            ...existing,
            kodeStok: row.kodeStok || existing.kodeStok,
            namaItem: row.namaItem || existing.namaItem,
            harga: row.harga !== undefined ? row.harga : existing.harga,
            awalFisik:
              row.awalFisik !== undefined ? row.awalFisik : existing.awalFisik,
            kategori: row.kategori || existing.kategori,
          };
          updatedCount++;
        } else {
          const created = createEmptyItem(row);
          updated.push(created);
          const newIdx = updated.length - 1;
          if (ce) byCodeExact.set(ce, newIdx);
          if (cl) byCodeLoose.set(cl, newIdx);
          if (nm) byName.set(nm, newIdx);
          addedCount++;
        }
      }

      setNotice(
        `Master barang diperbarui: ${updatedCount} barang diperbarui, ${addedCount} barang ditambahkan.`
      );
      return updated;
    });
  };

  const handleImportMovement = (
    imported: ImportedInventoryRow[],
    options: MovementImportOptions
  ) => {
    const {
      strategy,
      addUnmatched,
      keepMasterAwalFisik,
      accumulateMutations,
    } = options;
    const round2 = (n: number) => Math.round(n * 100) / 100;
    const collectedPending: PendingCostingEntry[] = [];

    if (strategy === 'replace_all') {
      const nextItems = imported.map((row) => {
        const created = createEmptyItem(row);
        if (row.pendingCostings && row.pendingCostings.length > 0) {
          row.pendingCostings.forEach((pc, idx) => {
            collectedPending.push({
              id: `pc-${Date.now()}-${created.id}-${idx}`,
              itemId: created.id,
              kodeStok: created.kodeStok,
              namaItem: created.namaItem,
              qty: pc.qty,
              transactionType: pc.transactionType,
              documentCode: pc.documentCode,
              documentDate: pc.documentDate,
              referenceNumber: pc.referenceNumber,
            });
          });
        }
        return created;
      });
      setItems(nextItems);
      setPendingCostings(collectedPending);
      setNotice(
        `Berhasil memuat ${nextItems.length} barang dari Stock Movement Report.${
          collectedPending.length > 0
            ? ` Ditemukan ${collectedPending.length} transaksi IU OUT yang menunggu dipilih kolom Costing Report-nya.`
            : ''
        }`
      );
      return;
    }

    setItems((prev) => {
      const updated: InventoryItem[] = prev.map((it) =>
        accumulateMutations
          ? { ...it }
          : {
              ...it,
              barangMasuk: 0,
              btRetur: 0,
              costing1: 0,
              costing2: 0,
              costing3: 0,
              costing4: 0,
              costing5: 0,
              saldoAkhirOverride: null,
            }
      );

      const byCodeExact = new Map<string, number>();
      const byCodeLoose = new Map<string, number>();
      const byName = new Map<string, number>();

      updated.forEach((it, idx) => {
        const ce = normalizeCodeExact(it.kodeStok);
        const cl = normalizeCodeLoose(it.kodeStok);
        const nm = normalizeItemName(it.namaItem);
        if (ce) byCodeExact.set(ce, idx);
        if (cl) byCodeLoose.set(cl, idx);
        if (nm) byName.set(nm, idx);
      });

      const matchedItemIds = new Set<string>();
      const updatedWithStfIuIds = new Set<string>();
      let addedCount = 0;

      for (const row of imported) {
        const ce = normalizeCodeExact(row.kodeStok);
        const cl = normalizeCodeLoose(row.kodeStok);
        const nm = normalizeItemName(row.namaItem);
        const codeExactIdx = ce ? byCodeExact.get(ce) : undefined;
        const nameIdx = nm ? byName.get(nm) : undefined;
        const codeLooseIdx = cl ? byCodeLoose.get(cl) : undefined;
        const matchIdx =
          codeExactIdx !== undefined
            ? codeExactIdx
            : nameIdx !== undefined
            ? nameIdx
            : codeLooseIdx;

        if (matchIdx !== undefined) {
          const cur = updated[matchIdx];
          const prevSaldo = calculateItemMetrics(cur, config).saldoAkhir;
          const wasFisikSynced = Math.abs(cur.fisik - prevSaldo) < 0.001;

          const nextAwal = keepMasterAwalFisik
            ? cur.awalFisik
            : row.awalFisik !== undefined
            ? row.awalFisik
            : cur.awalFisik;

          const addMasuk = row.barangMasuk ?? 0;
          const addRetur = row.btRetur ?? 0;
          const addC1 = row.costing1 ?? 0;
          const addC2 = row.costing2 ?? 0;
          const addC3 = row.costing3 ?? 0;
          const addC4 = row.costing4 ?? 0;
          const addC5 = row.costing5 ?? 0;

          const merged: InventoryItem = {
            ...cur,
            harga:
              cur.harga > 0
                ? cur.harga
                : row.harga !== undefined && row.harga > 0
                ? row.harga
                : cur.harga,
            awalFisik: nextAwal,
            barangMasuk: round2((cur.barangMasuk || 0) + addMasuk),
            btRetur: round2((cur.btRetur || 0) + addRetur),
            costing1: round2((cur.costing1 || 0) + addC1),
            costing2: round2((cur.costing2 || 0) + addC2),
            costing3: round2((cur.costing3 || 0) + addC3),
            costing4: round2((cur.costing4 || 0) + addC4),
            costing5: round2((cur.costing5 || 0) + addC5),
            kategori: cur.kategori || row.kategori || '',
            saldoAkhirOverride:
              row.saldoAkhirOverride !== undefined
                ? row.saldoAkhirOverride
                : null,
          };

          if (row.fisik !== undefined) {
            merged.fisik = row.fisik;
          } else if (wasFisikSynced) {
            merged.fisik = calculateItemMetrics(merged, config).saldoAkhir;
          }

          updated[matchIdx] = merged;
          matchedItemIds.add(merged.id);

          const hasStfIuChange =
            addMasuk > 0 ||
            addRetur > 0 ||
            addC1 > 0 ||
            addC2 > 0 ||
            addC3 > 0 ||
            addC4 > 0 ||
            addC5 > 0 ||
            (row.pendingCostings !== undefined && row.pendingCostings.length > 0);
          if (hasStfIuChange) {
            updatedWithStfIuIds.add(merged.id);
          }

          if (row.pendingCostings && row.pendingCostings.length > 0) {
            row.pendingCostings.forEach((pc, idx) => {
              collectedPending.push({
                id: `pc-${Date.now()}-${merged.id}-${idx}-${Math.random()
                  .toString(36)
                  .slice(2, 6)}`,
                itemId: merged.id,
                kodeStok: merged.kodeStok,
                namaItem: merged.namaItem,
                qty: pc.qty,
                transactionType: pc.transactionType,
                documentCode: pc.documentCode,
                documentDate: pc.documentDate,
                referenceNumber: pc.referenceNumber,
              });
            });
          }
        } else if (addUnmatched) {
          const created = createEmptyItem(row);
          updated.push(created);
          const newIdx = updated.length - 1;
          if (ce) byCodeExact.set(ce, newIdx);
          if (cl) byCodeLoose.set(cl, newIdx);
          if (nm) byName.set(nm, newIdx);
          addedCount++;

          if (row.pendingCostings && row.pendingCostings.length > 0) {
            row.pendingCostings.forEach((pc, idx) => {
              collectedPending.push({
                id: `pc-${Date.now()}-${created.id}-${idx}-${Math.random()
                  .toString(36)
                  .slice(2, 6)}`,
                itemId: created.id,
                kodeStok: created.kodeStok,
                namaItem: created.namaItem,
                qty: pc.qty,
                transactionType: pc.transactionType,
                documentCode: pc.documentCode,
                documentDate: pc.documentDate,
                referenceNumber: pc.referenceNumber,
              });
            });
          }
        }
      }

      if (accumulateMutations) {
        setPendingCostings((prevPending) => [
          ...prevPending,
          ...collectedPending,
        ]);
      } else {
        setPendingCostings(collectedPending);
      }

      setNotice(
        `Stock Movement Report diterapkan: ${matchedItemIds.size} barang cocok di laporan (${updatedWithStfIuIds.size} barang mendapat penambahan STF/IU)${
          addedCount > 0 ? `, ${addedCount} barang baru ditambahkan` : ''
        }.${
          collectedPending.length > 0
            ? ` Ada ${collectedPending.length} transaksi IU OUT menunggu pemilihan kolom Costing Report.`
            : ''
        }`
      );
      return updated;
    });
  };

  const handleImportFisik = (
    imported: ImportedInventoryRow[],
    options: FisikImportOptions
  ) => {
    const { zeroUnmatchedMaster, addUnmatched } = options;

    setItems((prev) => {
      const updated: InventoryItem[] = prev.map((it) => ({ ...it }));
      const byCodeExact = new Map<string, number>();
      const byCodeLoose = new Map<string, number>();
      const byName = new Map<string, number>();

      updated.forEach((it, idx) => {
        const ce = normalizeCodeExact(it.kodeStok);
        const cl = normalizeCodeLoose(it.kodeStok);
        const nm = normalizeItemName(it.namaItem);
        if (ce) byCodeExact.set(ce, idx);
        if (cl) byCodeLoose.set(cl, idx);
        if (nm) byName.set(nm, idx);
      });

      const matchedIndices = new Set<number>();
      let addedCount = 0;

      for (const row of imported) {
        const ce = normalizeCodeExact(row.kodeStok);
        const cl = normalizeCodeLoose(row.kodeStok);
        const nm = normalizeItemName(row.namaItem);
        const codeExactIdx = ce ? byCodeExact.get(ce) : undefined;
        const nameIdx = nm ? byName.get(nm) : undefined;
        const codeLooseIdx = cl ? byCodeLoose.get(cl) : undefined;
        const matchIdx =
          codeExactIdx !== undefined
            ? codeExactIdx
            : nameIdx !== undefined
            ? nameIdx
            : codeLooseIdx;

        if (matchIdx !== undefined) {
          const cur = updated[matchIdx];
          updated[matchIdx] = {
            ...cur,
            fisik: row.fisik !== undefined ? row.fisik : cur.fisik,
            harga: row.harga !== undefined && row.harga > 0 ? row.harga : cur.harga,
          };
          matchedIndices.add(matchIdx);
        } else if (addUnmatched) {
          const created = createEmptyItem({
            kodeStok: row.kodeStok,
            namaItem: row.namaItem,
            harga: row.harga ?? 0,
            awalFisik: 0,
            fisik: row.fisik ?? 0,
            kategori: row.kategori ?? '',
          });
          updated.push(created);
          const newIdx = updated.length - 1;
          if (ce) byCodeExact.set(ce, newIdx);
          if (cl) byCodeLoose.set(cl, newIdx);
          if (nm) byName.set(nm, newIdx);
          matchedIndices.add(newIdx);
          addedCount++;
        }
      }

      if (zeroUnmatchedMaster) {
        for (let i = 0; i < updated.length; i++) {
          if (!matchedIndices.has(i)) {
            updated[i] = { ...updated[i], fisik: 0 };
          }
        }
      }

      setNotice(
        `Import Barang Fisik selesai: ${matchedIndices.size - addedCount} barang diperbarui kolom Fisik-nya${
          addedCount > 0 ? `, ${addedCount} barang baru ditambahkan` : ''
        }.`
      );
      return updated;
    });
  };

  const handleImportHarga = (imported: ImportedInventoryRow[]) => {
    setItems((prev) => {
      const updated: InventoryItem[] = prev.map((it) => ({ ...it }));
      const byCodeExact = new Map<string, number>();
      const byCodeLoose = new Map<string, number>();
      const byName = new Map<string, number>();

      updated.forEach((it, idx) => {
        const ce = normalizeCodeExact(it.kodeStok);
        const cl = normalizeCodeLoose(it.kodeStok);
        const nm = normalizeItemName(it.namaItem);
        if (ce) byCodeExact.set(ce, idx);
        if (cl) byCodeLoose.set(cl, idx);
        if (nm) byName.set(nm, idx);
      });

      let matchedCount = 0;
      for (const row of imported) {
        const ce = normalizeCodeExact(row.kodeStok);
        const cl = normalizeCodeLoose(row.kodeStok);
        const nm = normalizeItemName(row.namaItem);
        const codeExactIdx = ce ? byCodeExact.get(ce) : undefined;
        const nameIdx = nm ? byName.get(nm) : undefined;
        const codeLooseIdx = cl ? byCodeLoose.get(cl) : undefined;
        const matchIdx =
          codeExactIdx !== undefined
            ? codeExactIdx
            : nameIdx !== undefined
            ? nameIdx
            : codeLooseIdx;

        if (matchIdx !== undefined && row.harga !== undefined) {
          updated[matchIdx] = {
            ...updated[matchIdx],
            harga: row.harga,
          };
          matchedCount++;
        }
      }

      setNotice(
        `Import Daftar Harga selesai: @Harga diperbarui pada ${matchedCount} barang yang cocok.`
      );
      return updated;
    });
  };

  const handleApplyCostingAllocations = (
    allocations: { entry: PendingCostingEntry; target: CostingColumnKey }[]
  ) => {
    let appliedCount = 0;
    setItems((prev) => {
      const map = new Map<string, InventoryItem>(
        prev.map((it) => [it.id, { ...it }])
      );

      for (const { entry, target } of allocations) {
        if (target === 'skip') continue;
        const item = map.get(entry.itemId);
        if (!item) continue;
        const prevSaldo = calculateItemMetrics(item, config).saldoAkhir;
        const wasFisikSynced = Math.abs(item.fisik - prevSaldo) < 0.001;
        item[target] = Math.round(((item[target] || 0) + entry.qty) * 100) / 100;
        item.saldoAkhirOverride = null;
        if (wasFisikSynced) {
          item.fisik = calculateItemMetrics(item, config).saldoAkhir;
        }
        appliedCount++;
      }

      return prev.map((it) => map.get(it.id) || it);
    });

    setPendingCostings([]);
    setNotice(
      `Berhasil memasukkan ${appliedCount} transaksi IU OUT ke kolom Costing Report yang Anda pilih.`
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 px-6 py-3.5">
          {/* Zone 1: Single text element wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveSection('workspace');
            }}
            className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Inventory Studio
          </a>

          {/* Zone 2: Clean single-line text nav links */}
          <nav className="flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => setActiveSection('workspace')}
              className={`border-b-2 py-1 transition-colors whitespace-nowrap shrink-0 ${
                activeSection === 'workspace'
                  ? 'border-slate-900 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Data &amp; Input
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('preview')}
              className={`border-b-2 py-1 transition-colors whitespace-nowrap shrink-0 ${
                activeSection === 'preview'
                  ? 'border-slate-900 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Preview PDF
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('settings')}
              className={`border-b-2 py-1 transition-colors whitespace-nowrap shrink-0 ${
                activeSection === 'settings'
                  ? 'border-slate-900 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Pengaturan Format
            </button>
          </nav>

          {/* Zone 3: 1 primary CTA */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => downloadInventoryPdf(items, config)}
              className="inline-flex items-center gap-2 rounded-md bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <FileDown className="h-4 w-4" />
              Ekspor PDF
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-[1440px] space-y-5 px-6 py-6">
        {/* Workspace Action Header, Inline Dates & Import/Single Actions */}
        <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h1 className="text-lg font-semibold text-slate-900">
                {config.title}
              </h1>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span>{summary.totalItems} item terdaftar</span>
                <span aria-hidden="true">·</span>
                <span>{summary.itemsWithVariance} item berselisih</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setImportModalMode('master')}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <FolderInput className="h-3.5 w-3.5 text-slate-600" />
                1. Import Barang Awal
              </button>
              <button
                type="button"
                onClick={() => setImportModalMode('movement')}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-slate-600" />
                2. Import Stock Movement
              </button>
              <button
                type="button"
                onClick={() => setImportModalMode('fisik')}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <ClipboardCheck className="h-3.5 w-3.5 text-slate-600" />
                3. Import Barang Fisik
              </button>
              <button
                type="button"
                onClick={() => setImportModalMode('harga')}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Tag className="h-3.5 w-3.5 text-slate-600" />
                4. Import Harga
              </button>
              <span
                className="hidden h-6 w-px bg-slate-200 sm:inline-block"
                aria-hidden="true"
              />
              <button
                type="button"
                onClick={() => setShowAddSingleModal(true)}
                className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah Barang Baru
              </button>
            </div>
          </div>

          {/* Directly Editable Dates for Daftar Inventory & Costing Report */}
          <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block">
              <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
                <Calendar className="h-3.5 w-3.5 text-slate-400" />
                Tanggal / Periode Daftar Inventory
              </span>
              <input
                type="text"
                value={config.period}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, period: e.target.value }))
                }
                placeholder="cth. 22 OKT - 18 NOV '26"
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
                <Calendar className="h-3.5 w-3.5 text-slate-400" />
                Tanggal / Periode Costing Report
              </span>
              <input
                type="text"
                value={config.costingPeriod}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    costingPeriod: e.target.value,
                  }))
                }
                placeholder="cth. 22 OKT - 18 NOV '26"
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </label>

            <div className="flex items-end text-[11px] text-slate-500">
              <span>
                Aturan Stock Movement: <strong>STF IN &amp; IU IN</strong> → Barang Masuk ·{' '}
                <strong>STF OUT</strong> → BT Retur · <strong>IU OUT</strong> → Notifikasi Costing Report
              </span>
            </div>
          </div>
        </section>

        {/* Pending Costing Report (IU OUT) Notification Banner */}
        {pendingCostings.length > 0 && (
          <section className="flex flex-col gap-3 rounded-lg border border-amber-300 bg-amber-50 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <BellRing className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
              <div>
                <div className="text-xs font-semibold text-amber-950">
                  Notifikasi Costing Report (IU OUT): {pendingCostings.length} transaksi (total{' '}
                  {formatIdNumber(pendingCostingTotalQty, false)} qty) belum dipilih kolomnya
                </div>
                <p className="mt-0.5 text-xs text-amber-800">
                  Pilih kolom Costing Report ({config.costingLabels.join(', ')}) untuk setiap barang yang memiliki transaksi IU OUT.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowCostingModal(true)}
                className="rounded-md bg-amber-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-amber-800 whitespace-nowrap"
              >
                Pilih Kolom Costing ({pendingCostings.length})
              </button>
              <button
                type="button"
                onClick={() => setPendingCostings([])}
                title="Abaikan semua notifikasi IU OUT"
                className="rounded-md border border-amber-300 bg-white px-2.5 py-2 text-xs font-medium text-amber-900 hover:bg-amber-100 whitespace-nowrap"
              >
                Abaikan
              </button>
            </div>
          </section>
        )}

        {/* Inline Notice Banner */}
        {notice && (
          <div className="flex items-center justify-between gap-3 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
              <span>{notice}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="rounded p-1 text-emerald-700 hover:bg-emerald-100"
              aria-label="Tutup notifikasi"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* 4-column Accounting KPI Strip */}
        <section className="grid grid-cols-2 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="px-5 py-3.5">
            <div className="text-xs text-slate-500">Total Item</div>
            <div className="mt-1 font-mono-tabular text-lg font-semibold text-slate-900">
              {summary.totalItems}
            </div>
          </div>
          <div className="px-5 py-3.5">
            <div className="text-xs text-slate-500">Total Plus</div>
            <div className="mt-1 font-mono-tabular text-lg font-semibold text-emerald-700">
              {summary.totalPlus > 0
                ? formatAccounting(summary.totalPlus, true)
                : '-'}
            </div>
          </div>
          <div className="px-5 py-3.5">
            <div className="text-xs text-slate-500">Total Minus</div>
            <div className="mt-1 font-mono-tabular text-lg font-semibold text-red-700">
              {summary.totalMinus > 0
                ? formatAccounting(-summary.totalMinus, true)
                : '-'}
            </div>
          </div>
          <div className="px-5 py-3.5">
            <div className="text-xs text-slate-500">Selisih</div>
            <div
              className={`mt-1 font-mono-tabular text-lg font-semibold ${
                summary.selisih > 0
                  ? 'text-emerald-700'
                  : summary.selisih < 0
                  ? 'text-red-700'
                  : 'text-slate-900'
              }`}
            >
              {formatAccounting(summary.selisih, true)}
            </div>
          </div>
        </section>

        {/* Active View */}
        {activeSection === 'workspace' && (
          <InventoryTable
            items={items}
            config={config}
            pendingCostings={pendingCostings}
            onUpdateItem={handleUpdateItem}
            onOpenAddSingle={() => setShowAddSingleModal(true)}
            onEditItem={(item) => setEditingItem(item)}
            onDeleteItem={handleDeleteItem}
            onSyncFisikToSaldo={handleSyncFisikToSaldo}
            onOpenCostingModal={() => setShowCostingModal(true)}
            onRequestClearAll={() => setShowClearConfirm(true)}
          />
        )}

        {activeSection === 'preview' && (
          <PdfPreviewPanel items={items} config={config} />
        )}

        {activeSection === 'settings' && (
          <ReportSettings
            config={config}
            onChange={setConfig}
            onResetSample={() => {
              setItems(INITIAL_SAMPLE_ITEMS);
              setConfig(DEFAULT_REPORT_CONFIG);
              setPendingCostings([]);
              setNotice('Data dan format laporan dikembalikan ke contoh awal.');
            }}
            onClearAllItems={() => setShowClearConfirm(true)}
          />
        )}
      </main>

      {/* Import Modal */}
      {importModalMode && (
        <ImportModal
          mode={importModalMode}
          costingLabels={config.costingLabels}
          importRule={config.importRule}
          existingItems={items}
          onClose={() => setImportModalMode(null)}
          onImportMaster={handleImportMaster}
          onImportMovement={handleImportMovement}
          onImportFisik={handleImportFisik}
          onImportHarga={handleImportHarga}
        />
      )}

      {/* Add Single New Item or Edit Item Detail/Harga Modal */}
      {(showAddSingleModal || editingItem) && (
        <AddSingleItemModal
          editItem={editingItem}
          onClose={() => {
            setShowAddSingleModal(false);
            setEditingItem(null);
          }}
          onSaveNew={handleSaveNewSingleItem}
          onSaveEdit={(id, patch) => {
            handleUpdateItem(id, patch);
            setNotice('Detail dan harga barang berhasil diperbarui.');
          }}
        />
      )}

      {/* IU OUT Costing Report Allocation Modal */}
      {showCostingModal && (
        <CostingAllocationModal
          entries={pendingCostings}
          costingLabels={config.costingLabels}
          onClose={() => setShowCostingModal(false)}
          onApplyAllocations={handleApplyCostingAllocations}
          onDismissEntry={(entryId) =>
            setPendingCostings((prev) => prev.filter((e) => e.id !== entryId))
          }
        />
      )}

      {/* Confirm Clear All Data Modal */}
      {showClearConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="p-6">
              <div className="flex items-start gap-3">
                <div className="rounded-md bg-red-100 p-2 text-red-700">
                  <Trash2 className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Hapus Semua Data Inventory?
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Tindakan ini akan menghapus seluruh{' '}
                    <strong>{items.length} baris barang</strong> dan notifikasi Costing Report yang tersimpan saat ini. Pengaturan judul, tanggal, dan tanda tangan tetap dipertahankan.
                  </p>
                </div>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-6 py-3.5">
              <button
                type="button"
                onClick={() => setShowClearConfirm(false)}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  setItems([]);
                  setPendingCostings([]);
                  setShowClearConfirm(false);
                  setNotice(
                    'Semua data barang berhasil dihapus. Anda bisa langsung mulai import atau input barang baru.'
                  );
                }}
                className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Ya, Hapus Semua Data
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
