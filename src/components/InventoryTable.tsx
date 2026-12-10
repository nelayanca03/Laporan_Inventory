import React, { useMemo, useState } from 'react';
import {
  BellRing,
  CopyCheck,
  Download,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  InventoryItem,
  PendingCostingEntry,
  ReportConfig,
} from '../types/inventory';
import {
  calculateItemMetrics,
  calculateReportSummary,
  formatAccounting,
  formatIdNumber,
} from '../utils/calculations';
import {
  exportCurrentInventoryExcel,
  exportInventoryWithFormulas,
} from '../utils/excelParser';

interface InventoryTableProps {
  items: InventoryItem[];
  config: ReportConfig;
  pendingCostings: PendingCostingEntry[];
  onUpdateItem: (id: string, patch: Partial<InventoryItem>) => void;
  onOpenAddSingle: () => void;
  onEditItem: (item: InventoryItem) => void;
  onDeleteItem: (id: string) => void;
  onSyncFisikToSaldo: () => void;
  onOpenCostingModal: () => void;
  onRequestClearAll: () => void;
}

export const InventoryTable: React.FC<InventoryTableProps> = ({
  items,
  config,
  pendingCostings,
  onUpdateItem,
  onOpenAddSingle,
  onEditItem,
  onDeleteItem,
  onSyncFisikToSaldo,
  onOpenCostingModal,
  onRequestClearAll,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'variance' | 'costing'>(
    'all'
  );
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');

  const costingPeriodText = config.costingPeriod || config.period;

  const pendingQtyByItemId = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of pendingCostings) {
      map.set(entry.itemId, (map.get(entry.itemId) || 0) + entry.qty);
    }
    return map;
  }, [pendingCostings]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    items.forEach((it) => {
      if (it.kategori.trim()) set.add(it.kategori.trim());
    });
    return Array.from(set).sort();
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'ALL' && item.kategori.trim() !== categoryFilter) {
        return false;
      }
      if (q) {
        const matchCode = item.kodeStok.toLowerCase().includes(q);
        const matchName = item.namaItem.toLowerCase().includes(q);
        const matchCat = item.kategori.toLowerCase().includes(q);
        if (!matchCode && !matchName && !matchCat) return false;
      }
      const metrics = calculateItemMetrics(item, config);
      if (filterMode === 'variance' && metrics.diffQty === 0) return false;
      if (filterMode === 'costing' && metrics.costingTotal === 0) return false;
      return true;
    });
  }, [items, searchQuery, filterMode, categoryFilter, config]);

  const summary = useMemo(
    () => calculateReportSummary(items, config),
    [items, config]
  );

  const handleNumberChange = (
    id: string,
    field: keyof InventoryItem,
    raw: string
  ) => {
    const cleaned = raw.replace(/[^0-9.-]/g, '');
    const parsed = cleaned === '' || cleaned === '-' ? 0 : Number(cleaned);
    onUpdateItem(id, {
      [field]: Number.isFinite(parsed) ? parsed : 0,
      saldoAkhirOverride: null,
    });
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari kode stok atau nama item..."
              className="w-60 rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 rounded-md bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                filterMode === 'all'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Semua ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('variance')}
              className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                filterMode === 'variance'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Ada Selisih ({summary.itemsWithVariance})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('costing')}
              className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                filterMode === 'costing'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Ada Costing
            </button>
          </div>

          {categories.length > 0 && (
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-slate-900 focus:outline-none"
            >
              <option value="ALL">Semua Kategori</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onSyncFisikToSaldo}
            title="Setel kolom Fisik sama dengan Saldo Akhir untuk semua barang"
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <CopyCheck className="h-3.5 w-3.5" />
            Samakan Fisik = Saldo
          </button>
          <button
            type="button"
            onClick={() => exportCurrentInventoryExcel(items, config.costingLabels)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Backup Excel
          </button>
          <button
            type="button"
            disabled={items.length === 0}
            onClick={() => exportInventoryWithFormulas(items, config)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Excel + Rumus
          </button>
          <button
            type="button"
            disabled={items.length === 0}
            onClick={onRequestClearAll}
            className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Hapus Semua Data
          </button>
          <button
            type="button"
            onClick={onOpenAddSingle}
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Tambah Barang Baru (Satuan)
          </button>
        </div>
      </div>

      {/* Spreadsheet Grid (17 data columns including @Harga) */}
      <div className="overflow-hidden rounded-lg border border-slate-300 bg-white">
        {/* Title Banner mimicking the PDF header */}
        <div className="border-b border-slate-300 bg-[#eef2e6] px-4 py-2 text-center">
          <div className="text-xs font-bold tracking-wide text-slate-900">
            {config.title}
          </div>
          <div className="text-[11px] font-semibold text-slate-700">
            {config.period}
          </div>
        </div>

        <div className="grid-scroll overflow-x-auto">
          <table className="w-full min-w-[1280px] border-collapse text-xs">
            <thead className="bg-[#eef2e6] text-[11px] font-semibold text-slate-900">
              <tr>
                <th rowSpan={2} className="w-10 border-b border-r border-slate-300 px-2 py-1.5 text-center">
                  No
                </th>
                <th rowSpan={2} className="w-24 border-b border-r border-slate-300 px-2 py-1.5 text-center">
                  KODE STOK
                </th>
                <th rowSpan={2} className="min-w-[260px] border-b border-r border-slate-300 px-2.5 py-1.5 text-left">
                  Nama Item
                </th>
                <th rowSpan={2} className="w-24 border-b border-r border-slate-300 px-2 py-1.5 text-right">
                  @Harga
                </th>
                <th rowSpan={2} className="w-20 border-b border-r border-slate-300 px-2 py-1.5 text-center">
                  Awal (Fisik)
                </th>
                <th rowSpan={2} className="w-20 border-b border-r border-slate-300 px-2 py-1.5 text-center">
                  Barang Masuk
                </th>
                <th rowSpan={2} className="w-18 border-b border-r border-slate-300 px-2 py-1.5 text-center">
                  BT Retur
                </th>
                <th colSpan={5} className="border-b border-r border-slate-300 px-2 py-1 text-center">
                  Costing Report ({costingPeriodText})
                </th>
                <th rowSpan={2} className="w-20 border-b border-r border-slate-300 px-2 py-1.5 text-center">
                  Saldo Akhir
                </th>
                <th rowSpan={2} className="w-20 border-b border-r border-slate-300 px-2 py-1.5 text-center">
                  Fisik
                </th>
                <th rowSpan={2} className="w-16 border-b border-r border-slate-300 px-2 py-1.5 text-center">
                  {config.diffQtyLabel}
                </th>
                <th rowSpan={2} className="w-28 border-b border-r border-slate-300 px-2 py-1.5 text-right">
                  {config.diffRpLabel}
                </th>
                <th rowSpan={2} className="w-24 border-b border-r border-slate-300 px-2 py-1.5 text-center">
                  Kategori
                </th>
                <th rowSpan={2} className="w-16 border-b border-slate-300 px-1 py-1.5 text-center">
                  Aksi
                </th>
              </tr>
              <tr>
                {config.costingLabels.map((label, idx) => (
                  <th
                    key={idx}
                    className="w-16 border-b border-r border-slate-300 px-1.5 py-1 text-center text-[10px] font-medium"
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-200">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={18} className="px-4 py-12 text-center text-xs text-slate-500">
                    {items.length === 0
                      ? 'Belum ada data barang. Import Master Barang Awal atau klik "Tambah Barang Baru (Satuan)".'
                      : 'Tidak ada barang yang cocok dengan filter pencarian.'}
                  </td>
                </tr>
              ) : (
                filteredItems.map((item, idx) => {
                  const { saldoAkhir, diffQty, diffRp } = calculateItemMetrics(item, config);
                  const pendingQty = pendingQtyByItemId.get(item.id) || 0;

                  const diffQtyClass =
                    diffQty > 0
                      ? 'text-emerald-700 font-semibold'
                      : diffQty < 0
                      ? 'text-red-700 font-semibold'
                      : 'text-slate-600';
                  const diffRpClass =
                    diffRp > 0
                      ? 'text-emerald-700 font-semibold'
                      : diffRp < 0
                      ? 'text-red-700 font-semibold'
                      : 'text-slate-600';

                  return (
                    <tr
                      key={item.id}
                      className={`group transition-colors hover:bg-slate-50/90 ${
                        pendingQty > 0 ? 'bg-amber-50/40' : ''
                      }`}
                    >
                      <td className="border-r border-slate-200 px-2 py-1 text-center font-mono-tabular text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="border-r border-slate-200 p-0">
                        <input
                          type="text"
                          value={item.kodeStok}
                          onChange={(e) =>
                            onUpdateItem(item.id, { kodeStok: e.target.value })
                          }
                          aria-label="Kode Stok"
                          className="w-full bg-transparent px-2 py-1.5 font-mono-tabular text-xs text-slate-900 focus:bg-blue-50/60 focus:outline-none"
                        />
                      </td>
                      <td className="border-r border-slate-200 p-0">
                        <div className="flex items-center justify-between gap-2">
                          <input
                            type="text"
                            value={item.namaItem}
                            onChange={(e) =>
                              onUpdateItem(item.id, { namaItem: e.target.value })
                            }
                            aria-label="Nama Item"
                            className="w-full bg-transparent px-2.5 py-1.5 text-xs text-slate-900 focus:bg-blue-50/60 focus:outline-none"
                          />
                          {pendingQty > 0 && (
                            <button
                              type="button"
                              onClick={onOpenCostingModal}
                              title="Klik untuk memilih kolom Costing Report dari IU OUT"
                              className="mr-2 inline-flex shrink-0 items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900 hover:bg-amber-200 whitespace-nowrap"
                            >
                              <BellRing className="h-3 w-3" />
                              IU OUT: {formatIdNumber(pendingQty, false)}
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="border-r border-slate-200 p-0">
                        <input
                          type="number"
                          value={item.harga || ''}
                          placeholder="0"
                          onChange={(e) =>
                            handleNumberChange(item.id, 'harga', e.target.value)
                          }
                          aria-label="Harga"
                          className="w-full bg-transparent px-2 py-1.5 text-right font-mono-tabular text-xs text-slate-900 focus:bg-blue-50/60 focus:outline-none"
                        />
                      </td>
                      <td className="border-r border-slate-200 p-0">
                        <input
                          type="number"
                          value={item.awalFisik || ''}
                          placeholder="-"
                          onChange={(e) =>
                            handleNumberChange(item.id, 'awalFisik', e.target.value)
                          }
                          aria-label="Awal Fisik"
                          className="w-full bg-transparent px-2 py-1.5 text-right font-mono-tabular text-xs text-slate-900 focus:bg-blue-50/60 focus:outline-none"
                        />
                      </td>
                      <td className="border-r border-slate-200 p-0">
                        <input
                          type="number"
                          value={item.barangMasuk || ''}
                          placeholder="0"
                          onChange={(e) =>
                            handleNumberChange(item.id, 'barangMasuk', e.target.value)
                          }
                          aria-label="Barang Masuk"
                          className="w-full bg-transparent px-2 py-1.5 text-right font-mono-tabular text-xs text-slate-900 focus:bg-blue-50/60 focus:outline-none"
                        />
                      </td>
                      <td className="border-r border-slate-200 p-0">
                        <input
                          type="number"
                          value={item.btRetur || ''}
                          placeholder="0"
                          onChange={(e) =>
                            handleNumberChange(item.id, 'btRetur', e.target.value)
                          }
                          aria-label="BT Retur"
                          className="w-full bg-transparent px-2 py-1.5 text-right font-mono-tabular text-xs text-slate-900 focus:bg-blue-50/60 focus:outline-none"
                        />
                      </td>
                      {(['costing1', 'costing2', 'costing3', 'costing4', 'costing5'] as const).map(
                        (field, cIdx) => (
                          <td key={field} className="border-r border-slate-200 p-0">
                            <input
                              type="number"
                              value={item[field] || ''}
                              placeholder=""
                              onChange={(e) =>
                                handleNumberChange(item.id, field, e.target.value)
                              }
                              aria-label={config.costingLabels[cIdx]}
                              className="w-full bg-transparent px-1.5 py-1.5 text-right font-mono-tabular text-xs text-slate-900 focus:bg-blue-50/60 focus:outline-none"
                            />
                          </td>
                        )
                      )}
                      <td className="border-r border-slate-200 bg-slate-50/60 px-2 py-1.5 text-right font-mono-tabular text-xs font-medium text-slate-800">
                        {formatIdNumber(saldoAkhir, true)}
                      </td>
                      <td className="border-r border-slate-200 p-0">
                        <input
                          type="number"
                          value={item.fisik || ''}
                          placeholder="-"
                          onChange={(e) =>
                            handleNumberChange(item.id, 'fisik', e.target.value)
                          }
                          aria-label="Fisik"
                          className="w-full bg-amber-50/40 px-2 py-1.5 text-right font-mono-tabular text-xs font-medium text-slate-900 focus:bg-blue-50/70 focus:outline-none"
                        />
                      </td>
                      <td
                        className={`border-r border-slate-200 px-2 py-1.5 text-right font-mono-tabular text-xs ${diffQtyClass}`}
                      >
                        {formatAccounting(diffQty, true)}
                      </td>
                      <td
                        className={`border-r border-slate-200 px-2 py-1.5 text-right font-mono-tabular text-xs ${diffRpClass}`}
                      >
                        {formatAccounting(diffRp, true)}
                      </td>
                      <td className="border-r border-slate-200 p-0">
                        <input
                          type="text"
                          value={item.kategori}
                          onChange={(e) =>
                            onUpdateItem(item.id, { kategori: e.target.value })
                          }
                          aria-label="Kategori"
                          className="w-full bg-transparent px-2 py-1.5 text-center text-xs text-slate-700 focus:bg-blue-50/60 focus:outline-none"
                        />
                      </td>
                      <td className="px-1 py-1 text-center">
                        <div className="inline-flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => onEditItem(item)}
                            title={`Edit detail & harga (saat ini: Rp ${formatIdNumber(item.harga, false)})`}
                            className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteItem(item.id)}
                            title="Hapus baris"
                            className="rounded p-1 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Summary Rows matching bottom screenshot */}
        <div className="border-t border-slate-300 bg-white">
          <div className="grid grid-cols-12 border-b border-slate-300 text-xs font-bold">
            <div className="col-span-9 border-r border-slate-300 px-4 py-2 text-center text-slate-900 sm:col-span-10">
              TOTAL PLUS
            </div>
            <div className="col-span-3 px-4 py-2 text-right font-mono-tabular text-emerald-700 sm:col-span-2">
              {formatAccounting(summary.totalPlus, true)}
            </div>
          </div>
          <div className="grid grid-cols-12 border-b border-slate-300 text-xs font-bold">
            <div className="col-span-9 border-r border-slate-300 px-4 py-2 text-center text-slate-900 sm:col-span-10">
              TOTAL MINUS
            </div>
            <div className="col-span-3 px-4 py-2 text-right font-mono-tabular text-red-700 sm:col-span-2">
              {summary.totalMinus > 0
                ? formatAccounting(-summary.totalMinus, true)
                : '-'}
            </div>
          </div>
          <div className="grid grid-cols-12 text-xs font-bold">
            <div className="col-span-9 border-r border-slate-300 px-4 py-2 text-center text-slate-900 sm:col-span-10">
              SELISIH
            </div>
            <div
              className={`col-span-3 px-4 py-2 text-right font-mono-tabular sm:col-span-2 ${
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
        </div>
      </div>
    </div>
  );
};
