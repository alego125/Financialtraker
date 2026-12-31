import { reportingDay } from './reporting';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatCurrency, formatDate, formatMonth } from './format';
import { currencyKpiRows } from './exportSummary';

const ink = '#24203B';
const purple = '#5837B6';
const muted = '#615B78';
const clean = value => String(value).replace(/[\u00a0\u202f]/g, ' ');
const money = (value, code) => clean(formatCurrency(value, code));
const suffix = code => code === 'USD' ? 'USD' : '';

function periodText(filters) {
  if (filters.month) return formatMonth(filters.month);
  if (filters.year) return filters.year;
  return [filters.dateFrom && 'Desde ' + formatDate(filters.dateFrom),
    filters.dateTo && 'Hasta ' + formatDate(filters.dateTo)].filter(Boolean).join('   ') || 'Todos los movimientos';
}

export function generatePDF({ kpis = {}, charts = {}, transactions = [], filters = {} }) {
  const doc = new jsPDF({ unit:'mm', format:'a4' });
  const codes = filters?.currency ? [filters.currency] : ['ARS','USD'];
  const generated = formatDate(reportingDay());
  doc.setProperties({ title: 'FinTrack · Informe financiero' });
  doc.setFillColor(purple).rect(0, 0, 210, 3, 'F');
  doc.setFont('helvetica','bold').setFontSize(13).setTextColor(purple).text('FinTrack', 15, 17);
  doc.setFont('helvetica','normal').setFontSize(9).setTextColor(muted).text('Generado el ' + generated, 195, 17, { align:'right' });
  doc.setFont('helvetica','bold').setFontSize(23).setTextColor(ink).text('Informe financiero', 15, 32);
  doc.setFont('helvetica','normal').setFontSize(11).setTextColor(muted)
    .text(periodText(filters) + '   /   ' + transactions.length + (transactions.length === 1 ? ' movimiento' : ' movimientos'), 15, 40);

  let y = 52;
  function table(title, head, body, numeric = []) {
    if (!body.length) return;
    if (y > 243) { doc.addPage(); y = 20; }
    doc.setFont('helvetica','bold').setFontSize(12).setTextColor(ink).text(title, 15, y);
    autoTable(doc, {
      startY: y + 4, margin: { top: 18, bottom: 20, left: 15, right: 15 },
      head: [head], body, rowPageBreak: 'avoid',
      styles: { fontSize: 8.5, cellPadding: 2.5, textColor: ink, overflow: 'linebreak' },
      alternateRowStyles: { fillColor: '#F6F4FC' },
      headStyles: { fillColor: purple, textColor: '#ffffff' },
      didParseCell: cell => { if (numeric.includes(cell.column.index)) cell.cell.styles.halign = 'right'; },
    });
    y = doc.lastAutoTable.finalY + 12;
  }
  const indicators = currencyKpiRows(kpis);
  table('Resumen del período', ['Indicador', ...codes],
    indicators.filter(row => row.currency === 'ARS').map(({label}) => [
      label, ...codes.map(code => {
        const { value } = indicators.find(row => row.label === label && row.currency === code);
        return label.includes('(%)') ? value.toLocaleString('es-AR') + '%' : money(value, code);
      }),
    ]), codes.map((_, i) => i + 1));

  for (const code of codes) {
    const key = suffix(code);
    table('Evolución mensual en ' + code, ['Mes','Ingresos','Gastos','Reembolsos','Balance'],
      (charts.monthly || []).map(row => [formatMonth(row.month),
        ...['income','expense','reimbursement','balance'].map(field => money(row[field + key], code))]), [1,2,3,4]);
    table('Gastos por categoría en ' + code, ['Categoría','Monto','Participación'],
      (charts['pie' + key] || []).map(row => [row.name, money(row.value, code),
        Number(row.percentage).toLocaleString('es-AR') + '%']), [1,2]);
  }
  table('Detalle de movimientos', ['Fecha','Tipo','Categoría','Cuenta','Moneda','Monto'],
    transactions.map(tx => [formatDate(tx.date), tx.isReimbursement ? 'Reembolso' : tx.type === 'INCOME' ? 'Ingreso' : 'Gasto',
      tx.category?.name || '—', tx.account?.name || tx.sharedAccount?.name || '—', tx.currency || 'ARS', money(tx.amount, tx.currency)]), [5]);

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setDrawColor('#DCD6EE').line(15, 282, 195, 282);
    doc.setTextColor(muted).setFontSize(8).setFont('helvetica','normal')
      .text('FinTrack   /   Informe financiero', 15, 288)
      .text(`Página ${i} de ${pages}`, 195, 288, { align: 'right' });
  }
  doc.save(`fintrack-informe-${reportingDay()}.pdf`);
}
