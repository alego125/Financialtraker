# Calidad de datos

En Transacciones, abrir **Calidad de datos y calendario de cuotas**. La revisión compara únicamente registros propios. Mantener una advertencia abierta no altera saldos. Confirmar, descartar, vincular para revisión y marcar duplicado registran decisiones. Un duplicado marcado sigue contando hasta una intervención contable explícita. Reabrir recupera la advertencia si aún se cumple la regla.

## Qué se comprueba

- Coincidencias por fecha, importe, tipo y combinación de cuenta, categoría y medio, o palabras comunes de cuatro o más caracteres. Una moneda distinta genera un aviso específico. Se compara también el origen si existe.
- Categoría incompatible, supermercado en alquiler, tarjeta y débito, campos incompletos, egresos con texto que sugiere inversión, cambio, transferencia propia o pago de tarjeta, y posibles rescates o reintegros.
- Importes mayores a diez veces la mediana o menores a una décima, por categoría, moneda y tipo con al menos tres registros. Una categoría de gastos presente los tres meses anteriores y ausente el último mes cerrado se marca para revisión.

Estas reglas son heurísticas. Una transferencia como medio de pago no basta para excluir un consumo. No se deduce la naturaleza de un regalo o premio. Las cuentas regulares no distinguen automáticamente efectivo, banco y billetera.

## Correcciones y trazabilidad

1. Comparar fechas, monedas y comentarios. Si la operación es válida, confirmarla. Si requiere cambios, editar y guardar. La revisión guarda el antes y después de las ediciones de transacciones ordinarias.
2. Para deshacer una edición, abrir el historial y elegir **Revisar y restaurar**. Comparar el formulario con la versión vigente antes de guardar. Se vuelven a validar cuenta, importe, titularidad y fondos. Una eliminación no se recupera desde ese historial.
3. Para un ingreso genuino en tarjeta, elegí Ingreso y la cuenta de crédito. El importe reduce la deuda y el excedente queda a favor en esa moneda. Si el dinero sale de otra cuenta propia, usá Pagar Tarjeta para evitar sumar un ingreso ficticio. Para un reintegro, elegir ingreso y activar la marca de reembolso. Seleccionar el gasto original si está disponible. El vínculo contable es distinto de una asociación para revisión. Exige mismo titular y moneda, cobro desde la compra y suma de reintegros dentro del gasto. En tarjeta se exige vincular el reintegro con un gasto del mismo instrumento. Los reintegros históricos sin vínculo conservan el período de cobro.
4. Los conceptos deben sumar exactamente el depósito. Para la venta de un bien, registrar por separado recuperación y eventual ganancia, y actualizar su valuación externa a cero en Planificación. El sistema no sincroniza esas dos acciones.
5. En cuotas, el importe incluye intereses y otros costos. Registrar el pago en Cuentas y actualizar la cantidad pagada en la compra. No crear otro gasto. El calendario es manual. Ante devolución, cambio de condiciones o cancelación anticipada hay que contrastarlo con el resumen del emisor. La deuda contabilizada se calcula desde el libro.

Las rutas autenticadas son `/api/transactions/quality` y `/api/transactions/quality/options`. El historial no es un registro inmutable de todas las operaciones bancarias. Los permisos de consulta de pareja se mantienen separados de la edición individual.
