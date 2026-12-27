import Icon from './Icon';
import {formatRate} from '../../utils/format';
import Modal from './Modal';
import { currencyKpiRows } from '../../utils/exportSummary';
import { useState, useCallback } from 'react';

const fmtARS = v => new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'}).format(v||0);
const fmtUSD = v => new Intl.NumberFormat('es-AR',{style:'currency',currency:'USD'}).format(v||0);

// Categorías generales que vale la pena desglosar con sus comentarios
const GENERAL_CATS = ['auto','automovil','automóvil','vehículo','vehiculo','servicios','servicio','salidas','entretenimiento','otros','gastos varios','comida','alimentacion','alimentación','ropa','indumentaria','salud','médico','medico','transporte'];
const isGeneral = (name) => GENERAL_CATS.some(g => name.toLowerCase().includes(g));

export default function FinanceExportPanel({ open, onClose, dashData, filters }) {
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const buildReport = useCallback(() => {
    if (!dashData?.kpis) return '';
    const { kpis, charts } = dashData;

    const period = filters?.month
      ? `Mes: ${filters.month}`
      : filters?.year ? `Año: ${filters.year}`
      : filters?.dateFrom ? `Período: ${filters.dateFrom} al ${filters.dateTo || 'hoy'}`
      : 'Período: mes actual';

    // ARS categories — desglosar con comentarios solo las generales
    const topCatsARS = (charts?.categoryExpense || []).map((c,i) => {
      let line = `  ${i+1}. ${c.name}: ${fmtARS(c.value)}`;
      if (isGeneral(c.name) && c.items?.length > 0) {
        const detail = c.items.map(it => `       - ${it.comment}: ${fmtARS(it.amount)}`).join('\n');
        line += `\n${detail}`;
      }
      return line;
    }).join('\n');

    // USD categories — mismo criterio
    const topCatsUSD = (charts?.categoryExpenseUSD || []).map((c,i) => {
      let line = `  ${i+1}. ${c.name}: ${fmtUSD(c.value)}`;
      if (isGeneral(c.name) && c.items?.length > 0) {
        const detail = c.items.map(it => `       - ${it.comment}: ${fmtUSD(it.amount)}`).join('\n');
        line += `\n${detail}`;
      }
      return line;
    }).join('\n');

    const monthly = (charts?.monthly || [])
      .map(m => `  ${m.month}: ingresos ${fmtARS(m.income)} | gastos ${fmtARS(m.expense)}${m.expenseUSD > 0 ? ` | gastos USD ${fmtUSD(m.expenseUSD)}` : ''}`).join('\n');

    return `════════════════════════════════════════
REPORTE FINANCIERO PERSONAL
${period}
════════════════════════════════════════

 RESUMEN GENERAL
──────────────────
• Ingresos totales:      ${fmtARS(kpis.totalIncome)}
• Gastos totales (ARS):  ${fmtARS(kpis.totalExpense)}
• Gastos totales (USD):  ${fmtUSD(kpis.totalExpenseUSD || 0)}
• Reembolsos ${fmtARS(kpis.totalReimbursement)} / ${fmtUSD(kpis.totalReimbursementUSD)}
• Gastos netos ${fmtARS(kpis.netExpense)} / ${fmtUSD(kpis.netExpenseUSD)}
• Balance neto:          ${fmtARS(kpis.balance)}
• Tasa de ahorro:        ${formatRate(kpis.savingsRate)}
• Promedio calendario ing. mensual: ${fmtARS(kpis.avgMonthlyIncome)}
• Promedio calendario gst. mensual: ${fmtARS(kpis.avgMonthlyExpense)}
${kpis.topExpenseCategory ? `• Mayor gasto en:        ${kpis.topExpenseCategory.name} (${fmtARS(kpis.topExpenseCategory.amount)})` : ''}

💸 GASTOS POR CATEGORÍA (ARS)
──────────────────────────────
${topCatsARS || '  Sin datos'}

${topCatsUSD ? ` GASTOS POR CATEGORÍA (USD)\n──────────────────────────────\n${topCatsUSD}\n\n` : ''} EVOLUCIÓN MENSUAL (período seleccionado)
───────────────────────────────────────
${monthly || '  Sin datos'}

RESUMEN USD
${currencyKpiRows(kpis).filter(row => row.currency === 'USD').map(row => `• ${row.label}: ${row.value}`).join('\n')}

════════════════════════════════════════
INSTRUCCIÓN PARA LA IA:
Analizá estos datos financieros personales y proporcioná:
1. Un resumen ejecutivo del estado financiero actual
2. Análisis detallado de ingresos y gastos
3. Evaluación de la tasa de ahorro (${formatRate(kpis.savingsRate)})
4. Identificación de gastos excesivos o áreas de mejora
5. Consejos concretos y accionables para mejorar las finanzas
6. Metas financieras recomendadas para los próximos 3-6 meses
Respondé en español, sé específico con los números y directo en los consejos.
════════════════════════════════════════`;
  }, [dashData, filters]);

  const handleCopy = async () => {
    const text = buildReport();
    if (!text) return;
    try { await navigator.clipboard.writeText(text); } catch { setError('No se pudo copiar. Descargá el reporte.'); return; }
    setCopied(true);
    setTimeout(() => setCopied(false), 3000);
  };

  const handleDownload = () => {
    const text = buildReport();
    if (!text) return;
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = `reporte-financiero-${new Date().toISOString()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!open) return null;
  const report = buildReport();

  return (
    <Modal open={open} onClose={onClose} title="Exportar reporte" size="xl" flush footer={
      <div className="flex flex-wrap justify-end gap-2 px-4 py-3 sm:px-5">
        <button type="button" onClick={handleDownload} className="btn-secondary gap-2 text-xs">
          <Icon name="download" size={16} /> Descargar .txt
        </button>
        <button type="button" onClick={handleCopy} className="btn-primary gap-2 text-xs">
          <Icon name={copied ? 'check' : 'copy'} size={16} /> {copied ? 'Copiado' : 'Copiar al portapapeles'}
        </button>
      </div>
    }>
      <div className="space-y-3 p-4 sm:p-5">
        {error && <p role="alert" className="text-sm text-expense">{error}</p>}
        <p className="text-sm text-[var(--muted)]">
          Las categorías generales incluyen el desglose por concepto. Podés pegar el texto en{' '}
          <a href="https://chat.openai.com" target="_blank" rel="noreferrer" className="text-[var(--rail-accent)] underline">ChatGPT</a>,{' '}
          <a href="https://gemini.google.com" target="_blank" rel="noreferrer" className="text-[var(--rail-accent)] underline">Gemini</a> o{' '}
          <a href="https://claude.ai" target="_blank" rel="noreferrer" className="text-[var(--rail-accent)] underline">Claude</a>.
        </p>
        <h3 className="text-sm font-semibold">Vista previa</h3>
          <pre className="border border-[var(--border)] bg-surface3 p-3 text-xs leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere] sm:p-4">{report}</pre>
      </div>
    </Modal>
  );
}
