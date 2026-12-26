import api from '../services/api';
export async function reportSnapshot(filters, expected, signal, partnerId) {
  const params = Object.fromEntries(Object.entries({ ...filters, partnerId }).filter(([, v]) => v));
  const { data } = await api.get('/dashboard/snapshot', { params, signal });
  if (data.kpis.version !== expected?.version)
    throw new Error('Se modificó el detalle. Actualizá el tablero antes de exportar.');
  for (const s of ['', 'USD'])
    for (const k of [
      'totalIncome',
      'totalExpense',
      'totalReimbursement',
      'count',
      'balance',
      'savingsRate',
      'volume',
    ]) {
      if (data.kpis[k + s] !== expected?.[k + s])
        throw new Error('Los movimientos cambiaron. Actualizá el tablero antes de exportar.');
    }
  return { ...data, filters };
}
