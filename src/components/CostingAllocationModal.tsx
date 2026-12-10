import React, { useState } from 'react';
import { BellRing, Check, Trash2, X } from 'lucide-react';
import { PendingCostingEntry } from '../types/inventory';
import { formatIdNumber } from '../utils/calculations';

export type CostingColumnKey =
  | 'costing1'
  | 'costing2'
  | 'costing3'
  | 'costing4'
  | 'costing5'
  | 'skip';

interface CostingAllocationModalProps {
  entries: PendingCostingEntry[];
  costingLabels: [string, string, string, string, string];
  onClose: () => void;
  onApplyAllocations: (
    allocations: { entry: PendingCostingEntry; target: CostingColumnKey }[]
  ) => void;
  onDismissEntry: (entryId: string) => void;
}

export const CostingAllocationModal: React.FC<CostingAllocationModalProps> = ({
  entries,
  costingLabels,
  onClose,
  onApplyAllocations,
  onDismissEntry,
}) => {
  const [selections, setSelections] = useState<Record<string, CostingColumnKey>>(
    () => {
      const initial: Record<string, CostingColumnKey> = {};
      for (const entry of entries) {
        const ref = `${entry.referenceNumber} ${entry.documentCode}`.toLowerCase();
        if (ref.includes(costingLabels[0].toLowerCase()) || ref.includes('pecah')) {
          initial[entry.id] = 'costing1';
        } else if (
          ref.includes(costingLabels[1].toLowerCase()) ||
          ref.includes('rusak')
        ) {
          initial[entry.id] = 'costing2';
        } else if (
          ref.includes(costingLabels[3].toLowerCase()) ||
          ref.includes('sompel')
        ) {
          initial[entry.id] = 'costing4';
        } else if (
          ref.includes(costingLabels[4].toLowerCase()) ||
          ref.includes('tambahan')
        ) {
          initial[entry.id] = 'costing5';
        } else {
          initial[entry.id] = 'costing3';
        }
      }
      return initial;
    }
  );

  const [bulkColumn, setBulkColumn] = useState<CostingColumnKey>('costing1');

  const costingOptions: { key: CostingColumnKey; label: string }[] = [
    { key: 'costing1', label: costingLabels[0] || 'Costing 1' },
    { key: 'costing2', label: costingLabels[1] || 'Costing 2' },
    { key: 'costing3', label: costingLabels[2] || 'Costing 3' },
    { key: 'costing4', label: costingLabels[3] || 'Costing 4' },
    { key: 'costing5', label: costingLabels[4] || 'Costing 5' },
    { key: 'skip', label: 'Abaikan (Jangan Masukkan)' },
  ];

  const handleApplyAllBulk = () => {
    const next: Record<string, CostingColumnKey> = {};
    for (const entry of entries) {
      next[entry.id] = bulkColumn;
    }
    setSelections(next);
  };

  const handleSubmit = () => {
    const allocations = entries.map((entry) => ({
      entry,
      target: selections[entry.id] || 'costing3',
    }));
    onApplyAllocations(allocations);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 rounded-md bg-amber-100 p-2 text-amber-800">
              <BellRing className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Pilih Kolom Costing Report (Transaksi IU OUT)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Ditemukan {entries.length} transaksi IU OUT dari Stock Movement Report. Pilih kolom Costing Report untuk setiap baris di bawah ini.
              </p>
            </div>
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

        {/* Bulk Selector Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-6 py-3">
          <span className="text-xs text-slate-600">
            Ingin setel semua baris ke satu kolom sekaligus?
          </span>
          <div className="flex items-center gap-2">
            <select
              value={bulkColumn}
              onChange={(e) => setBulkColumn(e.target.value as CostingColumnKey)}
              className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
            >
              {costingOptions.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleApplyAllBulk}
              className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100"
            >
              Terapkan ke Semua
            </button>
          </div>
        </div>

        {/* Entries Table */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {entries.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              Semua transaksi IU OUT sudah dialokasikan ke Costing Report.
            </div>
          ) : (
            <div className="overflow-x-auto rounded border border-slate-200">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="bg-slate-100 text-[11px] font-semibold text-slate-700">
                  <tr>
                    <th className="border-b border-slate-200 px-3 py-2">Kode Stok</th>
                    <th className="border-b border-slate-200 px-3 py-2">Nama Item</th>
                    <th className="border-b border-slate-200 px-3 py-2">
                      Dokumen / Tanggal / Referensi
                    </th>
                    <th className="border-b border-slate-200 px-3 py-2 text-right">
                      Qty IU OUT
                    </th>
                    <th className="border-b border-slate-200 px-3 py-2">
                      Masukkan ke Kolom Costing
                    </th>
                    <th className="border-b border-slate-200 px-2 py-2 text-center">
                      <span className="sr-only">Hapus</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {entries.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2 font-mono-tabular font-medium text-slate-900">
                        {entry.kodeStok || '-'}
                      </td>
                      <td className="px-3 py-2 text-slate-900">
                        {entry.namaItem || '-'}
                      </td>
                      <td className="px-3 py-2 text-[11px] text-slate-600">
                        <div className="font-mono-tabular">
                          {entry.documentCode || entry.transactionType}
                          {entry.documentDate ? ` · ${entry.documentDate}` : ''}
                        </div>
                        {entry.referenceNumber && (
                          <div className="text-slate-500">
                            Ref: {entry.referenceNumber}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-tabular font-semibold text-amber-800">
                        {formatIdNumber(entry.qty, false)}
                      </td>
                      <td className="px-3 py-1.5">
                        <select
                          value={selections[entry.id] || 'costing3'}
                          onChange={(e) =>
                            setSelections((prev) => ({
                              ...prev,
                              [entry.id]: e.target.value as CostingColumnKey,
                            }))
                          }
                          className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-slate-900 focus:outline-none"
                        >
                          {costingOptions.map((opt) => (
                            <option key={opt.key} value={opt.key}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        <button
                          type="button"
                          onClick={() => onDismissEntry(entry.id)}
                          title="Hapus notifikasi ini"
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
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
            Nanti Saja
          </button>
          <button
            type="button"
            disabled={entries.length === 0}
            onClick={handleSubmit}
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40"
          >
            <Check className="h-3.5 w-3.5" />
            Input ke Costing Report ({entries.length})
          </button>
        </div>
      </div>
    </div>
  );
};
