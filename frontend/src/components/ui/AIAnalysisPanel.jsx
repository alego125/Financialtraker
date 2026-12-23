import {formatRate} from '../../utils/format';
import api from '../../services/api';
import { useState, useCallback } from 'react';

const fmtARS = v => new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'}).format(v||0);
const fmtUSD = v => new Intl.NumberFormat('es-AR',{style:'currency',currency:'USD'}).format(v||0);
const fmtPct = v => `${v > 0 ? '+' : ''}${v}%`;

// Sections del análisis con iconos
const SECTION_ICONS = {
  'resumen':     '📊',
  'ingresos':    '💰',
  'gastos':      '💸',
  'ahorro':      '🏦',
  'categorías':  '📂',
  'deudas':      '💳',
  'inversiones': '📈',
  'consejos':    '💡',
  'riesgos':     '⚠️',
  'metas':       '🎯',
};

const getSectionIcon = (title) => {
  const t = title.toLowerCase();
  for (const [key, icon] of Object.entries(SECTION_ICONS)) {
    if (t.includes(key)) return icon;
  }
  return '📌';
};

// Parse Claude response into sections
const parseAnalysis = (text) => {
  const lines = text.split('\n');
  const sections = [];
  let current = null;
  let executive = [];
  let executiveDone = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    // Detect headers (## or ** wrapped or ALL CAPS short lines)
    const isHeader = /^#{1,3}\s/.test(trimmed) || /^\*\*[^*]+\*\*$/.test(trimmed);

    if (isHeader) {
      executiveDone = true;
      if (current) sections.push(current);
      const title = trimmed.replace(/^#{1,3}\s*/, '').replace(/\*\*/g, '').trim();
      current = { title, icon: getSectionIcon(title), items: [] };
    } else if (!executiveDone) {
      executive.push(trimmed);
    } else if (current) {
      // Bullet points or plain lines
      const clean = trimmed.replace(/^[-•*]\s*/, '').replace(/\*\*/g, '').trim();
      if (clean) current.items.push(clean);
    }
  }
  if (current) sections.push(current);

  // If no sections parsed, put everything as executive
  if (sections.length === 0) {
    executive = lines.filter(l => l.trim()).map(l => l.replace(/\*\*/g, '').trim());
  }

  return { executive, sections };
};

