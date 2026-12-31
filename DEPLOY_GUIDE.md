# Despliegue de FinTrack

Esta guía cubre la aplicación React, Express y PostgreSQL. Los dominios son los que figuran en la configuración del repositorio. Verificá el destino y los permisos antes de publicar.

## 1. Preparar la base y el entorno

1. Usá Node 22.12 o posterior y PostgreSQL 14 o posterior. Instalá las dependencias desde los archivos de bloqueo con `npm ci` en cada directorio.
2. Guardá `DATABASE_URL`, `DIRECT_URL` y `JWT_SECRET` en el gestor de secretos del proveedor. La primera URL se usa en la aplicación y la segunda para migraciones. Verificá TLS y que ambas apunten al mismo entorno y esquema.
3. Generá un secreto exclusivo para cada entorno en una terminal privada con `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. Definí `NODE_ENV=production`, `JWT_EXPIRES_IN=7d` y `FRONTEND_URL`. El proceso valida la duración, el puerto y el origen antes de escuchar conexiones.
4. Definí `FRONTEND_URL` con orígenes HTTPS exactos separados por comas, sin ruta ni barra final. El destino previsto en este repositorio es `https://financialtraker.vercel.app`. Verificá la cadena real de proxies antes de configurar `TRUST_PROXY_HOPS`. Un número incorrecto puede agrupar usuarios bajo el mismo límite de peticiones o confiar en una dirección de origen equivocada.
5. Restaurá una copia de seguridad en un entorno aislado. Seguí el [procedimiento de recuperación](docs/OPERATIONS.md) y ejecutá el [diagnóstico de integridad](docs/LEDGER_AUDIT.md) sobre la copia migrada. Investigá las alertas antes de modificar datos. Conservá una copia previa recuperable.

## 2. Verificar una instalación aislada

En `backend`, configurá las tres variables `DATABASE_URL`, `DIRECT_URL` y `TEST_DATABASE_URL` para la misma base de prueba local descartable. El nombre debe comenzar con `fintrack_integrity_test`. La integración crea y borra datos sintéticos.

```sh
npm ci
npx prisma generate
npx prisma validate
npx prisma migrate deploy
npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --exit-code
npm test
npm run test:integration
npm audit --audit-level=high
```

En `frontend`, ejecutá `npm ci`, `npm run build` y `npm audit --audit-level=high`. El comando opcional `npm run demo` genera un HTML local autónomo. Conservá ese archivo fuera de los recursos publicados. La aplicación web ya tiene su propia ruta `/demo`.

## 3. Publicar en orden

- **Backend.** Usá el directorio `backend`, compilá con `npm ci && npx prisma generate`, aplicá `npx prisma migrate deploy` e iniciá `node server.js`. El comando `npm start` incluye la migración. Evitá `seed`, `db push` y `migrate reset` en producción. Revisá región y plan de `backend/render.yaml`.
- **Frontend.** Publicá `frontend/dist` con fallback a `index.html`. La compilación de producción espera `/api` en el mismo origen. `frontend/vercel.json` reenvía ese prefijo a `https://financialtraker.onrender.com/api` y permite conexiones del navegador al mismo origen. Si cambiás de proveedor, actualizá el proxy antes de habilitar tráfico. `VITE_API_URL` solo se usa en desarrollo.
- **Sesiones.** El proxy debe transmitir las cookies, la cabecera `X-CSRF-Token` y los códigos HTTP originales. Evitá cachear respuestas de la API. La cookie de producción es Secure, HttpOnly y sin Domain. Cada cambio de sesión invalida la vista de las demás pestañas del mismo navegador.

## 4. Comprobar y revertir

Verificá que `/api/health` y `/api/ready` devuelvan HTTP 200. Probá ingreso, recarga, cambio de clave, cierre de sesión, movimientos, pago de tarjeta, permisos entre dos usuarios y exportaciones con cuentas ficticias autorizadas. Verificá los límites de tráfico y los registros sin guardar contraseñas, cookies ni movimientos.

El análisis externo requiere `GEMINI_API_KEY` y `GEMINI_MODEL` en el servidor. Confirmá el contacto de soporte para la recuperación manual antes de abrir el registro.

Conservá el artefacto anterior. Si la aplicación falla, detené las escrituras y verificá la compatibilidad del esquema antes de volver a una versión previa. Prisma no revierte migraciones automáticamente. Restaurar una copia puede perder cambios posteriores al respaldo y requiere una decisión operativa explícita.
