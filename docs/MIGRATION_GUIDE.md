# Migración y retorno a la versión anterior

Esta guía describe una operación futura. El ensayo se hizo en PostgreSQL local. No hay autorización de despliegue. Atención a `npm start` del backend, que ejecuta automáticamente `prisma migrate deploy` antes de iniciar Express.

## Cambios en orden de aplicación

1. `20261224000000_financial_metadata` añade a Transaction los campos opcionales meta (JSONB) y originalId (referencia indexada con borrado restringido). Crea FinanceEntry con índice por usuario, tipo y clave, y borrado en cascada al eliminar al usuario.
2. `20261226000000_investment_costs` añade fee decimal (12,2) e instrument de texto, ambos opcionales en InvestmentOperation. Una comisión ausente se computa como cero.

No hay conversión masiva de filas ni reclasificación. Las restricciones pueden requerir bloqueos de tablas. Medir su duración en una copia representativa. Conservar los archivos SQL originales para mantener sus sumas de control.

## Ensayo y comprobaciones

En un entorno aislado instalar con npm ci en backend y frontend. Usar Node 24, Prisma 5.22 y PostgreSQL 17 como referencia. Configurar DATABASE_URL, DIRECT_URL y TEST_DATABASE_URL para la misma base local descartable llamada fintrack_integrity_test_audit. Verificar host y nombre sin imprimir secretos. Usar una clave JWT exclusiva de pruebas. Desde backend ejecutar en orden y detenerse ante fallos.

```sh
npx prisma validate
npx prisma generate
npx prisma migrate status
# En una base nueva se esperan migraciones pendientes
npx prisma migrate deploy
npx prisma migrate status
npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --exit-code
npm test
npm run test:integration
cd ../frontend
npm run build
```

Para verificar la interfaz, usar una instancia local aislada que sirva el frontend y /api con el mismo origen. Instalar Playwright para Python, Chromium y pdftotext de Poppler. Desde frontend ejecutar `FINTRACK_LOCAL_TEST=yes FINTRACK_PORT=5173 python test/financial_ui.py` ajustando el puerto. Crea un usuario de prueba y movimientos. No apuntar a servicios reales.

Para repetir el ensayo de conservación, partir de las ocho migraciones anteriores con un movimiento ya guardado. Capturar la fila como JSON, aplicar ambos SQL dentro de una transacción en la copia y comparar excluyendo únicamente meta y originalId. Ejecutar ROLLBACK y comprobar la fila y el esquema anteriores. Este ensayo verificó la reversión antes de confirmar la transacción. No revierte migraciones ya confirmadas por Prisma.

## Despliegue sujeto a autorización

1. Revisar la rama, los consumidores de la API y las migraciones pendientes. Si aparecen otras diferencias, investigarlas antes de seguir. Detener escrituras y procesos programados. Guardar versiones y una copia cifrada con pg_dump en formato personalizado. Verificar su restauración en una base separada.
2. Comparar recuentos y saldos por usuario, cuenta y moneda en la copia. Guardar comprobantes bajo control de acceso. No copiar registros al repositorio.
3. Generar el cliente Prisma de la versión nueva. Aplicar migrate deploy una única vez desde un proceso coordinado y comprobar status y diff. Publicar backend y luego frontend. Evitar instancias de versiones distintas escribiendo simultáneamente.
4. Comprobar autenticación, aislamiento, saldos de apertura y cierre, reintegros, cartera, cuotas y exportaciones. Comparar los campos anteriores de las filas y los saldos con los comprobantes previos. Reabrir escrituras solo si se explican las diferencias de presentación y los registros se preservan.

## Retorno seguro

Ante divergencias, detener escrituras, conservar registros del incidente y hacer otra copia. Antes de confirmar un ensayo transaccional se puede ejecutar ROLLBACK. Tras confirmar las migraciones, conservar las columnas opcionales y la tabla adicional. Probar los artefactos previos de frontend y backend (base de esta rama 1fd06f6) en una copia con su cliente Prisma correspondiente. Evitar el arranque que aplica migraciones. Comprobar saldos antes de restituir servicio.

Si ya existen comisiones, ventas de moneda, vínculos o conceptos nuevos, la versión anterior puede ignorarlos o recalcular mal. Mantener solo lectura y priorizar una corrección hacia adelante. Si se requiere el esquema previo, restaurar la copia en otra base, conciliar todas las escrituras posteriores y validar antes de redirigir tráfico con autorización. Nunca sobrescribir la fuente ni eliminar metadatos para deshacer el cambio. El retorno tras escrituras reales queda pendiente de ensayo.
