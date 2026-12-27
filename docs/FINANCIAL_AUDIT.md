# Auditoría financiera de FinancialTracker

Rama local `audit/financial-engine` sobre `1fd06f6`. Dictamen de aceptación parcial. Las pruebas se hicieron con PostgreSQL local y datos sintéticos. No se modificaron datos reales ni se publicó la aplicación. No se certifica la clasificación de operaciones históricas.

## Hallazgos y decisiones

Se revisaron el esquema Prisma y las rutas Express de movimientos, cuentas, pareja, inversiones, análisis y tablero, sus consumidores React y los generadores CSV y PDF. La revisión distingue los errores aritméticos de las diferencias entre caja, consumo y patrimonio.

| Hallazgo y causa | Gravedad y efecto | Cambio y límite |
|---|---|---|
| Reintegros incluidos en ingresos o ausentes del resultado según el consumidor | Alta. Distorsión de ingresos, ahorro y comparaciones | Separación por componente y vínculo opcional al gasto. El criterio económico requiere vínculo |
| Tasa sobre gasto bruto, base nula representada como cero y agregación de porcentajes | Alta. Ahorro sesgado y meses sin ingreso interpretados como equilibrio | Tasa sobre totales netos, nula sin ingreso y alerta de base pequeña |
| Filtros y ventanas reconstruidos en distintas vistas | Alta. Arrastre de meses ajenos y denominador ambiguo | Intervalo común, acumulado desde el inicio y series calendario, activa y completa |
| Exportación a partir de consultas separadas y detalle limitado | Alta. Una edición entre lecturas o un corte de filas impide reproducir un total | Lectura completa y consistente, validación y control de versión en Resumen |
| Diferentes significados de total en Calculadora y saldo en Análisis | Media. Confusión entre volumen, flujo y fondos disponibles | Etiquetas explícitas. Análisis conserva balance como saldo y usa net como resultado |
| Conversión con una referencia única y redondeo por línea | Alta. Valor histórico incorrecto y centavos sin conciliar | Cambio efectivo o histórico, faltantes visibles y distribución del residuo |
| Riesgo de tratar capital y pagos de deuda como actividad ordinaria | Alta. Doble gasto o renta ficticia | Separación de transferencias, pago y consumo, capital y resultado. Depende de los metadatos de origen |
| Comisiones de inversión ausentes del costo | Alta. Ganancia sobreestimada | Costo medio con comisión de compra y venta neta de comisión |
| Falta de controles ante coincidencias y medios incompatibles | Media. Posibles duplicados o clasificación incorrecta | Advertencias revisables. Sin eliminación automática |
| Ausencia de calendario detallado, IPC y escenarios con fechas | Media. Previsiones incompletas | Cuotas, índices manuales y simulador. Requieren actualización y verificación del usuario |

Consultar [fórmulas anteriores y nuevas](FINANCIAL_FORMULAS.md), [arquitectura y contratos](FINANCIAL_ENGINE.md), [reglas de revisión](DATA_QUALITY.md) y [migraciones, despliegue y retorno](MIGRATION_GUIDE.md).

## Evidencia de ejecución

- Prisma validó el esquema. La diferencia entre esquema y base migrada fue vacía. Dos migraciones aditivas aplicadas en pruebas. En una segunda base se verificó la igualdad de los campos originales de una fila del 29 de febrero antes y después de los SQL y tras revertir la transacción.
- Node ejecutó 83 pruebas unitarias y 29 de integración, todas aprobadas, sin omisiones. Incluyen aislamiento, concurrencia, reversión ante fallos, edición, eliminación, pagos, ventas, conversiones y permisos. Con 511 egresos de 0,01 se recuperaron 511 filas, resultado −5,11 y gasto agrupado 5,11.
- Ingreso en tarjeta de crédito. Un gasto de 40 y un ingreso de 25 dejaron una deuda de 15. Editar el ingreso a 50 dejó 10 a favor. Eliminarlo restauró la deuda de 40. El ingreso en tarjeta no incrementó la caja efectiva.
- Vite compiló el frontend. Chromium en es-AR y zona de Buenos Aires recorrió Resumen, Análisis, Transacciones, Planificación y Calculadora a 390 y 1366 píxeles, con tema claro y oscuro respectivamente. Sin desborde horizontal ni errores capturados. Se abrió la revisión de calidad y se compararon escenarios.
- Caso sintético de exportación en escritorio con ingreso 1.550, gasto 150 y reintegro 60. El detalle CSV suma 1.460 y el resumen arroja gasto neto 90. Resumen y PDF muestran 1.460. El CSV de indicadores y el PDF muestran 94,19 % y tasa USD no calculable. La prueba comprueba presencia de valores en el PDF, no todas sus celdas.
- Fuera del repositorio se reprodujeron los agregados de referencia en el motor y las doce combinaciones de proyección de las dos fechas, con tolerancia de 0,50 USD. Los datos privados no forman parte de los archivos de prueba.

