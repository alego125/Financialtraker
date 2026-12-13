import LoadingIndicator from './LoadingIndicator';
import Icon from './Icon';
import Modal from './Modal';
import useRequestScope from '../../hooks/useRequestScope';
import { isCanceled } from '../../utils/requestScope';
import { getCompleteResponse } from '../../utils/pagination';
import { currencyKpiRows } from '../../utils/exportSummary';
import { useState, useCallback, useEffect } from 'react';
import api from '../../services/api';

const fmtARS = v => new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'}).format(v||0);
const fmtUSD = v => new Intl.NumberFormat('es-AR',{style:'currency',currency:'USD'}).format(v||0);

const GENERAL_CATS = ['auto','automovil','automóvil','vehículo','vehiculo','servicios','servicio','salidas','entretenimiento','otros','gastos varios','comida','alimentacion','alimentación','ropa','indumentaria','salud','médico','medico','transporte'];
const isGeneral = (name) => GENERAL_CATS.some(g => name.toLowerCase().includes(g));

const buildCategoryMap = (transactions) => {
  const map = {};
  for (const tx of transactions) {
    if (tx.type !== 'EXPENSE') continue;
    const isUSD = tx.currency === 'USD';
    const cat   = tx.category?.name || 'Sin categoría';
    const key   = isUSD ? `${cat}__USD` : cat;
    if (!map[key]) map[key] = { name:cat, isUSD, total:0, items:[] };
    map[key].total += parseFloat(tx.amount||0);
    if (tx.comment && !tx.comment.startsWith('[Transferencia')) {
      map[key].items.push({ comment:tx.comment, amount:parseFloat(tx.amount||0) });
    }
  }
  return map;
};

const formatCatBlock = (map, currency='ARS') => {
  const fmt = currency==='USD' ? fmtUSD : fmtARS;
  return Object.values(map)
    .filter(c => c.isUSD === (currency==='USD'))
    .sort((a,b) => b.total - a.total)
    
    .map((c,i) => {
      let line = `  ${i+1}. ${c.name}: ${fmt(c.total)}`;
      if (isGeneral(c.name) && c.items.length > 0) {
        const detail = c.items
          .sort((a,b) => b.amount-a.amount)
          .map(it => `       - ${it.comment}: ${fmt(it.amount)}`).join('\n');
        line += `\n${detail}`;
      }
      return line;
    }).join('\n');
};

