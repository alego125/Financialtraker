-- Diagnóstico manual de FinTrack. Uso e interpretación en docs/LEDGER_AUDIT.md.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY;
SET LOCAL search_path = pg_catalog, public;
SET LOCAL statement_timeout = '60s';
SET LOCAL lock_timeout = '3s';

WITH movimientos AS (
  SELECT
    count(*) FILTER (WHERE m."accountId" IS NOT NULL AND m."sharedAccountId" IS NOT NULL) AS doble_cuenta,
    count(*) FILTER (WHERE m."accountId" IS NULL AND m."sharedAccountId" IS NULL) AS sin_cuenta,
    count(*) FILTER (WHERE a."userId" <> m."userId" OR m."userId" NOT IN (s."userAId", s."userBId")) AS cuenta_ajena,
    count(*) FILTER (WHERE c."userId" <> m."userId" OR (m."transferId" IS NULL AND c.type <> m.type)) AS categoria_incompatible,
    count(*) FILTER (WHERE m.amount <= 0) AS monto_invalido,
    count(*) FILTER (WHERE m."isReimbursement" AND m.type <> 'INCOME') AS reintegro_invalido,
    count(*) FILTER (WHERE m."transferId" IS NULL AND (
      (m."paymentType" = 'CREDITO' AND coalesce(a."accountType", s."accountType") IS DISTINCT FROM 'CREDIT')
      OR (coalesce(a."accountType", s."accountType") = 'CREDIT'
          AND (m.type <> 'EXPENSE' OR m."paymentType" IS DISTINCT FROM 'CREDITO'))
    )) AS credito_incompatible
  FROM "Transaction" m
  LEFT JOIN "Account" a ON a.id = m."accountId"
  LEFT JOIN "SharedAccount" s ON s.id = m."sharedAccountId"
  JOIN "Category" c ON c.id = m."categoryId"
), conciliacion AS (
  SELECT t.id,
    num_nonnulls(t."fromAccountId", t."fromSharedAccountId") <> 1
      OR num_nonnulls(t."toAccountId", t."toSharedAccountId") <> 1
      OR coalesce(t."fromAccountId" = t."toAccountId", false)
      OR coalesce(t."fromSharedAccountId" = t."toSharedAccountId", false)
      OR t.amount <= 0 AS extremos_invalidos,
    coalesce(a."accountType", s."accountType") = 'CREDIT' AS origen_credito,
    count(m.id) <> 2
      OR count(*) FILTER (WHERE m.type = 'EXPENSE'
        AND m."accountId" IS NOT DISTINCT FROM t."fromAccountId"
        AND m."sharedAccountId" IS NOT DISTINCT FROM t."fromSharedAccountId"
        AND m."userId" = t."initiatorId") <> 1
      OR count(*) FILTER (WHERE m.type = 'INCOME'
        AND m."accountId" IS NOT DISTINCT FROM t."toAccountId"
        AND m."sharedAccountId" IS NOT DISTINCT FROM t."toSharedAccountId"
        AND m."userId" = coalesce(dest."userId", t."initiatorId")) <> 1
      OR bool_or(m.amount <> t.amount OR m.date <> t.date OR m.currency <> t.currency) AS no_conciliada,
    bool_or(m.currency <> t.currency) AS moneda_cruzada
  FROM "Transfer" t
  LEFT JOIN "Transaction" m ON m."transferId" = t.id
  LEFT JOIN "Account" a ON a.id = t."fromAccountId"
  LEFT JOIN "SharedAccount" s ON s.id = t."fromSharedAccountId"
  LEFT JOIN "Account" dest ON dest.id = t."toAccountId"
  GROUP BY t.id, t."fromAccountId", t."fromSharedAccountId", t."toAccountId", t."toSharedAccountId", t.amount,
    a."accountType", s."accountType", dest."userId"
), transferencias AS (
  SELECT count(*) FILTER (WHERE extremos_invalidos) AS extremos,
    count(*) FILTER (WHERE origen_credito) AS tarjeta,
    count(*) FILTER (WHERE no_conciliada) AS descuadre,
    count(*) FILTER (WHERE moneda_cruzada) AS moneda
  FROM conciliacion
), resultados AS (
  SELECT o.*, count(*) OVER (PARTITION BY o."gainTransactionId") AS usos
  FROM "InvestmentOperation" o
), inversiones AS (
  SELECT
    count(*) FILTER (WHERE a."accountType" = 'CREDIT' OR a."userId" <> o."userId" OR b."userId" <> o."userId") AS vinculo,
    count(*) FILTER (WHERE m.currency <> b.currency) AS moneda,
    count(*) FILTER (WHERE
      (o.type = 'SELL' AND o."realizedGain" IS NULL)
      OR (o.type = 'BUY' AND o."realizedGain" IS NOT NULL)
      OR ((o.type = 'SELL' AND o."accountId" IS NOT NULL AND coalesce(o."realizedGain", 0) <> 0)
        <> (o."gainTransactionId" IS NOT NULL))
      OR (o."gainTransactionId" IS NOT NULL AND (
        m.id IS NULL OR o.usos > 1 OR m."userId" <> o."userId"
        OR m."accountId" IS DISTINCT FROM o."accountId" OR m."sharedAccountId" IS NOT NULL
        OR m."transferId" IS NOT NULL OR m.date <> o.date OR m.currency <> b.currency
        OR m.amount <> abs(o."realizedGain") OR (m.type = 'INCOME') <> (o."realizedGain" > 0)
      ))
    ) AS resultado
  FROM resultados o
  JOIN "InvestmentAsset" b ON b.id = o."assetId"
  LEFT JOIN "Account" a ON a.id = o."accountId"
  LEFT JOIN "Transaction" m ON m.id = o."gainTransactionId"
), divisas AS (
  SELECT e."usdAmount", e."arsAmount", e.rate, a."accountType"
  FROM "CurrencyExchange" e JOIN "Account" a ON a.id = e."accountId"
  UNION ALL
  SELECT e."usdAmount", e."arsAmount", e.rate, a."accountType"
  FROM "SharedAccountExchange" e JOIN "SharedAccount" a ON a.id = e."sharedAccountId"
), cambios AS (
  SELECT count(*) FILTER (WHERE rate <= 0 OR "usdAmount" = 0 OR "arsAmount" = 0
    OR "arsAmount" <> round("usdAmount" * rate, 2)) AS importe,
    count(*) FILTER (WHERE "accountType" = 'CREDIT') AS tarjeta
  FROM divisas
)
SELECT control, cantidad
FROM movimientos m CROSS JOIN transferencias t CROSS JOIN inversiones i CROSS JOIN cambios c
CROSS JOIN LATERAL (VALUES
  ('movimiento.doble_cuenta', m.doble_cuenta),
  ('movimiento.sin_cuenta', m.sin_cuenta),
  ('movimiento.cuenta_ajena', m.cuenta_ajena),
  ('movimiento.categoria_incompatible', m.categoria_incompatible),
  ('movimiento.monto_invalido', m.monto_invalido),
  ('movimiento.reintegro_invalido', m.reintegro_invalido),
  ('movimiento.credito_incompatible', m.credito_incompatible),
  ('transferencia.extremos_invalidos', t.extremos),
  ('transferencia.origen_credito', t.tarjeta),
  ('transferencia.no_conciliada', t.descuadre),
  ('transferencia.moneda_cruzada', t.moneda),
  ('inversion.vinculo_incompatible', i.vinculo),
  ('inversion.resultado_inconsistente', i.resultado),
  ('inversion.moneda_cruzada', i.moneda),
  ('cambio.importe_invalido', c.importe),
  ('cambio.cuenta_credito', c.tarjeta)
) AS auditoria(control, cantidad)
ORDER BY control;

COMMIT;
