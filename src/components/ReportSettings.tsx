import React from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { ReportConfig, SignatureBox } from '../types/inventory';

interface ReportSettingsProps {
  config: ReportConfig;
  onChange: (next: ReportConfig) => void;
  onResetSample: () => void;
  onClearAllItems: () => void;
}

export const ReportSettings: React.FC<ReportSettingsProps> = ({
  config,
  onChange,
  onResetSample,
  onClearAllItems,
}) => {
  const updateCostingLabel = (index: number, value: string) => {
    const nextLabels = [...config.costingLabels] as [
      string,
      string,
      string,
      string,
      string
    ];
    nextLabels[index] = value;
    onChange({ ...config, costingLabels: nextLabels });
  };

  const updateSignature = (
    index: number,
    patch: Partial<SignatureBox>
  ) => {
    const nextSigs = [...config.signatures] as [
      SignatureBox,
      SignatureBox,
      SignatureBox,
      SignatureBox
    ];
    nextSigs[index] = { ...nextSigs[index], ...patch };
    onChange({ ...config, signatures: nextSigs });
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Header & Period */}
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <h2 className="text-sm font-semibold text-slate-900">
          Identitas & Periode Laporan
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Teks ini muncul di bagian paling atas setiap halaman PDF dan di header Costing Report.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="sm:col-span-1">
            <label className="block text-xs font-medium text-slate-700">
              Judul Laporan
            </label>
            <input
              type="text"
              value={config.title}
              onChange={(e) => onChange({ ...config, title: e.target.value })}
              className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Tanggal Daftar Inventory
            </label>
            <input
              type="text"
              value={config.period}
              onChange={(e) => onChange({ ...config, period: e.target.value })}
              className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Tanggal Costing Report
            </label>
            <input
              type="text"
              value={config.costingPeriod}
              onChange={(e) =>
                onChange({ ...config, costingPeriod: e.target.value })
              }
              className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>
        </div>
      </section>

      {/* Costing Subcolumns & Formula */}
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <h2 className="text-sm font-semibold text-slate-900">
          Sub-Kolom Costing Report & Rumus Saldo Akhir
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Sesuaikan 5 sub-kolom di bawah grup Costing Report serta label kolom selisih.
        </p>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {config.costingLabels.map((label, idx) => (
            <div key={idx}>
              <label className="block text-[11px] font-medium text-slate-600">
                Costing {idx + 1}
              </label>
              <input
                type="text"
                value={label}
                onChange={(e) => updateCostingLabel(idx, e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>
          ))}
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Perhitungan BT Retur
            </label>
            <select
              value={config.btReturSign}
              onChange={(e) =>
                onChange({
                  ...config,
                  btReturSign: e.target.value as 'subtract' | 'add',
                })
              }
              className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
            >
              <option value="subtract">Mengurangi Saldo Akhir (-)</option>
              <option value="add">Menambah Saldo Akhir (+)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Aturan Import STF / IU
            </label>
            <select
              value={config.importRule}
              onChange={(e) =>
                onChange({
                  ...config,
                  importRule: e.target.value as 'excel' | 'manual',
                })
              }
              className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
            >
              <option value="excel">Rumus Excel (IU OUT → kolom ke-3)</option>
              <option value="manual">Pilih kolom IU OUT manual</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Label Kolom Selisih Qty
            </label>
            <input
              type="text"
              value={config.diffQtyLabel}
              onChange={(e) =>
                onChange({ ...config, diffQtyLabel: e.target.value })
              }
              className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Label Kolom Selisih Nilai
            </label>
            <input
              type="text"
              value={config.diffRpLabel}
              onChange={(e) =>
                onChange({ ...config, diffRpLabel: e.target.value })
              }
              className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>
        </div>
      </section>

      {/* Signature Boxes */}
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <h2 className="text-sm font-semibold text-slate-900">
          4 Kotak Tanda Tangan (Bagian Bawah PDF)
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Ditampilkan di bawah baris TOTAL PLUS, TOTAL MINUS, dan SELISIH pada halaman terakhir PDF.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {config.signatures.map((sig, idx) => (
            <div
              key={idx}
              className="rounded-md border border-slate-200 bg-slate-50/60 p-3 space-y-2.5"
            >
              <div className="text-[11px] font-semibold text-slate-500">
                Kotak {idx + 1}
              </div>
              <div>
                <label className="block text-[11px] text-slate-600">
                  Keterangan
                </label>
                <input
                  type="text"
                  value={sig.title}
                  onChange={(e) =>
                    updateSignature(idx, { title: e.target.value })
                  }
                  className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-600">
                  Jabatan / Pihak
                </label>
                <input
                  type="text"
                  value={sig.subtitle}
                  onChange={(e) =>
                    updateSignature(idx, { subtitle: e.target.value })
                  }
                  className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Data Reset */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white p-6">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Kelola Data Tersimpan
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Data otomatis tersimpan di browser Anda. Anda dapat mereset ke contoh awal atau mengosongkan tabel.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onResetSample}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Muat Contoh Default
          </button>
          <button
            type="button"
            onClick={onClearAllItems}
            className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-100"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Kosongkan Tabel
          </button>
        </div>
      </section>
    </div>
  );
};
