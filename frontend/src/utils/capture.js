const numbers = {
  un: 1,
  uno: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
  diez: 10,
  quince: 15,
  veinte: 20,
  veinticinco: 25,
  treinta: 30,
  cuarenta: 40,
  cincuenta: 50,
  cien: 100,
};
function amount(input) {
  const text = input.replace(/\.(?=\d{3}(?:\D|$))/g, '').replace(',', '.');
  const n = Number(text);
  return n > 0 && n < 1e10 ? String(n) : undefined;
}
export function parseVoice(comment) {
  const text = comment
    .toLowerCase()
    .replace(/\bun (?=[a-z]+\s)/g, ' ')
    .replace(/\b[a-z]+\b/g, (s) => numbers[s] ?? s);
  const match = text.match(/(\d[\d.,]*)(?:\s*(mil\b))?/);
  const value = match && amount(match[1].replace(/[.,]$/, ''));
  return {
    comment,
    ...(value ? { amount: String(Number(value) * (match[2] ? 1000 : 1)) } : {}),
    ...(/dólar|usd/i.test(text) ? { currency: 'USD' } : /peso/.test(text) ? { currency: 'ARS' } : {}),
  };
}
export function parseReceipt(text) {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const total =
    lines
      .filter((l) => /\btotal\b/i.test(l) && !/(sub\s*total|ahorro|iva|impuesto|descuento)/i.test(l))
      .at(-1) || '';
  const raw = total.match(/\d[\d.,]*/g)?.at(-1);
  const parts = text.match(/\b(\d\d)[/-](\d\d)[/-](20\d\d)\b/);
  const date = parts && parts[3] + '-' + parts[2] + '-' + parts[1];
  return {
    comment: lines[0]?.slice(0, 80) || '',
    amount: raw && amount(raw),
    ...(date && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().startsWith(date)
      ? { date }
      : {}),
    ...(/USD|US\$/i.test(total) ? { currency: 'USD' } : {}),
  };
}