export default function SharedFinanceExportPanel({ open, onClose, me, partner, myKpis, partnerKpis, combined, filters, partnerId, sharedAccts }) {
  const requestScope = useRequestScope();
  const [error, setError] = useState('');
  const [copied, setCopied]     = useState(false);
  const [loading, setLoading]   = useState(false);
  const [report, setReport]     = useState('');

  const buildReport = useCallback(async () => {
    const request = requestScope.start();
    setError(''); setReport(''); setLoading(true);
    try {
      const q = new URLSearchParams(
        Object.fromEntries(Object.entries(filters||{}).filter(([,v])=>v))
      ).toString();

      // Fetch all transactions + transfers
      const [r1, r2, rt] = await Promise.all([
        getCompleteResponse(api, `/transactions?sortBy=date&sortOrder=desc${q?'&'+q:''}`, { signal: request.signal }),
        getCompleteResponse(api, `/partnerships/partner/${partnerId}/transactions?${q}`, { signal: request.signal }),
        getCompleteResponse(api, `/transfers?${q}`, { signal: request.signal }),
      ]);

      request.check();
      const myTx      = r1.data.data || [];
      const partnerTx = r2.data.data || [];
      const transfers = rt.data.data || [];

      // Category maps per person
      const myCatMap      = buildCategoryMap(myTx);
      const partnerCatMap = buildCategoryMap(partnerTx);

      // Transfers between us (both directions)
      const relevantTransfers = transfers.filter(t =>
        t.fromName && t.toName
      ).map(t =>
        `  • ${t.currency === 'USD' ? fmtUSD(t.amount) : fmtARS(t.amount)}: ${t.fromName} → ${t.toName}${t.comment ? ` (${t.comment})` : ''}`
      ).join('\n');

      // Combined income/expense
      const totalIncome  = (myKpis?.totalIncome||0)  + (partnerKpis?.totalIncome||0);
      const totalExpense = (myKpis?.totalExpense||0) + (partnerKpis?.totalExpense||0);
      const totalBalance = (myKpis?.balance||0)      + (partnerKpis?.balance||0);

      const period = filters?.month
        ? `Mes: ${filters.month}`
        : filters?.year ? `Año: ${filters.year}`
        : filters?.dateFrom ? `Período: ${filters.dateFrom} al ${filters.dateTo||'hoy'}`
        : 'Período: mes actual';

      // Shared accounts section
      const sharedList = (sharedAccts || []);
      const sharedSection = sharedList.length > 0
        ? sharedList.map(a => {
            const arsLine = `${fmtARS(a.currentBalance||0)}`;
            const usdLine = (a.currentBalanceUSD||0) !== 0 ? ` / ${fmtUSD(a.currentBalanceUSD)}` : '';
            return `  • ${a.name}: ${arsLine}${usdLine}`;
          }).join('\n')
        : '  Sin cuentas compartidas';
      const sharedTotalARS = sharedList.reduce((s,a)=>s+(a.currentBalance||0),0);
      const sharedTotalUSD = sharedList.reduce((s,a)=>s+(a.currentBalanceUSD||0),0);

      const txt = `════════════════════════════════════════
REPORTE FINANCIERO CONJUNTO
${me?.name} & ${partner?.name}
${period}
════════════════════════════════════════

 RESUMEN COMBINADO
─────────────────────
• Ingresos totales:   ${fmtARS(totalIncome)}
• Gastos totales ARS: ${fmtARS(totalExpense)}
• Balance combinado:  ${fmtARS(totalBalance)}
• Ahorro ${me?.name}:  ${myKpis?.savingsRate||0}%
• Ahorro ${partner?.name}: ${partnerKpis?.savingsRate||0}%

 ${me?.name?.toUpperCase()}
─────────────────────
• Ingresos:   ${fmtARS(myKpis?.totalIncome)}
• Gastos ARS: ${fmtARS(myKpis?.totalExpense)}
• Gastos USD: ${fmtUSD(myKpis?.totalExpenseUSD||0)}
• Balance:    ${fmtARS(myKpis?.balance)}
• Tasa ahorro: ${myKpis?.savingsRate||0}%

💸 Gastos por categoría (ARS):
${formatCatBlock(myCatMap,'ARS') || '  Sin datos'}
${Object.values(myCatMap).some(c=>c.isUSD) ? `\n Gastos por categoría (USD):\n${formatCatBlock(myCatMap,'USD')}` : ''}

 ${partner?.name?.toUpperCase()}
─────────────────────
• Ingresos:   ${fmtARS(partnerKpis?.totalIncome)}
• Gastos ARS: ${fmtARS(partnerKpis?.totalExpense)}
• Balance:    ${fmtARS(partnerKpis?.balance)}
• Tasa ahorro: ${partnerKpis?.savingsRate||0}%

💸 Gastos por categoría (ARS):
${formatCatBlock(partnerCatMap,'ARS') || '  Sin datos'}
${Object.values(partnerCatMap).some(c=>c.isUSD) ? `\n Gastos por categoría (USD):\n${formatCatBlock(partnerCatMap,'USD')}` : ''}

 CUENTAS COMPARTIDAS
─────────────────────
${sharedSection}
  ──────────
  Total ARS: ${fmtARS(sharedTotalARS)}${sharedTotalUSD !== 0 ? `\n  Total USD: ${fmtUSD(sharedTotalUSD)}` : ''}
${relevantTransfers ? `\n🔄 TRANSFERENCIAS ENTRE CUENTAS\n─────────────────────\n${relevantTransfers}` : ''}

════════════════════════════════════════
INSTRUCCIÓN PARA LA IA:
Analizá las finanzas combinadas de esta pareja y proporcioná:
1. Resumen ejecutivo del estado financiero conjunto
2. Comparación de hábitos de gasto entre ${me?.name} y ${partner?.name}
3. Análisis de las cuentas compartidas y su estado actual
4. Identificación de gastos excesivos o áreas de mejora en cada uno
5. Consejos para optimizar el presupuesto familiar conjunto
6. Metas financieras recomendadas para los próximos 3-6 meses
Respondé en español, sé específico con los números y directo en los consejos.
════════════════════════════════════════`;

      request.check();
      const usdSummary = [myKpis, partnerKpis].map((kpis, i) => `${i === 0 ? me?.name : partner?.name} (USD):\n${currencyKpiRows(kpis || {}).filter(row => row.currency === 'USD').map(row => `  ${row.label}: ${row.value}`).join('\n')}`).join('\n');
      setReport(txt + '\n\n' + usdSummary);
    } catch(e) {
      if (request.current() && !isCanceled(e)) setError(e.response?.data?.error || e.message || 'Error al generar el reporte');
    } finally { if (request.current()) setLoading(false); }
  }, [me, partner, myKpis, partnerKpis, filters, partnerId, sharedAccts]);

  useEffect(() => {
    if (open) buildReport();
    return () => requestScope.cancel();
  }, [open, buildReport]);

  const handleCopy = async () => {
    if (!report) return;
    try { await navigator.clipboard.writeText(report); } catch { setError('No se pudo copiar. Descargá el reporte.'); return; }
    setCopied(true);
    setTimeout(() => setCopied(false), 3000);
  };

  const handleDownload = () => {
    if (!report) return;
    const blob = new Blob([report], { type:'text/plain;charset=utf-8' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = `reporte-conjunto-${new Date().toISOString()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!open) return null;

  return (
    <Modal open={open} onClose={onClose} title="Exportar reporte conjunto" size="xl" flush footer={
      <div className="flex flex-wrap justify-end gap-2 px-4 py-3 sm:px-5">
        <button type="button" onClick={() => { setReport(''); buildReport(); }} disabled={loading} className="btn-secondary gap-2 text-xs">
          <Icon name="reload" size={16} /> Regenerar
        </button>
        <button type="button" onClick={handleDownload} disabled={loading || !report} className="btn-secondary gap-2 text-xs">
          <Icon name="download" size={16} /> Descargar .txt
        </button>
        <button type="button" onClick={handleCopy} disabled={loading || !report} className="btn-primary gap-2 text-xs">
          <Icon name={copied ? 'check' : 'copy'} size={16} /> {copied ? 'Copiado' : 'Copiar al portapapeles'}
        </button>
      </div>
    }>
      <div className="space-y-3 p-4 sm:p-5">
        {error && <p role="alert" className="text-sm text-expense">{error}</p>}
        <p className="text-sm text-[var(--muted)]">
          Incluye ingresos y gastos de ambos, transferencias entre cuentas y el desglose por concepto. Podés pegar el texto en{' '}
          <a href="https://chat.openai.com" target="_blank" rel="noreferrer" className="text-[var(--rail-accent)] underline">ChatGPT</a>,{' '}
          <a href="https://gemini.google.com" target="_blank" rel="noreferrer" className="text-[var(--rail-accent)] underline">Gemini</a> o{' '}
          <a href="https://claude.ai" target="_blank" rel="noreferrer" className="text-[var(--rail-accent)] underline">Claude</a>.
        </p>
        <h3 className="text-sm font-semibold">Vista previa</h3>
        {loading ? <LoadingIndicator variant="inline" label="Generando reporte…" /> : (
          <pre className="border border-[var(--border)] bg-surface3 p-3 text-xs leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere] sm:p-4">{report}</pre>
        )}
      </div>
    </Modal>
  );
}
