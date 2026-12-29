# FinancialTracker · Uso diario en la web

## Primeros pasos

1. En **Inicio**, elegí **+ Gasto** o **+ Ingreso**. Revisá importe, fecha, categoría y cuenta. En **Agregar detalles** podés cambiar la forma de pago, agregar un comentario o indicar cuotas. Los ingresos en una tarjeta de crédito reducen la deuda o dejan saldo a favor.
2. El botón **+** también abre transferencias, inversiones, cambio de moneda, pago de tarjeta y reembolsos. Cada operación se revisa antes de guardarla. Para pagar una tarjeta desde otra cuenta, usá **Pagar tarjeta**.
3. En **Movimientos → Acciones**, elegí **Duplicar**, **Guardar favorito** o **Recordar cada mes** para movimientos compatibles. El recordatorio aparece en la app y requiere confirmación. Si el día elegido supera la duración del mes, se usa el último día. El favorito carga el movimiento original con la fecha de hoy, sin copiar cuotas ni cotización.
4. Para corregir una carga reciente, **Deshacer** permite eliminarla durante diez segundos, con confirmación. Después podés usar las acciones de la fila.
5. En **Inicio → Período y filtros** elegí un intervalo y guardalo si querés repetir la consulta. Los filtros guardados conservan las fechas seleccionadas. El patrimonio muestra la posición actual. Los indicadores y movimientos corresponden al período seleccionado.

## Planificación y avisos

- **Metas** admite ARS y USD. Con aportes manuales, **Registrar aporte** solo modifica el avance de la meta. No crea un movimiento bancario.
- Al vincular una cuenta propia de tipo regular se toma su saldo positivo a la fecha en la moneda de la meta. Los aportes manuales quedan separados y vuelven a usarse si desvinculás la cuenta. Cada combinación de cuenta y moneda puede financiar una sola meta. La vinculación no reserva fondos ni los suma de nuevo al patrimonio.
- **Simular meta** copia nombre, importe objetivo, capital inicial, fecha y moneda al simulador. Revisá el mes base antes de comparar escenarios.
- **Cuotas** usa el calendario de las compras registradas y su cantidad de cuotas pagadas. La campana muestra vencimientos pendientes hasta dentro de siete días, metas alcanzadas, presupuestos desde el 90 % y recordatorios. Al abrirla se revisan posibles duplicados. En Inicio también avisa si baja el ahorro frente al período anterior o si se proyecta saldo negativo.
- Las vistas personales, de otra persona y conjuntas dependen de los vínculos autorizados. El selector permite cambiar el resumen y el origen de Análisis y Calculadora. La planificación es personal.

## Preferencias y privacidad

Desde **Personalizar** activá el modo avanzado para ver indicadores detallados y gráficos. El ícono del ojo difumina importes en la vista principal. Los formularios de carga y archivos exportados siguen mostrando los valores.

Los favoritos, recordatorios, filtros y preferencias se guardan por usuario en el navegador de este dispositivo. Al borrar los datos del sitio se pierden. Los movimientos, presupuestos y metas se guardan en el servidor.

**Leer ticket** descarga el lector de texto en español la primera vez que lo usás. El procesamiento de la imagen se realiza en el dispositivo. **Dictar** requiere un navegador compatible y autorización. El navegador puede enviar el audio a su proveedor. Revisá los datos propuestos antes de aplicarlos y guardar.

## Notas de implementación

La web requiere la versión de la API que incluye `GET /api/planning/daily`. La vinculación utiliza el campo opcional `accountId` del JSON de metas. No requiere migración de esquema. Las versiones de otros clientes que reescriban metas deben conservar este campo.

Para probar la lectura de tickets con la prueba de interfaz local, definí `TEST_RECEIPT` con la ruta a una imagen de prueba que diga «TOTAL $ 1.234,56». El análisis de texto y las reglas de recordatorios se prueban con `node --test frontend/test/capture.test.js`.
