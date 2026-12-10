import React, { useEffect, useMemo, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { InventoryItem, ReportConfig } from '../types/inventory';
import {
  calculateItemMetrics,
  calculateReportSummary,
  formatAccounting,
  formatIdNumber,
} from '../utils/calculations';
import {
  downloadInventoryPdf,
  getInventoryPdfDataUri,
} from '../utils/pdfGenerator';

interface PdfPreviewPanelProps {
  items: InventoryItem[];
  config: ReportConfig;
}

export const PdfPreviewPanel: React.FC<PdfPreviewPanelProps> = ({
  items,
  config,
}) => {
  const [viewMode, setViewMode] = useState<'document' | 'pdf_embed'>('document');
  const [pdfUrl, setPdfUrl] = useState<string>('');

  const summary = useMemo(
    () => calculateReportSummary(items, config),
    [items, config]
  );

  const costingPeriodText = config.costingPeriod || config.period;

  useEffect(() => {
    if (viewMode !== 'pdf_embed') return;
    const url = getInventoryPdfDataUri(items, config);
    setPdfUrl(url);
    return () => {
      if (url.startsWith('blob:')) {
        URL.revokeObjectURL(url);
      }
    };
  }, [items, config, viewMode]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3">
        <div className="flex items-center gap-1 rounded-md bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setViewMode('document')}
            className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              viewMode === 'document'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Pratinjau A4 Portrait
          </button>
          <button
            type="button"
            onClick={() => setViewMode('pdf_embed')}
            className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              viewMode === 'pdf_embed'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Viewer PDF Asli
          </button>
        </div>

        <div className="flex items-center gap-2">
          {viewMode === 'pdf_embed' && (
            <button
              type="button"
              onClick={() => setPdfUrl(getInventoryPdfDataUri(items, config))}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Segarkan PDF
            </button>
          )}
          <button
            type="button"
            onClick={() => downloadInventoryPdf(items, config)}
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Unduh File PDF
          </button>
        </div>
      </div>

      {viewMode === 'pdf_embed' ? (
        <div className="overflow-hidden rounded-lg border border-slate-300 bg-slate-200">
          {pdfUrl ? (
            <iframe
              src={pdfUrl}
              title="Pratinjau File PDF Inventory"
              className="h-[78vh] w-full border-0"
            />
          ) : (
            <div className="flex h-[60vh] items-center justify-center text-xs text-slate-600">
              Menyiapkan dokumen PDF...
            </div>
          )}
        </div>
      ) : (
        <div className="grid-scroll overflow-x-auto rounded-lg border border-slate-300 bg-slate-200/70 p-4 sm:p-6">
          {/* Simulated A4 Portrait Sheet (17 columns including @Harga) */}
          <div className="mx-auto min-w-[794px] max-w-[840px] bg-white p-4 shadow-sm ring-1 ring-slate-300">
            <table className="w-full border-collapse text-[8.5px] text-slate-900">
              <thead>
                <tr className="bg-[#eef2e6]">
                  <th
                    colSpan={17}
                    className="border border-slate-900 px-2 py-1.5 text-center text-xs font-bold leading-tight"
                  >
                    <div>{config.title}</div>
                    <div>{config.period}</div>
                  </th>
                </tr>
                <tr className="bg-[#eef2e6] font-bold">
                  <th rowSpan={2} className="w-7 border border-slate-900 px-1 py-1 text-center">
                    No
                  </th>
                  <th rowSpan={2} className="w-16 border border-slate-900 px-1 py-1 text-center">
                    KODE
                    <br />
                    STOK
                  </th>
                  <th rowSpan={2} className="border border-slate-900 px-2 py-1 text-center">
                    Nama Item
                  </th>
                  <th rowSpan={2} className="w-16 border border-slate-900 px-1.5 py-1 text-center">
                    @Harga
                  </th>
                  <th rowSpan={2} className="w-12 border border-slate-900 px-1 py-1 text-center">
                    Awal
                    <br />
                    (Fisik)
                  </th>
                  <th rowSpan={2} className="w-12 border border-slate-900 px-1 py-1 text-center">
                    Barang
                    <br />
                    Masuk
                  </th>
                  <th rowSpan={2} className="w-12 border border-slate-900 px-1 py-1 text-center">
                    BT Retur
                  </th>
                  <th colSpan={5} className="border border-slate-900 px-1 py-0.5 text-center text-[9px]">
                    Costing Report ({costingPeriodText})
                  </th>
                  <th rowSpan={2} className="w-12 border border-slate-900 px-1 py-1 text-center">
                    Saldo
                    <br />
                    Akhir
                  </th>
                  <th rowSpan={2} className="w-12 border border-slate-900 px-1 py-1 text-center">
                    Fisik
                  </th>
                  <th rowSpan={2} className="w-11 border border-slate-900 px-1 py-1 text-center">
                    {config.diffQtyLabel}
                  </th>
                  <th rowSpan={2} className="w-20 border border-slate-900 px-1.5 py-1 text-center">
                    {config.diffRpLabel}
                  </th>
                  <th rowSpan={2} className="w-16 border border-slate-900 px-1.5 py-1 text-center">
                    Kategori
                  </th>
                </tr>
                <tr className="bg-[#eef2e6] text-[8.5px] font-semibold">
                  {config.costingLabels.map((lbl, idx) => (
                    <th key={idx} className="w-11 border border-slate-900 px-1 py-0.5 text-center">
                      {lbl}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="font-mono-tabular">
                {items.map((item, idx) => {
                  const { saldoAkhir, diffQty, diffRp } = calculateItemMetrics(
                    item,
                    config
                  );
                  return (
                    <tr key={item.id}>
                      <td className="border border-slate-900 px-1 py-1 text-center">
                        {idx + 1}
                      </td>
                      <td className="border border-slate-900 px-1 py-1 text-center">
                        {item.kodeStok || '-'}
                      </td>
                      <td className="border border-slate-900 px-1.5 py-1 font-sans">
                        {item.namaItem || '-'}
                      </td>
                      <td className="border border-slate-900 px-1.5 py-1 text-right">
                        {formatIdNumber(item.harga, false)}
                      </td>
                      <td className="border border-slate-900 px-1 py-1 text-right">
                        {formatIdNumber(item.awalFisik, true)}
                      </td>
                      <td className="border border-slate-900 px-1 py-1 text-right">
                        {formatIdNumber(item.barangMasuk, false)}
                      </td>
                      <td className="border border-slate-900 px-1 py-1 text-right">
                        {formatIdNumber(item.btRetur, false)}
                      </td>
                      <td className="border border-slate-900 px-1 py-1 text-right">
                        {item.costing1 ? formatIdNumber(item.costing1, false) : ''}
                      </td>
                      <td className="border border-slate-900 px-1 py-1 text-right">
                        {item.costing2 ? formatIdNumber(item.costing2, false) : ''}
                      </td>
                      <td className="border border-slate-900 px-1 py-1 text-right">
                        {item.costing3 ? formatIdNumber(item.costing3, false) : ''}
                      </td>
                      <td className="border border-slate-900 px-1 py-1 text-right">
                        {item.costing4 ? formatIdNumber(item.costing4, false) : ''}
                      </td>
                      <td className="border border-slate-900 px-1 py-1 text-right">
                        {item.costing5 ? formatIdNumber(item.costing5, false) : ''}
                      </td>
                      <td className="border border-slate-900 px-1 py-1 text-right">
                        {formatIdNumber(saldoAkhir, true)}
                      </td>
                      <td className="border border-slate-900 px-1 py-1 text-right">
                        {formatIdNumber(item.fisik, true)}
                      </td>
                      <td
                        className={`border border-slate-900 px-1 py-1 text-right ${
                          diffQty > 0
                            ? 'text-emerald-700'
                            : diffQty < 0
                            ? 'text-red-700'
                            : ''
                        }`}
                      >
                        {formatAccounting(diffQty, true)}
                      </td>
                      <td
                        className={`border border-slate-900 px-1.5 py-1 text-right ${
                          diffRp > 0
                            ? 'text-emerald-700'
                            : diffRp < 0
                            ? 'text-red-700'
                            : ''
                        }`}
                      >
                        {formatAccounting(diffRp, true)}
                      </td>
                      <td className="border border-slate-900 px-1 py-1 text-center font-sans">
                        {item.kategori}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Summary Block */}
            <table className="mt-1.5 w-full border-collapse text-xs font-bold">
              <tbody>
                <tr>
                  <td className="w-[86%] border border-slate-900 px-3 py-1.5 text-center">
                    TOTAL PLUS
                  </td>
                  <td className="w-[14%] border border-slate-900 px-3 py-1.5 text-right font-mono-tabular text-emerald-600">
                    {formatAccounting(summary.totalPlus, true)}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-900 px-3 py-1.5 text-center">
                    TOTAL MINUS
                  </td>
                  <td className="border border-slate-900 px-3 py-1.5 text-right font-mono-tabular text-red-700">
                    {summary.totalMinus > 0
                      ? formatAccounting(-summary.totalMinus, true)
                      : '-'}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-900 px-3 py-1.5 text-center">
                    SELISIH
                  </td>
                  <td
                    className={`border border-slate-900 px-3 py-1.5 text-right font-mono-tabular ${
                      summary.selisih > 0
                        ? 'text-emerald-600'
                        : summary.selisih < 0
                        ? 'text-red-700'
                        : 'text-slate-900'
                    }`}
                  >
                    {formatAccounting(summary.selisih, true)}
                  </td>
                </tr>
              </tbody>
            </table>

            {/* 4 Signature Boxes (2 left pair + wider middle gap + 2 right pair) */}
            <div className="mt-5 flex items-stretch justify-between gap-16">
              <div className="grid w-[44%] grid-cols-2 gap-4">
                {config.signatures.slice(0, 2).map((sig, idx) => (
                  <div
                    key={idx}
                    className="flex h-24 flex-col justify-end border border-slate-900 px-3 py-2 text-center text-[11px] font-bold leading-snug text-slate-900"
                  >
                    <div>{sig.title}</div>
                    <div>{sig.subtitle}</div>
                  </div>
                ))}
              </div>
              <div className="grid w-[44%] grid-cols-2 gap-4">
                {config.signatures.slice(2, 4).map((sig, idx) => (
                  <div
                    key={idx + 2}
                    className="flex h-24 flex-col justify-end border border-slate-900 px-3 py-2 text-center text-[11px] font-bold leading-snug text-slate-900"
                  >
                    <div>{sig.title}</div>
                    <div>{sig.subtitle}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
