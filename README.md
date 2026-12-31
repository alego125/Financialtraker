# FinTrack

Seguimiento financiero con React, Express, Prisma y PostgreSQL. Requiere Node 22.12 o posterior y PostgreSQL 14 o posterior.

## Demo interactiva

Desde la pantalla de inicio de sesión, elegí **Explorar demo**. La ruta `/demo` usa movimientos ficticios en memoria. Permite probar el resumen en ARS y USD, cambiar de mes, crear, editar, eliminar o deshacer movimientos y exportar el mes y la moneda seleccionados en CSV. Recargar o salir descarta los cambios.

Para generar una copia autónoma, con las dependencias de `frontend` instaladas, ejecutá `npm run demo` en ese directorio. Abrí `dist/FinTrack-demo.html` en un navegador. Incluye el código, la fuente y la ilustración. No necesita servidor ni credenciales. Si también vas a compilar la aplicación, ejecutá primero `npm run build`, ya que Vite limpia `dist` al compilar.

## Lectura del resumen

El patrimonio incluye los saldos a favor de tarjetas por separado del efectivo. El resumen y las listas de cuentas usan el cierre del día de Buenos Aires para los saldos, las tarjetas personales y compartidas y las operaciones de inversión. Las transferencias programadas aparecen en la proyección de caja cuando corresponde. Cada cuenta de inversión aporta el saldo positivo que excede el costo de sus posiciones abiertas en la misma moneda. Si una posición histórica está asociada a una cuenta regular, se descuenta de su efectivo el capital que ya forma parte de la cartera, hasta el saldo positivo de esa cuenta. Las posiciones se valúan al precio de referencia, incluidas las que no tienen cuenta. Registrar una compra a crédito requiere una tarjeta y aumenta su deuda. El banco se debita al pagarla.

Los promedios mensuales del resumen cuentan todos los meses del intervalo, incluso los parciales o sin actividad. En rangos abiertos se usa el primer o último movimiento de cada moneda para completar la fecha que falta. El resumen y el detalle de cada exportación PDF o CSV del panel personal se calculan con las mismas filas.

El período seleccionado filtra los movimientos, los indicadores y la distribución de gastos. Al seleccionar un mes, el gráfico muestra tres o seis meses hasta el elegido y acumula desde el inicio del intervalo visible. La opción de año o rango usa las fechas seleccionadas. El balance de caja incluye reembolsos y el ahorro neto se calcula con ingresos menos gastos.

El selector ARS/USD cambia la moneda principal. En **Filtros → Moneda** podés restringir el informe y las transacciones a una sola moneda. En Transacciones, la consulta `GET /api/transactions?summary=true` devuelve en la primera página los totales de todos los movimientos filtrados, separados por moneda.

## Vínculos y cuentas compartidas

Aceptar una invitación habilita el acceso recíproco a saldos, movimientos y comentarios personales. Al desvincularse se revoca ese acceso. Las cuentas compartidas preexistentes conservan sus dos titulares. El total de cuentas del panel conjunto incluye una vez las cuentas que ambos comparten. Los informes de ingresos y gastos excluyen las transferencias internas.

## Arranque desde vacío

Crear una base PostgreSQL local vacía `fintrack`. Copiar `backend/.env.example` a `backend/.env` y completar ambas URLs y un JWT_SECRET aleatorio largo. Desde `backend`: ejecutar `npm ci`, `npx prisma generate`, `npx prisma migrate deploy` y `npm run dev`. En otra terminal, desde `frontend`: ejecutar `npm ci` y `npm run dev`. Abrir http://localhost:5173 y registrarse.

El seed opcional (`npm run seed` en backend) se limita a PostgreSQL local fuera de producción. Crea una cuenta con contraseña de ejemplo conocida y omite la carga si la cuenta ya existe. Usá una base descartable. No subas archivos .env.

## Verificación

Consultá los [resultados y límites de la revisión](docs/RELEASE_CHECKS.md).

Desde backend: `npm test` y `npx prisma validate`. Desde frontend: `npm run build`.

La integración requiere una base local descartable llamada por ejemplo `fintrack_integrity_test_local`. Definir TEST_DATABASE_URL, DATABASE_URL y DIRECT_URL con esa base, aplicar `npx prisma migrate deploy` desde backend y ejecutar `npm run test:integration`. La suite rechaza hosts remotos y nombres ajenos al prefijo de pruebas. No usar datos personales. CI reproduce estos pasos con PostgreSQL aislado.

## Configuración

En desarrollo, Vite usa el proxy local y admite `VITE_API_URL`. En producción se requiere un proxy en el mismo origen bajo `/api`. Las variables VITE_ son públicas. Consultá los archivos .env.example.

Las sesiones usan cookie HttpOnly y CSRF en escrituras. Producción requiere HTTPS; preferir frontend y API bajo el mismo sitio para evitar bloqueo de cookies de terceros. FRONTEND_URL debe listar orígenes exactos separados por comas. No usar comodines de previews.

La IA requiere GEMINI_API_KEY sólo en backend. Sin clave informa indisponibilidad. La recuperación automática por correo está desactivada; no se anuncia un envío operativo.

Los importes ARS y USD se informan por separado. Las exportaciones tabulares son CSV compatible con Excel; no se usa la dependencia xlsx sin parche de seguridad.

## Archivos activos

El backend arranca en `backend/server.js`, usa `backend/prisma/schema.prisma` y migraciones versionadas. El frontend usa `frontend/index.html` y `frontend/src/main.jsx`. Las copias prefijadas backend-* son referencias históricas, no entradas de despliegue; no se eliminaron copias de trabajo.

Ver [despliegue](DEPLOY_GUIDE.md), [auditoría de datos históricos](docs/LEDGER_AUDIT.md) y [operación y backups](docs/OPERATIONS.md).
