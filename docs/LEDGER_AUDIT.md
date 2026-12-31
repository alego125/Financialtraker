# Auditoría del historial financiero

[El diagnóstico SQL](../backend/prisma/audit-ledger.sql) devuelve 16 filas con el nombre de cada control y su recuento. La salida omite identificadores, nombres, importes y comentarios. La ejecución es manual, independiente de las migraciones y de solo lectura.

## Ejecución

Usá una copia aislada y actualizada con las migraciones vigentes en el esquema `public`. Configurá un servicio de libpq con permisos de lectura sobre las tablas del historial. Guardá la contraseña en el archivo de contraseñas de PostgreSQL. Desde la raíz del repositorio, reemplazá el nombre del servicio por el de la copia autorizada.

```sh
psql -X -v ON_ERROR_STOP=1 -d 'service=fintrack_restore_drill' -f backend/prisma/audit-ledger.sql
```

El script usa una instantánea consistente y recorre todo el historial visible, incluso los movimientos futuros. Limita la espera de bloqueos a 3 segundos y la consulta a 60 segundos. Un error o una interrupción dejan el diagnóstico incompleto. El código de salida cero indica que la consulta terminó, aunque haya hallazgos.

## Interpretación

Cada fila cuenta registros del tipo indicado por su prefijo. Un registro puede aparecer en varios controles. Evitá sumar los recuentos.

| Prefijo | Qué revisar |
| --- | --- |
| `movimiento` | Cuentas dobles, ausentes o ajenas, categoría de otro usuario o de tipo incorrecto, importes no positivos, reintegros cargados como gastos y pagos incompatibles con una tarjeta. Las dos partes de una transferencia pueden compartir categoría. |
| `transferencia` | Un origen y un destino distintos, sin tarjeta como origen. La conciliación exige un débito y una acreditación con cuentas, titulares, importe, fecha exacta y moneda acordes a la transferencia. Un cruce de moneda también cuenta como descuadre. |
| `inversion` | Cuenta o activo de otro usuario, tarjeta vinculada o resultado de venta incoherente. Una venta con cuenta y resultado distinto de cero exige un único movimiento vinculado con el signo, importe, fecha y moneda correctos. |
| `cambio` | Tarjetas, tasas no positivas, importes iguales a cero o diferencias entre los pesos registrados y el producto de dólares por cotización redondeado a dos decimales. Incluye cuentas personales y compartidas. |

## Alcance y seguimiento

Priorizá los movimientos con doble cuenta, las cuentas ajenas y las transferencias sin conciliar. Revisá cada hallazgo en un entorno autorizado antes de corregir datos. Algunos movimientos antiguos pueden carecer de cuenta o tipo de pago. Cambios posteriores en las categorías o cuentas y diferencias de hora también pueden producir alertas.

Los controles comparan las relaciones actuales. No reconstruyen permisos históricos, registros borrados, saldos diarios ni el costo promedio de las posiciones. Las restricciones de visibilidad del rol pueden limitar los resultados. Un informe sin alertas no garantiza que el historial esté completo. Registrá la fecha de la copia y conservá los recuentos con acceso restringido.