## Estado por apartado del encargo

Verificado se refiere a la evidencia indicada. Implementado identifica código o documentación sin verificación integral. Las brechas se consideran pendientes incluso cuando existe una prueba parcial.

| Apartado | Estado | Alcance y trabajo restante |
|---|---|---|
| 1. Revisión inicial | Verificado | Arquitectura, persistencia y consumidores identificados |
| 2. Compatibilidad y seguridad | Parcialmente implementado | Rama independiente y pruebas locales. Falta regresión exhaustiva de clientes y pareja |
| 3. Motor central | Parcialmente implementado | Motor compartido en flujos principales. Quedan cálculos auxiliares de IA, informe y pareja |
| 4. Reintegros | Parcialmente implementado | Cobro, imputación al gasto, tarjeta, límites y concurrencia probados. Extender criterio económico a todas las salidas |
| 5. Ahorro | Verificado | Motor con base cero, pequeña, resultado negativo y tasa anual ponderada |
| 6. Monedas | Parcialmente implementado | Separación, compra, venta, histórico, residuo y faltantes probados. Falta cobertura de todas las vistas consolidadas |
| 7. Filtros | Parcialmente implementado | Intervalos y listas de cuentas y categorías. Falta matriz completa por gráfico y usuario |
| 8. Acumulados | Parcialmente implementado | Reinicio del acumulado probado. Falta comprobar interacción de cada gráfico |
| 9. Promedios | Parcialmente implementado | Pruebas con 10 meses activos y 12 calendario, ventanas y bisiesto. Revisar etiquetas en vistas secundarias |
| 10. Calculadora | Parcialmente implementado | Agrupación y totales separados. Falta conciliación visual de todas las combinaciones |
| 11. Exportaciones | Parcialmente implementado | Resumen probado. El informe patrimonial independiente conserva consultas separadas |
| 12. Clasificación | Parcialmente implementado | División de depósitos y conceptos. Las sugerencias dependen de reglas y confirmación |
| 13. Duplicados | Parcialmente implementado | Historial y revisión manual. No hay restauración general de eliminaciones |
| 14. Cuentas | Parcialmente implementado | Control de tarjeta y advertencias. Una cuenta regular no distingue todos los instrumentos |
| 15. Cuotas | Parcialmente implementado | Prorrateo y vencimientos. Asignación de pagos, cancelaciones y devoluciones al calendario manual |
| 16. Inversiones | Parcialmente implementado | Capital, ganancia, comisión y tipo de instrumento. Falta conciliación bancaria automática y precios históricos |
| 17. Patrimonio | Parcialmente implementado | Posición personal y valuaciones manuales. Falta consolidación familiar que elimine todas las partidas compartidas |
| 18. Salud | Parcialmente implementado | Tablero e indicadores. Faltan comparación y acceso al detalle en cada indicador |
| 19. Inflación | Parcialmente implementado | IPC compuesto manual con cortes por faltantes. Las hipótesis del simulador se cargan por separado |
| 20. Objetivos | Parcialmente implementado | Simulaciones, eventos y escenarios guardados. No hay reserva exclusiva de capital entre objetivos |
| 21. Fechas | Parcialmente implementado | Rangos civiles y fin de mes probados. Pendiente revisión de todos los selectores y zonas del navegador |
| 22. Referencia financiera | Parcialmente implementado | Motor conciliado. Pendiente repetir el mismo agregado en cada consumidor |
| 23. Referencia de proyección | Verificado | Doce comparaciones en el motor dentro de tolerancia |
| 24. Pruebas | Parcialmente implementado | Suites y navegador aprobados. Faltan combinaciones de dispositivos y recorridos familiares |
| 25. Aceptación | Parcialmente implementado | Ver cuadro siguiente |
| 26. Etapas y commits | Implementado | Cambios separados en la rama local. Validación limitada al entorno descrito |
| 27. Entregables | Implementado | Cinco documentos, código, pruebas e inventario |

## Criterios de aceptación

