import { getCompleteResponse } from './pagination.js';

// Each ledger retains its own category IDs, even for a shared name and type.
export function calculatorCategories(source, mine, partner) {
  const options = new Map();
  function add(rows, field) {
    for (const row of rows) {
      const key = row.type + ':' + row.name;
      if (!options.has(key)) options.set(key, { ...row });
      options.get(key)[field] = row.id;
    }
  }
  if (source !== 'partner') add(mine, 'mineId');
  if (source !== 'mine') add(partner, 'partnerId');
  return [...options.values()];
}

export async function calculatorTransactions(api, params, signal, options, selected, partnerId) {
  const field = partnerId ? 'partnerId' : 'mineId';
  const ids = options.filter(c => selected.includes(c.id) && c[field]).map(c => c[field]);
  // An empty filter means "all" to the API. Never broaden a partial selection.
  if (selected.length && !ids.length) return [];
  const base = partnerId ? '/partnerships/partner/' + partnerId + '/transactions' : '/transactions';
  const rows = [];
  for (let offset = 0; offset < Math.max(ids.length, 1); offset += 100) {
    const query = new URLSearchParams(params);
    if (ids.length) query.set('categoryIds', ids.slice(offset, offset + 100).join(','));
    const { data } = await getCompleteResponse(api, base + '?' + query, { signal });
    for (const tx of data.data) {
      // The partner endpoint also returns transfers, unlike the personal ledger.
      if (!tx.transferId) rows.push(partnerId ? { ...tx, _fromPartner: true } : tx);
    }
  }
  return rows;
}