export default function AIAnalysisPanel({ open, onClose, dashboardData, partnerData, sharedAccounts, filters }) {
  const [loading, setLoading]   = useState(false);
  const [analysis, setAnalysis] = useState(null);
  const [error, setError]       = useState('');
  const [expanded, setExpanded] = useState({});

  const toggle = (i) => setExpanded(p => ({ ...p, [i]: !p[i] }));

  const buildPrompt = useCallback(() => {
    const kpis    = dashboardData?.kpis    || {};
    const charts  = dashboardData?.charts  || {};
    const pKpis   = partnerData?.kpis      || {};
    const pCharts = partnerData?.charts    || {};

    const period = filters?.month
      ? `el mes ${filters.month}`
      : filters?.year
      ? `el año ${filters.year}`
      : filters?.dateFrom
      ? `el período ${filters.dateFrom} — ${filters.dateTo || 'hoy'}`
      : 'el período actual';

    // Top categories
    const topCats = (charts.categoryExpense || []).slice(0,5)
      .map(c => `${c.name}: ${fmtARS(c.value)}`).join(', ');
    const topCatsUSD = (charts.categoryExpenseUSD || []).slice(0,5)
      .map(c => `${c.name}: ${fmtUSD(c.value)}`).join(', ');
    const pTopCats = (pCharts.categoryExpense || []).slice(0,5)
      .map(c => `${c.name}: ${fmtARS(c.value)}`).join(', ');

    // Shared accounts
    const sharedSummary = (sharedAccounts || [])
      .map(a => `${a.name}: ${fmtARS(a.currentBalance)}${(a.currentBalanceUSD||0)!==0?' / '+fmtUSD(a.currentBalanceUSD):''}`)
      .join(', ') || 'No hay cuentas compartidas';

    return `Sos un asesor financiero personal experto. Analizá las finanzas combinadas de esta pareja y dales un análisis detallado, práctico y personalizado en español argentino.

Mantené ARS y USD separados: no sumes monedas ni supongas cotizaciones.

PERÍODO ANALIZADO: ${period}

═══ MIS FINANZAS (Usuario 1) ═══
• Ingresos: ${fmtARS(kpis.totalIncome)} ARS / ${fmtUSD(kpis.totalIncomeUSD)} USD
• Gastos ARS: ${fmtARS(kpis.totalExpense)}
• Gastos USD: ${fmtUSD(kpis.totalExpenseUSD || 0)}
• Reembolsos ${fmtARS(kpis.totalReimbursement)} / ${fmtUSD(kpis.totalReimbursementUSD)}
• Gastos netos ${fmtARS(kpis.netExpense)} / ${fmtUSD(kpis.netExpenseUSD)}
• Balance: ${fmtARS(kpis.balance)} ARS / ${fmtUSD(kpis.balanceUSD)} USD
• Tasa de ahorro: ${formatRate(kpis.savingsRate)} ARS / ${formatRate(kpis.savingsRateUSD)} USD
• Categorías top (ARS): ${topCats || 'sin datos'}
• Categorías top (USD): ${topCatsUSD || 'sin gastos en USD'}
• Promedio calendario mensual ingresos: ${fmtARS(kpis.avgMonthlyIncome)}
• Promedio calendario mensual gastos: ${fmtARS(kpis.avgMonthlyExpense)}

═══ FINANZAS DEL PARTNER (Usuario 2) ═══
• Ingresos: ${fmtARS(pKpis.totalIncome)} ARS / ${fmtUSD(pKpis.totalIncomeUSD)} USD
• Gastos ARS: ${fmtARS(pKpis.totalExpense)}
• Gastos USD: ${fmtUSD(pKpis.totalExpenseUSD)}
• Reembolsos ${fmtARS(pKpis.totalReimbursement)} / ${fmtUSD(pKpis.totalReimbursementUSD)}
• Gastos netos ${fmtARS(pKpis.netExpense)} / ${fmtUSD(pKpis.netExpenseUSD)}
• Balance: ${fmtARS(pKpis.balance)} ARS / ${fmtUSD(pKpis.balanceUSD)} USD
• Tasa de ahorro: ${formatRate(pKpis.savingsRate)} ARS / ${formatRate(pKpis.savingsRateUSD)} USD
• Categorías top: ${pTopCats || 'sin datos'}

═══ CUENTAS COMPARTIDAS ═══
${sharedSummary}

═══ TOTALES COMBINADOS (POR MONEDA) ═══
• Ingresos USD: ${fmtUSD((kpis.totalIncomeUSD||0) + (pKpis.totalIncomeUSD||0))}
• Gastos USD: ${fmtUSD((kpis.totalExpenseUSD||0) + (pKpis.totalExpenseUSD||0))}
• Reembolsos ${fmtARS(pKpis.totalReimbursement)} / ${fmtUSD(pKpis.totalReimbursementUSD)}
• Gastos netos ${fmtARS(pKpis.netExpense)} / ${fmtUSD(pKpis.netExpenseUSD)}
• Balance USD: ${fmtUSD((kpis.balanceUSD||0) + (pKpis.balanceUSD||0))}
• Ingresos totales: ${fmtARS((kpis.totalIncome||0) + (pKpis.totalIncome||0))}
• Gastos totales ARS: ${fmtARS((kpis.totalExpense||0) + (pKpis.totalExpense||0))}
• Reembolsos ${fmtARS(pKpis.totalReimbursement)} / ${fmtUSD(pKpis.totalReimbursementUSD)}
• Gastos netos ${fmtARS(pKpis.netExpense)} / ${fmtUSD(pKpis.netExpenseUSD)}
• Balance combinado: ${fmtARS((kpis.balance||0) + (pKpis.balance||0))}

Estructurá el análisis así:
1. Empezá con 2-3 oraciones de resumen ejecutivo (sin título, directo al punto)
2. Luego usá estas secciones con formato ## Título:

## 💰 Estado de Ingresos
## 💸 Análisis de Gastos
## 🏦 Capacidad de Ahorro
## 💡 Consejos Prioritarios
## 🎯 Metas Recomendadas

En cada sección usá puntos concretos con números reales. Sé directo, específico y accionable. Máximo 600 palabras total.`;
  }, [dashboardData, partnerData, sharedAccounts, filters]);

  const runAnalysis = async () => {
    setLoading(true); setError(''); setAnalysis(null); setExpanded({});
    try {
      const { data } = await api.post('/ai/analyze', { prompt: buildPrompt() });
      setAnalysis(parseAnalysis(data.text || ''));
    } catch(err) {
      setError(`No se pudo generar el análisis: ${err.response?.data?.error || err.message}`);
      console.error(err);
    } finally { setLoading(false); }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-xl bg-surface2 border-l border-[var(--border)] flex flex-col h-full shadow-2xl">

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border)] flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-accent/20 border border-accent/30 flex items-center justify-center text-lg">🤖</div>
            <div>
              <div className="font-display font-bold text-[var(--text)] text-sm">Análisis Financiero IA</div>
              <div className="text-xs text-[var(--subtle)]">Powered by Claude</div>
            </div>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-lg bg-surface3 hover:bg-surface3 text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center text-sm">✕</button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">

          {/* Initial state */}
          {!analysis && !loading && !error && (
            <div className="flex flex-col items-center justify-center h-full text-center py-10 gap-5">
              <div className="w-20 h-20 rounded-2xl bg-accent/10 border border-accent/20 flex items-center justify-center text-4xl">🧠</div>
              <div>
                <div className="text-[var(--text)] font-display font-bold text-lg mb-2">Analizá tus finanzas con IA</div>
                <div className="text-[var(--muted)] text-sm leading-relaxed max-w-xs">
                  Claude va a analizar tus ingresos, gastos, ahorro y cuentas compartidas para darte consejos personalizados.
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 w-full max-w-xs text-xs">
                {['📊 KPIs personales','💑 Finanzas compartidas','💸 Gastos por categoría','🎯 Metas y consejos'].map(t => (
                  <div key={t} className="bg-surface3 border border-[var(--border)] rounded-xl px-3 py-2 text-[var(--muted)]">{t}</div>
                ))}
              </div>
              <button onClick={runAnalysis}
                className="btn-primary px-8 py-3 text-sm font-display font-semibold">
                🚀 Generar Análisis
              </button>
            </div>
          )}

          {/* Loading */}
          {loading && (
            <div className="flex flex-col items-center justify-center h-full gap-4">
              <div className="w-14 h-14 rounded-2xl bg-accent/10 border border-accent/30 flex items-center justify-center animate-pulse text-3xl">🤖</div>
              <div className="text-[var(--text)] font-display font-semibold">Analizando tus finanzas...</div>
              <div className="text-[var(--subtle)] text-sm text-center max-w-xs">Claude está procesando tus datos y generando recomendaciones personalizadas.</div>
              <div className="flex gap-1.5">
                {[0,1,2].map(i => (
                  <div key={i} className="w-2 h-2 rounded-full bg-accent animate-bounce" style={{animationDelay:`${i*0.15}s`}} />
                ))}
              </div>
            </div>
          )}

          {/* Error */}
          {error && (
            <div className="flex flex-col items-center gap-4 py-10">
              <div className="text-4xl">⚠️</div>
              <div className="text-rose-400 text-sm text-center">{error}</div>
              <button onClick={runAnalysis} className="btn-secondary text-sm px-6">Reintentar</button>
            </div>
          )}

          {/* Analysis result */}
          {analysis && !loading && (
            <div className="space-y-4">
              {/* Executive summary */}
              <div className="card p-4 border-accent/30 bg-accent/5">
                <div className="flex items-center gap-2 mb-3">
                  <span className="text-base">📋</span>
                  <span className="text-xs font-display font-bold text-accent-light uppercase tracking-widest">Resumen Ejecutivo</span>
                </div>
                <div className="space-y-2">
                  {analysis.executive.map((line, i) => (
                    <p key={i} className="text-[var(--text2)] text-sm leading-relaxed">{line}</p>
                  ))}
                </div>
              </div>

              {/* Expandable sections */}
              {analysis.sections.map((sec, i) => (
                <div key={i} className="card border-[var(--border)] overflow-hidden">
                  <button
                    onClick={() => toggle(i)}
                    className="w-full flex items-center justify-between px-4 py-3 hover:bg-surface3/50 transition-colors text-left"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-base">{sec.icon}</span>
                      <span className="font-display font-semibold text-[var(--text)] text-sm">{sec.title}</span>
                      <span className="text-xs text-[var(--subtle)] font-mono">{sec.items.length} puntos</span>
                    </div>
                    <span className={`text-[var(--subtle)] text-xs transition-transform duration-200 ${expanded[i] ? 'rotate-180' : ''}`}>▼</span>
                  </button>
                  {expanded[i] && (
                    <div className="px-4 pb-4 space-y-2 border-t border-[var(--border)]">
                      {sec.items.map((item, j) => (
                        <div key={j} className="flex gap-2 pt-2">
                          <span className="text-accent-light text-xs mt-0.5 flex-shrink-0">→</span>
                          <p className="text-[var(--text2)] text-sm leading-relaxed">{item}</p>
                        </div>
                      ))}
                      {sec.items.length === 0 && (
                        <p className="text-[var(--subtle)] text-sm pt-2">Sin detalles adicionales.</p>
                      )}
                    </div>
                  )}
                </div>
              ))}

              {/* Regenerate */}
              <button onClick={runAnalysis}
                className="w-full btn-secondary text-xs py-2.5 flex items-center justify-center gap-2">
                🔄 Regenerar análisis
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