| Nº | Criterio | Estado | Evidencia o límite |
|---|---|---|---|
| 1 | Indicadores equivalentes | Parcialmente implementado | Resumen y Análisis conciliados en la muestra. Faltan rutas auxiliares |
| 2 | CSV, PDF y tablero | Verificado | Caso principal de tres movimientos en ARS y base nula USD |
| 3 | Filtros de gráficos | Parcialmente implementado | Falta cobertura combinatoria |
| 4 | Reintegros | Parcialmente implementado | Criterio alternativo limitado al panel |
| 5 | Sin doble cómputo | Parcialmente implementado | Casos contables probados. Persisten riesgos de carga manual |
| 6 | Denominadores | Parcialmente implementado | Motor probado. Pendiente revisión visual completa |
| 7 | Trazabilidad de moneda | Parcialmente implementado | Detalle de conversión disponible en consolidación |
| 8 | Objetivos completos | Parcialmente implementado | Pendiente distribución de capital entre planes |
| 9 | Conservación histórica | Verificado | Ensayo local sobre registro previo, sin inspección de datos reales |
| 10 | Compilación | Verificado | Vite y validación Prisma |
| 11 | Pruebas automatizadas | Verificado | 112 pruebas y recorrido Chromium |
| 12 | Identidad y funcionalidad | Parcialmente implementado | Dos anchos y cinco pantallas. Pendientes otros navegadores |
| 13 | Documentación | Implementado | Guías enlazadas e inventario |

## Riesgos antes de una publicación

Queda pendiente comprobar la conciliación familiar, el informe independiente y los recorridos de edición sobre una copia anonimizada representativa. Medir memoria y latencia de exportaciones extensas y coincidencias masivas. Ensayar retorno con escrituras posteriores a la migración. La autorización de producción queda fuera de esta auditoría.

## Inventario respecto de 1fd06f6

A indica archivo nuevo y M indica archivo modificado.

```text
A	backend/prisma/migrations/20261224000000_financial_metadata/migration.sql
A	backend/prisma/migrations/20261226000000_investment_costs/migration.sql
M	backend/prisma/schema.prisma
M	backend/src/controllers/accounts.controller.js
M	backend/src/controllers/analysis.controller.js
M	backend/src/controllers/dashboard.controller.js
M	backend/src/controllers/investment.controller.js
M	backend/src/controllers/partnership.controller.js
M	backend/src/controllers/sharedAccounts.controller.js
M	backend/src/controllers/transactions.controller.js
M	backend/src/routes/accounts.js
M	backend/src/routes/dashboard.js
A	backend/src/routes/insights.js
M	backend/src/routes/planning.js
A	backend/src/routes/quality.js
M	backend/src/routes/sharedAccounts.js
M	backend/src/routes/transactions.js
M	backend/src/utils/balanceChanges.js
M	backend/src/utils/balances.js
A	backend/src/utils/budgets.js
M	backend/src/utils/exchangeRules.js
M	backend/src/utils/financeReport.js
A	backend/src/utils/health.js
M	backend/src/utils/investmentMath.js
A	backend/src/utils/projection.js
A	backend/src/utils/quality.js
M	backend/src/utils/reportFilters.js
A	backend/src/utils/snapshot.js
M	backend/src/utils/transactionRules.js
A	backend/test/engine.test.cjs
M	backend/test/postgres.integration.cjs
M	frontend/src/components/charts/DashboardPosition.jsx
M	frontend/src/components/charts/OverviewCharts.jsx
M	frontend/src/components/ui/AIAnalysisPanel.jsx
A	frontend/src/components/ui/Classification.jsx
M	frontend/src/components/ui/DashboardFilters.jsx
M	frontend/src/components/ui/FinanceExportPanel.jsx
A	frontend/src/components/ui/Health.jsx
A	frontend/src/components/ui/Indicators.jsx
A	frontend/src/components/ui/Quality.jsx
M	frontend/src/components/ui/SharedFinanceExportPanel.jsx
A	frontend/src/components/ui/Simulator.jsx
M	frontend/src/components/ui/TransactionModal.jsx
M	frontend/src/components/ui/TransactionTable.jsx
A	frontend/src/hooks/useYears.js
M	frontend/src/pages/AccountsPage.jsx
M	frontend/src/pages/AnalysisPage.jsx
M	frontend/src/pages/CalculatorPage.jsx
M	frontend/src/pages/DashboardPage.jsx
M	frontend/src/pages/InvestmentsPage.jsx
M	frontend/src/pages/PartnerViewPage.jsx
M	frontend/src/pages/PlanningPage.jsx
M	frontend/src/pages/ReportPage.jsx
M	frontend/src/pages/SharedDashboardPage.jsx
M	frontend/src/pages/TransactionsPage.jsx
M	frontend/src/utils/excelExport.js
M	frontend/src/utils/exportSummary.js
M	frontend/src/utils/format.js
M	frontend/src/utils/pdfExport.js
A	frontend/src/utils/reportSnapshot.js
A	frontend/test/financial_ui.py
A	docs/DATA_QUALITY.md
A	docs/FINANCIAL_AUDIT.md
A	docs/FINANCIAL_ENGINE.md
A	docs/FINANCIAL_FORMULAS.md
A	docs/MIGRATION_GUIDE.md
```
