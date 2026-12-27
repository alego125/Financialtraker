# Motor financiero de FinancialTracker

## Qué información usar

- **Resumen** muestra los flujos del filtro. La posición de la cabecera y el calendario de liquidez corresponden a la fecha actual. Incluyen información fuera del período seleccionado.
- **Salud financiera** permite elegir la moneda de consolidación y atribuir un reintegro al cobro o al gasto. Ese selector cambia el panel y su CSV con equivalencias. Los botones principales de exportación conservan el criterio de cobro y las monedas originales.
- **Transacciones** muestra el historial, la revisión de calidad y las cuotas. **Cuentas** registra pagos y conversiones. Una transferencia como medio de pago puede ser consumo. La marca contable de traslado interno es `transferId`.
- **Planificación** agrupa cotizaciones, IPC, valuaciones, simulaciones y presupuestos. Una valuación se actualiza repitiendo nombre, moneda y tipo. El valor cero cierra su participación desde esa fecha. No duplicar un bien ya reflejado en una cuenta.
- **Inversiones** mantiene la categoría del instrumento, operación y comisión. En un FCI la suscripción se carga como compra y el rescate como venta de cuotapartes. Para un plazo fijo se puede usar una unidad y el precio de rescate al vencimiento.

## Recorrido de una consulta

1. La sesión determina el titular. Las consultas de pareja requieren un vínculo aceptado. La consulta individual incluye los movimientos propios en cuentas compartidas. El saldo de la cuenta compartida incluye ambos titulares.
2. `reportFilters.js` acepta mes, año o rango, en ese orden. Los extremos civiles son inclusivos. Admite listas de cuentas o categorías separadas por comas. Los movimientos ordinarios excluyen transferencias por defecto.
3. `financeReport.js` clasifica cada componente con `economicParts`, agrega cada moneda por separado y construye la serie mensual del intervalo. `totalIncome` es ARS y `totalIncomeUSD` es USD. Los importes HTTP son valores finales. Las tasas indefinidas son nulas.
4. `GET /api/dashboard/snapshot` lee detalle y tipos de cambio en una transacción Repeatable Read. No pagina el detalle. Valida unicidad, cantidades, volumen, componentes, tasa y suma de balances. El CSV y PDF del tablero comprueban la versión del detalle antes de exportar. Si cambió, actualizar la vista.
5. `scope=partner` limita al socio autorizado y `partnerId` sin ese alcance combina ambos. `group=1` devuelve los movimientos agrupados para Calculadora. `basis=economic` atribuye el reintegro al mes del gasto, mantiene la fecha de cobro en `receivedAt` y usa esa fecha para el cambio. `target=USD` o `ARS` agrega una representación consolidada. La lista `missing` identifica exclusiones.
6. `GET /api/planning/health` distingue capital, liquidez, deuda, cuotas y flujos. `GET /api/planning/budgets` usa tipos históricos salvo elección explícita de referencia fija. `POST /api/planning/entries` agrega registros privados. `POST /api/planning/simulate` proyecta sin guardar.

## Contratos y límites

Las escrituras contables usan el cliente de la transacción serializable y reintentos por conflicto. Los avisos durante el alta revierten la operación hasta que se confirma. El historial de revisiones y parámetros se consulta por usuario. Los nuevos campos son opcionales y no hay una tarea de reclasificación.

Análisis expone el resultado operativo en `net` y el saldo de cuentas en `accountBalance` y su alias histórico `balance`, con el mismo sufijo USD. El balance operativo de Resumen equivale a `net` en Análisis. Se conserva el CSV histórico opcional para los consumidores del archivo mixto. El informe patrimonial independiente, la IA y algunas vistas de pareja mantienen consultas auxiliares separadas.

La lectura completa de movimientos consume memoria proporcional al período. La búsqueda de duplicados puede costar más para muchos importes idénticos el mismo día. Health reconstruye posiciones por mes al costo. Antes de operar con historiales extensos hay que medir estas rutas con datos representativos.
