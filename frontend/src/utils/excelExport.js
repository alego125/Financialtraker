import { currencyKpiRows } from './exportSummary';
import { downloadCsv } from './csv';
import { formatDate } from './format';

const PT = { EFECTIVO: 'Efectivo', DEBITO: 'Débito', CREDITO: 'Crédito', TRANSFERENCIA: 'Transferencia' };

export const generateExcel = ({ transactions, filters, kpis, legacy = false, consolidated }) => {
  // ── Sheet 1: Transactions ──
  const txRows = transactions.map((tx) => ({
    ...(!legacy && {
      ID: tx.id,
      Subcategoría: tx.meta?.subcategory,
      'Tipo de cuenta': (tx.account || tx.sharedAccount)?.accountType,
      Reembolso: tx.isReimbursement,
      'Gasto asociado': tx.originalId,
      'Fecha económica': tx.original?.date?.slice(0, 10),
      'Transferencia interna': !!tx.transferId,
      Extraordinario:
        tx.type === 'INCOME' &&
        !tx.isReimbursement &&
        (tx.meta?.parts?.length ? tx.meta.parts : [tx.meta]).some(
          (p) =>
            p?.frequency === 'Extraordinaria' ||
            (!p?.frequency && p?.classification === 'Ingreso extraordinario'),
        ),
      Frecuencia: tx.meta?.frequency,
      Clasificación: tx.isReimbursement ? 'Reembolso' : tx.meta?.classification,
      Conceptos: tx.meta?.parts?.length ? JSON.stringify(tx.meta.parts) : '',
      Cotización: tx.rateUsed,
      Equivalente: tx.equivalent,
      Destino: consolidated?.target,
      Redondeo: tx.rounding,
      'Conceptos convertidos': tx.convertedParts ? JSON.stringify(tx.convertedParts) : undefined,
    }),
    Fecha: formatDate(tx.receivedAt || tx.date),
    Tipo: tx.type === 'INCOME' ? 'Ingreso' : 'Gasto',
    Moneda: tx.currency || 'ARS',
    Monto: parseFloat(tx.amount),
    Categoría: tx.category?.name || '—',
    Cuenta: tx.account?.name || tx.sharedAccount?.name || '—',
    'Tipo de Pago': tx.paymentType ? PT[tx.paymentType] : '—',
    Comentario: tx.comment || '—',
  }));

  const summaryRows = kpis
    ? currencyKpiRows(kpis).map((row) => ({
        Indicador: row.label,
        Moneda: row.currency,
        Valor: row.value,
        Filtros: JSON.stringify(filters),
        Conversión: consolidated ? consolidated.target + ' / ' + filters.fxSource : 'Monedas originales',
      }))
    : [];

  if (consolidated)
    for (const r of currencyKpiRows(consolidated.kpis).filter((r) => r.currency === consolidated.target)) {
      summaryRows.push({
        Indicador: r.label,
        Moneda: r.currency,
        Valor: r.value,
        Filtros: JSON.stringify(filters),
        Conversión: 'Consolidado ' + filters.fxSource + (consolidated.missing.length ? ' parcial' : ''),
      });
    }
  // Filename with filter info
  let suffix = new Date().toISOString().slice(0, 10);
  if (filters?.month) suffix = filters.month;
  else if (filters?.year) suffix = filters.year;
  else if (filters?.dateFrom) suffix = `${filters.dateFrom}_${filters.dateTo || 'hoy'}`;

  if (!legacy) downloadCsv(summaryRows, `financialtracker-resumen-${suffix}.csv`);
  downloadCsv(legacy ? [...txRows, ...summaryRows] : txRows, `financialtracker-movimientos-${suffix}.csv`);
};
