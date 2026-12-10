import {
  CalculatedItemMetrics,
  InventoryItem,
  ReportConfig,
  ReportSummary,
} from '../types/inventory';

export function calculateItemMetrics(
  item: InventoryItem,
  config: ReportConfig
): CalculatedItemMetrics {
  const costingTotal =
    (item.costing1 || 0) +
    (item.costing2 || 0) +
    (item.costing3 || 0) +
    (item.costing4 || 0) +
    (item.costing5 || 0);

  const computedSaldo =
    (item.awalFisik || 0) +
    (item.barangMasuk || 0) +
    (config.btReturSign === 'add' ? item.btRetur || 0 : -(item.btRetur || 0)) -
    costingTotal;

  const saldoAkhir =
    item.saldoAkhirOverride !== null && item.saldoAkhirOverride !== undefined
      ? item.saldoAkhirOverride
      : computedSaldo;

  const diffQty = (item.fisik || 0) - saldoAkhir;
  const diffRp = diffQty * (item.harga || 0);

  return {
    costingTotal,
    saldoAkhir,
    diffQty,
    diffRp,
  };
}

export function calculateReportSummary(
  items: InventoryItem[],
  config: ReportConfig
): ReportSummary {
  let totalValuation = 0;
  let totalPlus = 0;
  let totalMinus = 0;
  let itemsWithVariance = 0;

  for (const item of items) {
    const { saldoAkhir, diffQty, diffRp } = calculateItemMetrics(item, config);
    totalValuation += saldoAkhir * (item.harga || 0);
    if (diffQty !== 0) {
      itemsWithVariance += 1;
    }
    if (diffRp > 0) {
      totalPlus += diffRp;
    } else if (diffRp < 0) {
      totalMinus += Math.abs(diffRp);
    }
  }

  return {
    totalItems: items.length,
    totalValuation,
    totalPlus,
    totalMinus,
    selisih: totalPlus - totalMinus,
    itemsWithVariance,
  };
}

export function formatIdNumber(value: number, zeroAsDash = false): string {
  if (!Number.isFinite(value) || value === 0) {
    return zeroAsDash ? '-' : '0';
  }
  const rounded = Math.round(value * 100) / 100;
  return new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 2,
  }).format(rounded);
}

export function formatAccounting(value: number, zeroAsDash = true): string {
  if (!Number.isFinite(value) || Math.abs(value) < 0.0001) {
    return zeroAsDash ? '-' : '0';
  }
  const absFormatted = new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(Math.abs(Math.round(value)));

  if (value < 0) {
    return `(${absFormatted})`;
  }
  return absFormatted;
}

export function parseLocaleNumber(raw: unknown): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : 0;
  }
  if (raw === null || raw === undefined) return 0;
  let str = String(raw).trim();
  if (!str || str === '-' || str === '–') return 0;

  // Handle accounting parentheses e.g. (5.949.325)
  let isNegative = false;
  if (str.startsWith('(') && str.endsWith(')')) {
    isNegative = true;
    str = str.slice(1, -1).trim();
  }

  // Strip currency symbols and spaces
  str = str.replace(/[Rp\s]/gi, '');

  // Detect Indonesian dot thousand separator vs decimal comma/dot
  const dotCount = (str.match(/\./g) || []).length;
  const commaCount = (str.match(/,/g) || []).length;

  if (dotCount > 0 && commaCount > 0) {
    // e.g. 1.250.000,50 -> remove dots, comma to dot
    if (str.lastIndexOf(',') > str.lastIndexOf('.')) {
      str = str.replace(/\./g, '').replace(',', '.');
    } else {
      // e.g. 1,250,000.50 -> remove commas
      str = str.replace(/,/g, '');
    }
  } else if (dotCount > 1) {
    // e.g. 5.481.632 -> thousand separators
    str = str.replace(/\./g, '');
  } else if (dotCount === 1) {
    const parts = str.split('.');
    // If exactly 3 digits after dot (like 138.000, 17.300, 55.611), treat as Indonesian thousand separator
    if (parts[1] && parts[1].length === 3) {
      str = str.replace('.', '');
    }
  } else if (commaCount === 1) {
    const parts = str.split(',');
    if (parts[1] && parts[1].length === 3) {
      str = str.replace(',', '');
    } else {
      str = str.replace(',', '.');
    }
  } else if (commaCount > 1) {
    str = str.replace(/,/g, '');
  }

  const parsed = Number(str);
  if (!Number.isFinite(parsed)) return 0;
  return isNegative ? -Math.abs(parsed) : parsed;
}

export function normalizeItemName(name?: string | null): string {
  return (name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function normalizeCodeExact(code?: string | null): string {
  return (code || '').trim().toLowerCase();
}

export function normalizeCodeLoose(code?: string | null): string {
  return (code || '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '')
    .replace(/^st0/, 'sto');
}


