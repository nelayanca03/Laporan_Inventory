import React, { useState } from 'react';
import { Plus, Save, X } from 'lucide-react';
import { InventoryItem } from '../types/inventory';
import { formatIdNumber, parseLocaleNumber } from '../utils/calculations';

interface AddSingleItemModalProps {
  editItem?: InventoryItem | null;
  onClose: () => void;
  onSaveNew: (
    data: {
      kodeStok: string;
      namaItem: string;
      harga: number;
      awalFisik: number;
      fisik: number;
      kategori: string;
    },
    keepOpen: boolean
  ) => void;
  onSaveEdit?: (
    id: string,
    patch: Partial<InventoryItem>
  ) => void;
}

export const AddSingleItemModal: React.FC<AddSingleItemModalProps> = ({
  editItem,
  onClose,
  onSaveNew,
  onSaveEdit,
}) => {
  const isEditing = Boolean(editItem);

  const [kodeStok, setKodeStok] = useState(editItem?.kodeStok ?? '');
  const [namaItem, setNamaItem] = useState(editItem?.namaItem ?? '');
  const [hargaText, setHargaText] = useState(
    editItem?.harga ? String(editItem.harga) : ''
  );
  const [awalFisikText, setAwalFisikText] = useState(
    editItem ? String(editItem.awalFisik) : '0'
  );
  const [syncFisik, setSyncFisik] = useState(true);
  const [kategori, setKategori] = useState(editItem?.kategori ?? '');
  const [error, setError] = useState<string | null>(null);
  const [addedCount, setAddedCount] = useState(0);

  const parsedHarga = parseLocaleNumber(hargaText);
  const parsedAwal = parseLocaleNumber(awalFisikText);

  const submitForm = (keepOpen: boolean) => {
    setError(null);
    const trimmedName = namaItem.trim();
    if (!trimmedName) {
      setError('Nama Item wajib diisi.');
      return;
    }

    if (isEditing && editItem && onSaveEdit) {
      onSaveEdit(editItem.id, {
        kodeStok: kodeStok.trim(),
        namaItem: trimmedName,
        harga: parsedHarga,
        awalFisik: parsedAwal,
        kategori: kategori.trim(),
        saldoAkhirOverride: null,
      });
      onClose();
      return;
    }

    onSaveNew(
      {
        kodeStok: kodeStok.trim(),
        namaItem: trimmedName,
        harga: parsedHarga,
        awalFisik: parsedAwal,
        fisik: syncFisik ? parsedAwal : 0,
        kategori: kategori.trim(),
      },
      keepOpen
    );

    if (keepOpen) {
      setKodeStok('');
      setNamaItem('');
      setHargaText('');
      setAwalFisikText('0');
      setKategori('');
      setAddedCount((c) => c + 1);
    } else {
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-lg overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {isEditing
                ? 'Edit Detail & Harga Barang'
                : 'Tambah Barang Baru (Satuan)'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {isEditing
                ? 'Perbarui data barang dan harga satuan untuk perhitungan Selisih (Rp).'
                : 'Input manual satu per satu di luar file import. Harga digunakan untuk menghitung Selisih (Rp).'}
            </p>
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

        {/* Form Body */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitForm(false);
          }}
          className="space-y-4 px-6 py-5"
        >
          {addedCount > 0 && !isEditing && (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              {addedCount} barang baru berhasil ditambahkan ke daftar. Silakan isi barang berikutnya atau klik Selesai.
            </div>
          )}

          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Kode Stok
              </label>
              <input
                type="text"
                value={kodeStok}
                onChange={(e) => setKodeStok(e.target.value)}
                placeholder="cth. STO2701"
                className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 font-mono-tabular text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">
                Nama Item <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                value={namaItem}
                onChange={(e) => setNamaItem(e.target.value)}
                placeholder="cth. PIRING KERAMIK PUTIH 9 INCI"
                autoFocus
                className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Harga Satuan (Rp)
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={hargaText}
                onChange={(e) => setHargaText(e.target.value)}
                placeholder="cth. 55000"
                className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 font-mono-tabular text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Terbaca:{' '}
                <span className="font-mono-tabular font-medium text-slate-700">
                  Rp {formatIdNumber(parsedHarga, false)}
                </span>{' '}
                (untuk hitung Selisih Rp)
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Fisik Awal / Awal (Fisik)
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={awalFisikText}
                onChange={(e) => setAwalFisikText(e.target.value)}
                placeholder="0"
                className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 font-mono-tabular text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
              />
              {!isEditing && (
                <label className="mt-1.5 flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600">
                  <input
                    type="checkbox"
                    checked={syncFisik}
                    onChange={(e) => setSyncFisik(e.target.checked)}
                  />
                  <span>Isi kolom Fisik awal = {formatIdNumber(parsedAwal, false)}</span>
                </label>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Kategori (Opsional)
            </label>
            <input
              type="text"
              value={kategori}
              onChange={(e) => setKategori(e.target.value)}
              placeholder="cth. Keramik, Plastik, Kaca"
              className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
            />
          </div>

          {/* Footer */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {addedCount > 0 ? 'Selesai' : 'Batal'}
            </button>

            {!isEditing && (
              <button
                type="button"
                onClick={() => submitForm(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-900 bg-white px-4 py-2 text-xs font-medium text-slate-900 hover:bg-slate-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Simpan &amp; Tambah Lagi
              </button>
            )}

            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
            >
              <Save className="h-3.5 w-3.5" />
              {isEditing ? 'Simpan Perubahan' : 'Simpan Barang'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
