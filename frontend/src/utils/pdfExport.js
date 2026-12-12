import { currencyKpiRows } from './exportSummary';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatCurrency, formatDate, formatMonth } from './format';
import { pdfPalette } from './pdfPalette';

const setFill = (doc, color) => doc.setFillColor(...color);
const setDraw = (doc, color) => doc.setDrawColor(...color);
const setTextColor = (doc, color) => doc.setTextColor(...color);

export const generatePDF = ({ kpis = {}, charts = {}, transactions = [], filters }) => {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  let y = 0;

  const addPage = () => {
    doc.addPage();
    y = 15;
    // Page background
    setFill(doc, pdfPalette.paper);
    doc.rect(0, 0, W, H, 'F');
    addPageNumber();
  };

  const addPageNumber = () => {
    const pageCount = doc.internal.getNumberOfPages();
    const current = doc.internal.getCurrentPageInfo().pageNumber;
    setTextColor(doc, pdfPalette.muted);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.text(`Página ${current} / ${pageCount}`, W - 15, H - 8, { align: 'right' });
  };

  // === COVER PAGE ===
  setFill(doc, pdfPalette.paper);
  doc.rect(0, 0, W, H, 'F');

  // Accent bar
  setFill(doc, pdfPalette.accent);
  doc.rect(0, 0, 8, H, 'F');

  // Title
  setTextColor(doc, pdfPalette.accent);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(36);
  doc.text('FinancialTracker', 20, 50);

  setTextColor(doc, pdfPalette.text);
  doc.setFontSize(18);
  doc.setFont('helvetica', 'normal');
  doc.text('Informe Financiero', 20, 62);

  // Divider
  setFill(doc, pdfPalette.accent);
  doc.rect(20, 68, 80, 1, 'F');

  // Date info
  setTextColor(doc, pdfPalette.muted);
  doc.setFontSize(10);
  doc.text(`Generado: ${new Date().toLocaleDateString('es-AR', { dateStyle: 'full' })}`, 20, 80);

  if (filters?.month) {
    const [ym, mm] = filters.month.split('-');
    const label = new Date(parseInt(ym), parseInt(mm)-1, 1).toLocaleDateString('es-AR',{month:'long',year:'numeric'});
    doc.text(`Período: ${label}`, 20, 88);
  } else if (filters?.year) {
    doc.text(`Período: año ${filters.year}`, 20, 88);
  } else if (filters?.dateFrom || filters?.dateTo) {
    const from = filters.dateFrom ? formatDate(filters.dateFrom) : '—';
    const to = filters.dateTo ? formatDate(filters.dateTo) : '—';
    doc.text(`Período: ${from} — ${to}`, 20, 88);
  }

  // KPI highlights on cover
  const kpiY = 110;
  const kpiW = (W - 40 - 10) / 3;

  const coverKpis = [
    { label: 'Ingresos ARS', value: formatCurrency(kpis.totalIncome), color: pdfPalette.income },
    { label: 'Gastos ARS', value: formatCurrency(kpis.totalExpense), color: pdfPalette.expense },
    { label: 'Balance ARS', value: formatCurrency(kpis.balance), color: kpis.balance >= 0 ? pdfPalette.income : pdfPalette.expense },
  ];

  coverKpis.forEach((kpi, i) => {
    const x = 20 + i * (kpiW + 5);
    setFill(doc, pdfPalette.card);
    setDraw(doc, pdfPalette.border);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, kpiY, kpiW, 30, 3, 3, 'FD');

    setTextColor(doc, kpi.color);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(kpi.value, x + kpiW / 2, kpiY + 13, { align: 'center' });

    setTextColor(doc, pdfPalette.muted);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(kpi.label, x + kpiW / 2, kpiY + 22, { align: 'center' });
  });

  addPageNumber();

  // === PAGE 2: KPIs ===
  addPage();

  setTextColor(doc, pdfPalette.accent);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('Indicadores Clave (KPIs)', 15, y);
  y += 10;

  const allKpis = currencyKpiRows(kpis).map(row => ({ label: `${row.label} (${row.currency})`, value: row.label.includes('(%)') ? `${row.value}%` : formatCurrency(row.value, row.currency), color: pdfPalette.text }));

  const kpiBW = (W - 30 - 5) / 2;
  allKpis.forEach((k, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const kx = 15 + col * (kpiBW + 5);
    const ky = y + row * 22;

    setFill(doc, pdfPalette.card);
    setDraw(doc, pdfPalette.border);
    doc.setLineWidth(0.2);
    doc.roundedRect(kx, ky, kpiBW, 18, 2, 2, 'FD');

    setTextColor(doc, pdfPalette.muted);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.text(k.label.toUpperCase(), kx + 5, ky + 6);

    setTextColor(doc, k.color);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(k.value, kx + 5, ky + 13);
  });

  y += Math.ceil(allKpis.length / 2) * 22 + 15;

  // === MONTHLY TABLE ===
  if (charts.monthly?.length > 0) {
    setTextColor(doc, pdfPalette.accent);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text('Evolución Mensual', 15, y);
    y += 6;

    autoTable(doc, {
      startY: y,
      head: [['Mes', 'Ingresos ARS', 'Gastos ARS', 'Balance ARS']],
      body: charts.monthly.map(m => [
        formatMonth(m.month),
        formatCurrency(m.income),
        formatCurrency(m.expense),
        formatCurrency(m.income - m.expense),
      ]),
      styles: { fontSize: 9, cellPadding: 3, textColor: pdfPalette.text, fillColor: pdfPalette.card, lineColor: pdfPalette.border, lineWidth: 0.2 },
      headStyles: { fillColor: pdfPalette.accent, textColor: pdfPalette.card, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: pdfPalette.paper },
      margin: { left: 15, right: 15 },
    });

    y = doc.lastAutoTable.finalY + 15;
  }

  // === PAGE 3: CATEGORY TABLE ===
  if (y > H - 60) addPage();

  if (charts.pie?.length > 0) {
    setTextColor(doc, pdfPalette.accent);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text('Gastos por Categoría', 15, y);
    y += 6;

    autoTable(doc, {
      startY: y,
      head: [['Categoría', 'Monto', '% del Total']],
      body: charts.pie.map(c => [c.name, formatCurrency(c.value), `${c.percentage}%`]),
      styles: { fontSize: 9, cellPadding: 3, textColor: pdfPalette.text, fillColor: pdfPalette.card, lineColor: pdfPalette.border, lineWidth: 0.2 },
      headStyles: { fillColor: pdfPalette.accent, textColor: pdfPalette.card, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: pdfPalette.paper },
      margin: { left: 15, right: 15 },
    });

    y = doc.lastAutoTable.finalY + 15;
  }

  // === TRANSACTIONS ===
  if (transactions?.length > 0) {
    if (y > H - 60) addPage();

    setTextColor(doc, pdfPalette.accent);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text('Detalle de Transacciones', 15, y);
    y += 6;

    autoTable(doc, {
      startY: y,
      head: [['Fecha', 'Tipo', 'Cat.', 'Cuenta', 'Moneda', 'Monto']],
      body: transactions.map(tx => [
        formatDate(tx.date),
        tx.type === 'INCOME' ? 'Ingreso' : 'Gasto',
        tx.category?.name || '—',
        tx.account?.name || tx.sharedAccount?.name || '—',
        tx.currency || 'ARS',
        tx.currency === 'USD' ? formatCurrency(tx.amount, 'USD') : formatCurrency(tx.amount),
      ]),
      styles: { fontSize: 8, cellPadding: 2.5, textColor: pdfPalette.text, fillColor: pdfPalette.card, lineColor: pdfPalette.border, lineWidth: 0.2 },
      headStyles: { fillColor: pdfPalette.accent, textColor: pdfPalette.card, fontStyle: 'bold', fontSize: 8 },
      alternateRowStyles: { fillColor: pdfPalette.paper },
      columnStyles: {
        0: { cellWidth: 22 },
        1: { cellWidth: 18 },
        2: { cellWidth: 30 },
        3: { cellWidth: 45 },
        4: { cellWidth: 25 },
        5: { cellWidth: 28, halign: 'right' },
      },
      margin: { left: 15, right: 15 },
      didParseCell: (data) => {
        if (data.column.index === 1 && data.section === 'body') {
          const isIncome = data.cell.raw === 'Ingreso';
          data.cell.styles.textColor = isIncome ? pdfPalette.income : pdfPalette.expense;
        }
        if (data.column.index === 5 && data.section === 'body') {
          data.cell.styles.fontStyle = 'bold';
        }
      },
    });

    y = doc.lastAutoTable.finalY + 10;
  }

  // Final totals
  if (y > H - 40) addPage();

  setFill(doc, pdfPalette.card);
  setDraw(doc, pdfPalette.accent);
  doc.setLineWidth(0.5);
  doc.roundedRect(15, y, W - 30, 25, 3, 3, 'FD');

  setTextColor(doc, pdfPalette.muted);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('RESUMEN FINAL', 20, y + 7);

  const summaryItems = [
    { label: 'Ingresos ARS', value: formatCurrency(kpis.totalIncome), x: 20 },
    { label: 'Gastos ARS', value: formatCurrency(kpis.totalExpense), x: W / 3 },
    { label: 'Balance ARS', value: formatCurrency(kpis.balance), x: (W * 2) / 3 },
  ];

  summaryItems.forEach(item => {
    setTextColor(doc, pdfPalette.muted);
    doc.setFontSize(7);
    doc.text(item.label, item.x, y + 13);
    setTextColor(doc, pdfPalette.text);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(item.value, item.x, y + 21);
  });

  // Update all page numbers
  const totalPages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    setTextColor(doc, pdfPalette.muted);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.text(`Página ${i} / ${totalPages}`, W - 15, H - 8, { align: 'right' });
    doc.text('FinancialTracker — Informe Financiero', 15, H - 8);
  }

  const fileName = `fintrack-informe-${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(fileName);
};
