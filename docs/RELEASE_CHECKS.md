# Verificación de FinTrack

Se usaron Node.js 24.22.1, PostgreSQL 17.11 local y datos ficticios. Las instrucciones para repetir la instalación y las pruebas están en la [guía de despliegue](../DEPLOY_GUIDE.md).

| Área | Resultado observado |
| --- | --- |
| Instalación | Instalación limpia de ambos proyectos con `npm ci`. Se generaron el cliente Prisma, el sitio y el HTML autónomo. |
| Esquema | Se aplicaron las 8 migraciones en una base vacía. Prisma validó el esquema y no encontró diferencias. |
| Pruebas | Pasaron 87 pruebas unitarias y 40 de integración con PostgreSQL. Ninguna se omitió. |
| Dependencias | [Auditoría completa](DEPENDENCIES.md) sin alertas conocidas en ambos proyectos. |
| API local | En modo producción, `/api/health` y `/api/ready` respondieron HTTP 200. El proceso se cerró correctamente con SIGTERM. |
| Respaldo | Tras restaurar en otra base, coincidieron el recuento de 60 movimientos y la suma de control de importes. Los [16 controles SQL](LEDGER_AUDIT.md) dieron cero alertas. |
| Datos de ejemplo | La carga de datos rechazó el modo producción y una segunda ejecución local evitó duplicar la cuenta. |

## Pruebas de uso

Se probaron la demo autónoma y el sitio en Chromium, con ventanas de 320 a 1440 píxeles. Los recorridos incluyeron registro, cuentas, gastos, tarjetas, transferencias y reversión, inversiones, filtros por fecha y moneda, presupuestos, metas, cotización y exportaciones CSV, PDF y texto. Se revisaron los permisos entre usuarios, las invitaciones y el cierre de sesión en varias pestañas.

Al desvincular usuarios se revoca la consulta mutua de datos privados. Las cuentas que ya tienen dos titulares siguen disponibles para ambos.

## Antes de abrir el servicio

1. Ensayá las migraciones y la recuperación con una copia autorizada y aislada de los datos reales. Conciliá saldos por cuenta y moneda.
2. Verificá los secretos, TLS, orígenes, proxy, cookies y límites de tráfico del proveedor. Confirmá el canal de recuperación manual de contraseñas.
3. Probá con el volumen esperado de movimientos, dispositivos físicos y los demás navegadores admitidos. Verificá el servicio externo de IA si vas a habilitarlo.

La revisión local no cubrió datos reales, pruebas de carga sostenida ni el despliegue en los proveedores externos.
