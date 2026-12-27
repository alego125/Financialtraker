# Fórmulas financieras

## Criterio de imputación

| Concepto | Criterio previo observado | Criterio del motor |
|---|---|---|
| Ingreso real I | Algunos listados incluían reintegros | Entradas ordinarias y extraordinarias sin reintegros ni recuperación de capital |
| Gasto bruto G | Suma de egresos | Consumos del período, excluidos traslados internos y partidas patrimoniales identificadas |
| Reembolso R | Incluido en algunos balances y omitido en otras vistas | Entrada marcada expresamente, una sola vez |
| Gasto neto | No se distinguía | G − R |
| Ahorro y balance operativo | I − G o I + R − G según vista | I − (G − R) |
| Tasa | (I − G) / I o cero | 100 × (I + R − G) / I, nula si I = 0 |
| Volumen | Suma positiva presentada como total | Suma absoluta del detalle externo, identificada como volumen |
| Acumulado | Recorte de una ventana mayor | Suma de balances desde el primer mes seleccionado |
| Variación patrimonial | Sin serie unificada | Patrimonio de cierre menos el cierre precedente disponible |

La tasa del año se obtiene sobre los importes del año. La tasa media descriptiva usa solo meses completos calculables. Las tasas negativas se conservan. La alerta de base pequeña se activa si el ingreso positivo es inferior al 1 % del gasto bruto. Es un umbral de presentación.

El flujo de los movimientos registrados incluye recuperaciones de capital. En el flujo efectivo de Planificación se excluyen las compras, los ingresos y los reintegros en tarjetas de crédito y se deducen los pagos de tarjeta realizados. La compra se reconoce por su total financiado en la fecha de compra. Los pagos son transferencias. La deuda surge del libro de cuentas, nunca de sumar otra vez las cuotas pendientes.

## Promedios y precisión

El promedio calendario incluye ceros hasta el mes en curso. El activo incluye meses con al menos un movimiento de la moneda filtrada. El completo excluye meses recortados, abiertos o futuros. Las ventanas de 3, 6 y 12 exigen esa cantidad de meses completos. La mediana usa la serie calendario. Sin registros no se puede garantizar que la carga esté completa. La capacidad recurrente es ingreso marcado recurrente menos gasto neto. La cobertura es liquidez dividida por el promedio de gastos esenciales de meses completos.

El motor usa Decimal de 48 dígitos y redondeo al más cercano con empates alejados de cero (ROUND_HALF_UP). Los importes finales usan dos decimales. Las cuotas distribuyen los centavos restantes desde la primera. La conversión acumula precisión por clase económica y asigna la diferencia de importes redondeados consecutivos. Así tres importes equivalentes a un tercio suman 1,00. El CSV informa el ajuste de redondeo.

## Monedas, patrimonio y cartera

ARS por USD es la unidad de cotización. Se multiplica para pasar de USD a ARS y se divide en sentido inverso. Se prioriza el cambio efectivo, seguido de la fuente histórica elegida para ese día. Una ausencia genera un consolidado parcial. La valuación actual exige cotización del día. Compra de USD positiva, venta negativa. El cambio en pesos tiene signo opuesto.

Costo medio = costo disponible / unidades antes de vender. La compra incorpora la comisión. El resultado realizado es el precio de venta por cantidad menos comisión de venta y costo de las unidades vendidas. En una cuenta vinculada se registra solo la diferencia. El patrimonio personal suma saldos positivos y bienes externos, resta pasivos y agrega el resultado no realizado de posiciones cuyo capital ya está en la cuenta. Una posición sin cuenta agrega su costo más la variación. La tarjeta compartida se muestra íntegra en Resumen y aparte del neto personal. No sumar dos resúmenes personales para estimar patrimonio familiar.

## Precios y objetivos

IPC acumulado = producto de (1 + tasa mensual / 100) menos 1. Los importes constantes se dividen por el índice acumulado desde el inicio del primer mes mostrado. Falta de IPC interrumpe la serie real. El salario real usa los conceptos clasificados como salario.

La trayectoria del dólar es (cotización en el mes 12 / cotización base) elevada a 1/12 menos 1. Se prolonga hasta el objetivo. Los aumentos e inflación se componen desde el primer mes posterior al mes base cerrado. Las tasas por mes prevalecen sobre las generales. Los escenarios varían el aumento salarial. El rendimiento se aplica al saldo previo de meses completos. Los días no indicados se toman al cierre y se ajustan al último día válido. Solo se suman eventos hasta la fecha objetivo inclusive.

Objetivo efectivo = meta + costos + reserva. El faltante positivo se divide por el valor futuro de aportes unitarios disponibles hasta esa fecha. Se redondea hacia arriba al centavo. El mismo importe puede obtenerse con recorte o ingreso adicional. Los aportes se añaden al excedente del sueldo. La fecha de cumplimiento es el primer cierre que alcanza la meta dentro del horizonte.

## Metas de ahorro

Cada meta guarda el objetivo y lo ahorrado en su moneda original. Las metas sin moneda siguen en ARS. La segunda fila convierte ambos importes con la cotización de referencia guardada en Planificación. Para mostrar USD se divide por los pesos por dólar y para mostrar ARS se multiplica. La conversión se redondea a centavos y no modifica el porcentaje de avance. Sin cotización solo se muestra la moneda original.
