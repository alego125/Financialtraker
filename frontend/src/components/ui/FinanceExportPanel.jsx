import { reportingDay } from '../../utils/reporting';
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
      : [filters?.dateFrom && 'Desde ' + filters.dateFrom, filters?.dateTo && 'Hasta ' + filters.dateTo].filter(Boolean).join(' ');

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

    const codes = filters?.currency ? [filters.currency] : ['ARS','USD'];
    const sections = codes.map(code => {
      const key = code === 'USD' ? 'USD' : '';
      const fmt = code === 'USD' ? fmtUSD : fmtARS;
      const summary = currencyKpiRows(kpis).filter(row => row.currency === code)
        .map(row => row.label + '  ' + (row.label.includes('(%)') ? row.value.toLocaleString('es-AR') + '%' : fmt(row.value)));
      const monthly = (charts?.monthly || []).map(row =>
        `${row.month}   Ingresos ${fmt(row['income'+key])} | Gastos ${fmt(row['expense'+key])} | Reembolsos ${fmt(row['reimbursement'+key])} | Balance ${fmt(row['balance'+key])}`);
      return [code, ...summary, '', 'Gastos por categoría', (key ? topCatsUSD : topCatsARS) || 'Sin gastos',
        '', 'Evolución mensual', ...monthly].join('\n');
    });
    return `FinTrack · Informe financiero
${period}

${sections.join('\n\n')}

INSTRUCCIÓN PARA LA IA:
Analizá estos datos financieros personales y proporcioná:
1. Un resumen ejecutivo del estado financiero actual
2. Análisis detallado de ingresos y gastos
3. Evaluá la tasa de ahorro por moneda solo cuando haya ingresos. Mantené los importes de cada moneda separados.
4. Identificación de gastos excesivos o áreas de mejora
5. Consejos concretos y accionables para mejorar las finanzas
6. Metas financieras recomendadas para los próximos 3-6 meses
Respondé en español, sé específico con los números y directo en los consejos.
════════════════════════════════════════`;
  }, [dashData, filters]);

  const handleCopy = async () => {
    setError('');
    const text = buildReport();
    if (!text) return;
    try { await navigator.clipboard.writeText(text); } catch { setError('No se pudo copiar. Descargá el reporte.'); return; }
    setCopied(true);
    setTimeout(() => setCopied(false), 3000);
  };

  const handleDownload = () => {
    setError('');
    const text = buildReport();
    if (!text) return;
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = `reporte-financiero-${reportingDay()}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (!open) return null;
  const report = buildReport();

  return (
    <Modal open={open} onClose={onClose} title="Exportar reporte" size="xl">
      {error && <p role="alert" className="text-red-500">{error}</p>}
      <p className="text-sm text-[var(--muted)]">
        El texto incluye comentarios de movimientos y una solicitud de análisis para IA. Revisalo antes de compartirlo.
      </p>
      <div className="flex flex-wrap gap-2 my-4">
        <button className="btn-primary" onClick={handleCopy}>{copied ? 'Copiado' : 'Copiar al portapapeles'}</button>
        <button className="btn-secondary" onClick={handleDownload}>Descargar .txt</button>
      </div>
      <pre className="text-xs text-[var(--text2)] font-mono leading-relaxed whitespace-pre-wrap break-words bg-surface3 rounded-xl p-4">
        {report}
      </pre>
    </Modal>
  );
}
