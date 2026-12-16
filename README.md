# FinTrack

FinTrack es una aplicación web en español para administrar finanzas personales y en pareja. Permite registrar movimientos en pesos argentinos (ARS) y dólares estadounidenses (USD), conciliar saldos, seguir inversiones y planificar gastos y metas de ahorro.

[Abrir FinTrack](https://financialtraker.vercel.app/) · [Instalación local](#instalación-local) · [API e integraciones](#api-e-integraciones) · [Pruebas](#pruebas) · [Despliegue](#despliegue)

> Esta guía corresponde a la aplicación React y Express de `frontend/` y `backend/`. [Pulso Finanzas](pulso/README.md) es un proyecto independiente con FastAPI y SQLite. Tiene su propia instalación y base de datos.

## Primeros pasos

1. [Creá un usuario](https://financialtraker.vercel.app/register). FinTrack genera categorías iniciales de ingresos y gastos.
2. En **Cuentas**, cargá cada cuenta con sus saldos iniciales en ARS y USD. Si ya incorporaste un importe al saldo inicial, evitá registrarlo también como ingreso.
3. Registrá un movimiento desde **Transacciones** o desde el detalle de una cuenta. Elegí el tipo, la moneda, el importe, la categoría y la fecha.
4. Usá **Transferencias** para mover fondos entre cuentas y **Pagar tarjeta** para cancelar deuda. Así evitás contar dos veces el mismo gasto.
5. Compará los saldos con tus extractos. En **Calculadora**, elegí un período y una categoría para comprobar qué movimientos componen el total.
6. Si administrás gastos en pareja, revisá [qué se comparte](#finanzas-en-pareja) antes de enviar o aceptar una invitación.

## Guía de pantallas

Las rutas son relativas a la [aplicación publicada](https://financialtraker.vercel.app/). Las pantallas financieras requieren iniciar sesión.

| Pantalla | Ruta | Qué podés hacer |
| --- | --- | --- |
| Resumen | `/` | Consultar saldos, deuda, ingresos, gastos, reintegros, ahorro y gráficos del período. |
| Transacciones | `/transactions` | Crear, editar y borrar movimientos. Buscar por comentario y filtrar por fecha, cuenta, tipo, categoría y medio de pago. |
| Cuentas | `/accounts` | Administrar cuentas, ver la cronología, registrar movimientos, transferir, pagar tarjetas y comprar USD. |
| Categorías | `/categories` | Organizar ingresos y gastos por nombre y color, consultar el uso y administrar el catálogo compartido. |
| Inversiones | `/investments` | Administrar activos, precios de referencia, compras y ventas. Filtrar operaciones por fecha, activo, cuenta y tipo. |
| Tablero de inversiones | `/investments/dashboard` | Consultar posiciones por activo y cuenta, cantidades, costo promedio, valuación y resultados. |
| Análisis | `/analysis` | Comparar meses, explorar gastos por categoría y revisar la evolución de saldos. Filtrar por persona, período, cuenta, categoría y moneda. |
| Planificación | `/planning` | Definir presupuestos mensuales por categoría, cotización y metas con monto ahorrado y fecha objetivo. |
| Calculadora | `/calculator` | Sumar movimientos entre dos fechas, buscar comentarios y desplegar el detalle por categoría y persona. |
| Informe PDF | `/reports` | Preparar un informe del período con indicadores financieros e inversiones. |
| Vínculos | `/partnerships` | Invitar por correo electrónico, aceptar o rechazar solicitudes y desvincularse. |
| Solo sus finanzas | `/partner/:partnerId` | Consultar los indicadores y movimientos de la persona vinculada. |
| Panel conjunto | `/shared/:partnerId` | Comparar los dos perfiles, revisar las cuentas compartidas y consultar resultados combinados. |
| Perfil | `/profile` | Actualizar los datos personales y cambiar la contraseña. |

En las vistas con exportación, los documentos PDF sirven para presentar resultados y los archivos CSV se pueden abrir en Excel. Los CSV conservan datos financieros sensibles. Guardalos en una ubicación privada.

### Uso en el teléfono

La web admite tema claro y oscuro y se puede instalar como PWA. En Android, abrí la app en Chrome y elegí **Instalar aplicación** o **Agregar a la pantalla principal**. En iOS, usá **Compartir → Agregar a inicio** en Safari.

El [manifiesto](frontend/public/manifest.webmanifest) configura los íconos y la apertura en ventana independiente. El [service worker](frontend/public/sw.js) se registra en producción y guarda una página de aviso para cuando falla la conexión. **Consultar y modificar datos requiere conexión.** La PWA y una aplicación nativa en Flutter son clientes distintos.

## Cómo interpretar los importes

### Saldos, flujo y deuda

- **Saldo de una cuenta.** Se parte del saldo inicial de cada moneda, se suman los ingresos, se restan los egresos y se aplican las compras de USD. Los movimientos de transferencias afectan a las cuentas de origen y destino.
- **Resultado del período.** En los indicadores del resumen se calcula como ingresos más reintegros menos gastos. Puede diferir del saldo actual porque el saldo incluye el importe inicial y movimientos de otras fechas.
- **Tasa de ahorro del resumen.** Se calcula como `(ingresos − gastos) / ingresos × 100`. Los reintegros se informan aparte. Si los ingresos son cero, se muestra 0 %.
- **Deuda.** Un saldo negativo de tarjeta representa deuda pendiente. Las cuentas de crédito admiten saldos negativos. Las operaciones que reducen fondos de cuentas regulares o de inversión se validan por cuenta y moneda.
- **Monedas.** Los importes de ARS y USD se muestran por separado. Una compra de USD descuenta pesos y acredita dólares. La cotización editable de Planificación convierte gastos en USD para compararlos con límites en ARS. Si falta la cotización, quedan pendientes de conversión.

**Ejemplo de tarjeta.** Si tenés $100.000 en el banco y pagás una compra de $30.000 con una tarjeta sin deuda previa, el banco sigue con $100.000 y la tarjeta queda en −$30.000. Al pagarla desde el banco, quedan $70.000 en el banco y $0 en la tarjeta. El gasto del período sigue siendo $30.000.

### Inversiones

El catálogo identifica los activos y su moneda. El tablero agrupa operaciones por activo y cuenta. Cada compra aumenta la cantidad y el costo acumulado. Las ventas usan el costo promedio ponderado de las unidades disponibles. El sistema rechaza una venta que supere las existencias.

Si comprás 10 unidades a US$10 y otras 10 a US$14, el costo promedio es US$12. Vender 5 a US$15 genera US$15 de ganancia realizada y deja 15 unidades con un costo acumulado de US$180. El resultado pendiente de las unidades restantes depende del precio de referencia.

Cuando una venta con cuenta asociada genera una ganancia o pérdida, el sistema vincula el resultado con un movimiento. Al editar operaciones históricas vuelve a calcular los resultados afectados. Corregí los datos desde **Inversiones** para conservar ese vínculo. Consultá el [cálculo de posiciones](backend/src/utils/investmentMath.js) y la [conciliación de resultados](backend/src/utils/investmentLedger.js).

## Finanzas en pareja

Una invitación pendiente o rechazada no habilita las vistas de pareja. Con un vínculo aceptado, la otra persona puede consultar cuentas, saldos, categorías y movimientos personales, además de las cuentas compartidas. Considerá este alcance antes de vincularte.

### Categorías compartidas

Cuando cada integrante tiene un único vínculo aceptado con el otro, FinTrack sincroniza el catálogo al consultar o administrar las categorías mediante la API.

- Cada persona conserva sus identificadores. Los movimientos y presupuestos históricos siguen asociados a sus registros originales.
- La sincronización compara nombre y tipo, ignora mayúsculas y espacios en los extremos y copia las categorías faltantes. En general prevalecen la escritura y el color más antiguos. Los nombres automáticos de transferencias e inversiones tienen prioridad.
- Si un nombre corresponde a un ingreso y también a un gasto, se distinguen con un sufijo. Se preservan los registros que ya existían en cada perfil.
- Cualquiera puede crear o editar categorías compartidas. La pantalla muestra el conteo conjunto de movimientos y señala si existe un presupuesto asociado.
- **Si cualquiera de los dos usa la categoría en movimientos o presupuestos, la API impide eliminarla o cambiar su tipo.** La interfaz oculta la acción de borrar. Se puede cambiar el nombre o el color.
- Los límites de presupuesto y las metas siguen siendo personales. Al desvincularse, cada integrante conserva sus categorías y cesa la sincronización. Si hay varios vínculos aceptados, se desactiva la sincronización automática para evitar propagar categorías entre terceros.

### Cómo comprobar un total conjunto

En **Calculadora**, elegí **Ambos**, el rango de fechas, el tipo de movimiento y una o más categorías. Cada categoría común aparece una vez. La selección se traduce a los identificadores de cada perfil. Si una categoría existe solo para una persona, la otra aporta cero. Dejar la selección vacía incluye todas las categorías.

Por ejemplo, si una persona gastó $12.000 en Comida y la otra $8.000 en Comida y $5.000 en Transporte, filtrar por Comida devuelve **$20.000**. Sin selección devuelve **$25.000**. Las transferencias internas quedan fuera de la suma. Expandí cada categoría para revisar los movimientos.

## Arquitectura

| Componente | Tecnologías y archivos activos |
| --- | --- |
| Interfaz | React, Vite, React Router, Axios, Tailwind CSS y Recharts. Entrada en [main.jsx](frontend/src/main.jsx) y navegación en [App.jsx](frontend/src/App.jsx). |
| Estilo | Tema Terrazzo, tipografías locales y componentes reutilizables. Ver [estilos](frontend/src/fintrack-terrazzo.css) y [componentes](frontend/src/components/ui). |
| API | Node.js, Express y express-validator. [Servidor](backend/server.js), [rutas](backend/src/routes), [controladores](backend/src/controllers) y [reglas de negocio](backend/src/utils). |
| Persistencia | PostgreSQL y Prisma. [Modelo de datos](backend/prisma/schema.prisma) y [migraciones](backend/prisma/migrations). |
| Automatización | [GitHub Actions](.github/workflows/ci.yml) ejecuta validaciones en cada envío y solicitud de cambios. |

El navegador solicita `/api` en el mismo origen. En desarrollo Vite reenvía las solicitudes a Express. En producción lo hace Vercel hacia Render. Solo el servidor necesita credenciales de PostgreSQL. Las copias con prefijo `backend-` y los SQL históricos de la raíz no forman parte del arranque habitual.

## Instalación local

Necesitás Git, Node.js 22.12 o posterior, npm y PostgreSQL 14 o posterior. La integración continua usa Node 22 y PostgreSQL 16. Ejecutá los comandos desde una terminal Bash.

```bash
git clone https://github.com/alego125/Financialtraker.git
cd Financialtraker
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

Creá una base vacía llamada `fintrack` con un usuario que pueda crear tablas y aplicar migraciones. Si tu usuario local de PostgreSQL tiene permiso, podés usar `createdb fintrack`. Ajustá las credenciales de las dos URL en `backend/.env` y reemplazá el secreto de ejemplo. Para generar uno nuevo, ejecutá lo siguiente y copiá la salida en `JWT_SECRET`.

```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

### Configuración

| Variable | Uso |
| --- | --- |
| `DATABASE_URL` | Conexión PostgreSQL de la aplicación. |
| `DIRECT_URL` | Conexión directa para Prisma y migraciones. En local puede coincidir con la anterior. |
| `JWT_SECRET` | Secreto aleatorio de al menos 32 caracteres. Usá un valor distinto por entorno. |
| `JWT_EXPIRES_IN` | Vigencia de la sesión. El valor predeterminado es `7d`. |
| `NODE_ENV`, `PORT` | En local, `development` y `3001`. En producción, `production` y el puerto asignado por el proveedor. |
| `FRONTEND_URL` | Orígenes exactos separados por comas, sin rutas ni barra final. Obligatorio en producción. |
| `TRUST_PROXY_HOPS` | Opcional. Cantidad real de proxies de confianza entre 1 y 10. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Opcionales. El análisis automático requiere ambos en el servidor. El texto enviado para analizar se procesa en Google Gemini. |
| `VITE_API_URL` | Variable pública de `frontend/.env`. En desarrollo usa `/api` por defecto. La compilación de producción usa siempre `/api`. |
| `TEST_DATABASE_URL` | URL exclusiva de la base local descartable de integración. |

Mantené los archivos `.env` fuera de Git. Todo valor con prefijo `VITE_` puede quedar visible en el navegador. Nunca lo uses para claves privadas.

### Iniciar la aplicación

En la primera terminal, desde la raíz del repositorio, prepará la base y arrancá el servidor.

```bash
cd backend
npm ci
npx prisma generate
npx prisma validate
npx prisma migrate deploy
npm run dev
```

En una segunda terminal, también desde la raíz, iniciá la interfaz.

```bash
cd frontend
npm ci
npm run dev
```

Abrí [localhost:5173](http://localhost:5173) y registrate. Podés comprobar la conexión a la base en [localhost:3001/api/ready](http://localhost:3001/api/ready). Si cambiás el puerto del servidor, revisá el destino del [proxy de Vite](frontend/vite.config.js).

El comando `npm run seed` desde `backend/` es opcional. Crea datos de demostración con una contraseña conocida. Usalo solo en una base descartable de desarrollo.

## API e integraciones

La API REST recibe y devuelve JSON. La base local es `http://localhost:3001/api` y la pública es `https://financialtraker.vercel.app/api`. Las rutas de la tabla se agregan a esa base. Reemplazá `:id` y `:partnerId` por los identificadores correspondientes.

### Sesión y clientes móviles

1. Iniciá sesión con `POST /auth/login` enviando `email` y `password`. Conservá la cookie de sesión y el `csrfToken` que devuelve el servidor.
2. Enviá la cookie en las solicitudes siguientes. Para recuperar la sesión y el token al reabrir el cliente, consultá `GET /auth/me`.
3. En las escrituras autenticadas por cookie, incluí el token en la cabecera `X-CSRF-Token`. En producción la cookie es `HttpOnly` y `Secure`. Usá HTTPS.
4. Al cerrar sesión, llamá a `POST /auth/logout` y limpiá el estado local.

Para integrar Flutter u otro cliente, usá la API y administrá las cookies por sesión. **Una escritura directa en PostgreSQL omite la sincronización de categorías, la protección de presupuestos y las validaciones de saldo de Express.** Evitá distribuir credenciales de base de datos dentro de una app. Consultá el [cliente web](frontend/src/services/api.js) y la [autenticación del servidor](backend/src/middlewares/auth.js) como referencia.

### Recursos principales

| Recurso | Operaciones |
| --- | --- |
| Acceso | `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `PUT /auth/profile`, `POST /auth/logout`. La recuperación por correo está desactivada y `POST /auth/forgot-password` responde 410. |
| Cuentas | `GET` y `POST` en `/accounts` y `/shared-accounts`. `PUT` y `DELETE` en cada ruta con `/:id`. Compra de USD con `POST /accounts/:id/exchange` o `POST /shared-accounts/:id/exchange`. |
| Categorías | `GET /categories`, `POST /categories`, `PUT /categories/:id`, `DELETE /categories/:id`. La lista incluye `shared`, `hasBudget` y `_count.transactions`. |
| Movimientos | `GET` y `POST` en `/transactions`. `GET`, `PUT` y `DELETE` en `/transactions/:id`. |
| Transferencias | `GET` y `POST` en `/transfers`. Consulta, edición y baja por ID. También `POST /transfers/pay-credit`, `PUT /transfers/:id/full` y `POST /transfers/:id/cancel`. |
| Vínculos | `GET` y `POST` en `/partnerships`, `PATCH /partnerships/:id/respond` con `action` igual a `accept` o `reject`, y `DELETE /partnerships/:id`. |
| Datos de pareja | `GET /partnerships/partner/:partnerId/` seguido de `accounts`, `categories`, `transactions`, `solo` o `dashboard`. Requiere vínculo aceptado. |
| Informes | `GET /dashboard`, `GET /dashboard/liquidity`, `GET /dashboard/shared/:partnerId` y `GET /analysis`. |
| Planificación | `GET /planning` y `PUT /planning`. La actualización incluye `budgets`, `goals`, `exchangeRate` y el estado anterior en `previous` para detectar ediciones simultáneas. |
| Inversiones | `/investments/assets` y `/investments/operations` permiten listar, crear, editar y eliminar. `GET /investments/board` devuelve posiciones. La ruta `/investments` conserva compatibilidad con posiciones antiguas. |
| Análisis automático | `POST /ai/analyze` recibe un `prompt` de hasta 12.000 caracteres. Sin configuración de Gemini responde 503. |

### Filtros y paginación

- Para fechas usá `month=2026-01`, `year=2026` o `dateFrom=2026-01-01&dateTo=2026-01-31`. Si se combinan, el mes tiene prioridad sobre el año y el año sobre el rango. Las fechas sin hora incluyen el día completo en UTC.
- En los listados de movimientos, `page` empieza en 1 y `limit` admite hasta 500 filas. Usá `pagination.pages` para recorrer todos los resultados. Los filtros `accountIds` y `categoryIds` aceptan hasta 100 identificadores separados por comas.
- En Análisis, `source` admite `mine`, `partner` o `both`. Los dos últimos requieren `partnerId`. La moneda puede ser `ARS` o `USD`.
- El listado personal excluye las transferencias salvo que se solicite `includeTransfers=true`. El listado de la pareja puede incluirlas. Para reproducir la Calculadora, descartá las filas con `transferId` y mantené las monedas separadas.

Con una sesión activa, estas consultas devuelven gastos en pesos y un análisis anual en dólares.

```http
GET /api/transactions?month=2026-01&type=EXPENSE&currency=ARS&page=1&limit=50
GET /api/analysis?source=mine&year=2026&currency=USD
```

## Pruebas

Desde la raíz del repositorio, con las dependencias instaladas y Prisma generado, ejecutá las pruebas rápidas y compilá la interfaz.

```bash
npm --prefix backend test
npm --prefix frontend run build
```

### Integración con PostgreSQL

Usá una base **local, vacía y descartable**. La suite comprueba el host y el nombre de la base, pero las migraciones se ejecutan antes de esas comprobaciones. Verificá las tres URL antes de migrar. Se necesitan `createdb` y `psql` en el PATH, además de OpenSSL para generar el secreto temporal.

El siguiente ejemplo supone que el usuario local puede crear bases y conectarse por TCP a PostgreSQL. Ajustá la autenticación local si hace falta. El bloque entre paréntesis limita las variables de prueba a esa ejecución.

```bash
(
  set -e
  cd backend
  createdb -h 127.0.0.1 -p 5432 fintrack_integrity_test_local
  export TEST_DATABASE_URL="postgresql://$(id -un)@127.0.0.1:5432/fintrack_integrity_test_local?schema=public"
  export DATABASE_URL="$TEST_DATABASE_URL"
  export DIRECT_URL="$TEST_DATABASE_URL"
  export NODE_ENV=test
  export FRONTEND_URL=http://localhost:5173
  export JWT_SECRET="$(openssl rand -hex 48)"
  npx prisma migrate deploy
  npm run test:integration
)
```

Las [pruebas](backend/test) cubren autenticación, permisos, saldos, transferencias, pagos de tarjetas, inversiones, informes, categorías en pareja y filtros de Calculadora. La integración también comprueba operaciones simultáneas y la reversión de escrituras fallidas. GitHub Actions agrega auditorías de dependencias de producción.

## Despliegue

| Servicio | Configuración del repositorio |
| --- | --- |
| PostgreSQL | Configurá las URL de ejecución y migración, los permisos y TLS según el proveedor. Hacé un respaldo antes de migrar una base con datos. |
| API en Render | Raíz `backend/`. Compilación con `npm ci && npx prisma generate`. Inicio con `npm start`, que aplica las migraciones y ejecuta `node server.js`. Revisá [render.yaml](backend/render.yaml) y las variables del servicio. |
| Web en Vercel | Raíz `frontend/`. Instalación con `npm ci`, compilación con `npm run build` y salida `dist/`. [vercel.json](frontend/vercel.json) reenvía `/api/*` a Render y sirve `index.html` para la navegación de React. |

En otro alojamiento, configurá el proxy de `/api` antes de la regla general de la aplicación. Si usás un servidor propio, revisá el destino de la reescritura para evitar que una instalación independiente envíe datos al servidor público de FinTrack.

### Comprobaciones después de publicar

1. Verificá en GitHub la revisión de `main` y el resultado de las pruebas. Comprobá por separado qué revisión desplegaron Vercel y Render.
2. Consultá `GET /api/health` para comprobar que responde Express y `GET /api/ready` para verificar el acceso a PostgreSQL. El estado de salud por sí solo no identifica la revisión instalada.
3. Con perfiles de prueba, verificá inicio de sesión, recarga y cierre de sesión. Probá también una categoría compartida, una selección en Calculadora y el rechazo del borrado de una categoría usada.

| Síntoma | Qué revisar |
| --- | --- |
| La interfaz cambió y la API sigue igual | Revisá el despliegue y los registros de Render, las migraciones y el destino del proxy. |
| 401 o 403 al guardar | Comprobá la sesión, el origen permitido, HTTPS y la cabecera CSRF. Si cambió la sesión, volvé a iniciar sesión. |
| 409 al editar o borrar | Leé el mensaje de la API. Puede indicar una categoría duplicada o en uso, o una edición concurrente. Recargá antes de reintentar. |
| 429 | Esperá antes de repetir solicitudes. El límite se aplica por proceso. |
| 503 en `/api/ready` | Revisá conexión, credenciales, TLS y disponibilidad de PostgreSQL. |
| Las categorías difieren entre dispositivos | Confirmá que ambos perfiles tengan un único vínculo aceptado, que los clientes usen la misma API y que hayan vuelto a consultar el catálogo. |

Para mantenimiento, consultá la [guía de despliegue](DEPLOY_GUIDE.md), el [procedimiento de respaldo y recuperación](docs/OPERATIONS.md) y las [notas sobre dependencias](docs/DEPENDENCIES.md).
