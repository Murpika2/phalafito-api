# Phalafito API

API del sistema de ventas e inventario de **Phalafito**. Hecha con NestJS, Prisma 7 y PostgreSQL.

La web (tienda y panel admin) está en [phalafito-web](https://github.com/Murpika2/phalafito-web).

## Módulos

| Módulo | Ruta | Quién puede modificar |
| --- | --- | --- |
| Autenticación (JWT) | `/auth/login` | Público |
| Catálogo público | `/catalog` | Público |
| Productos (con foto) | `/products` | Admin, Bodega |
| Categorías | `/categories` | Admin, Bodega |
| Proveedores | `/suppliers` | Admin, Bodega |
| Movimientos de inventario | `/inventory-movements` | Admin, Bodega |
| Ventas (IVA según cada producto: 19 % o sin IVA) | `/sales` | Admin, Vendedor (solo Admin anula) |
| Clientes | `/customers` | Admin, Vendedor |
| Usuarios | `/users` | Admin |
| Resumen del panel | `/reports/summary` | Admin |
| Asistente virtual (chat) | `/chat` | Público (máx. 12 mensajes/min por persona) |

La documentación interactiva (Swagger) queda en `http://localhost:3000/docs`.

## Instalación local

Requisitos: Node 22 o superior y Docker (para la base de datos).

```bash
npm install
cp .env.example .env          # y completa los valores
docker compose up -d          # levanta PostgreSQL
npx prisma migrate deploy     # crea las tablas
npx prisma generate           # genera el cliente de Prisma

# crea el primer administrador
ADMIN_PASSWORD=unaClaveSegura npx tsx scripts/create-admin.ts

npm run start:dev
```

## Variables de entorno

| Variable | Obligatoria | Descripción |
| --- | --- | --- |
| `DATABASE_URL` | Sí | Conexión a PostgreSQL |
| `JWT_SECRET` | Sí | Secreto para firmar los tokens |
| `JWT_EXPIRES_IN` | No | Duración de la sesión (por defecto `8h`) |
| `PORT` | No | Puerto (por defecto `3000`) |
| `CORS_ORIGIN` | En producción | Dominios de la web separados por coma, ej. `https://phalafito.vercel.app` |
| `GEMINI_API_KEY` | No | Clave de Google AI Studio para el asistente virtual. Sin ella, el chat responde como buscador de productos |
| `GEMINI_MODEL` | No | Modelos de Gemini a probar en orden, separados por coma (por defecto `gemini-3.8-flash,gemini-3.8-flash-lite,gemini-3.7-flash`). Si uno está saturado o no existe, usa el siguiente |
| `CLOUDINARY_URL` | Recomendada en producción | `cloudinary://API_KEY:API_SECRET@CLOUD_NAME`. Sin ella las fotos se guardan en `./uploads` |

## Despliegue

**Guía paso a paso: [docs/PUBLICAR.md](docs/PUBLICAR.md)** (Render + Vercel + Cloudinary).

- `render.yaml` crea en Render la base PostgreSQL y la API (New → Blueprint).
- Al arrancar se aplican las migraciones pendientes (`prisma migrate deploy`).
- `GET /health` (público) responde `ok` si la API y la base funcionan; Render lo usa para saber si está viva.
- **No olvides `CORS_ORIGIN`** con la dirección exacta de la web, o el navegador bloqueará las peticiones.
- El disco de Render se borra en cada deploy: configura `CLOUDINARY_URL` para no perder las fotos.
- `DISABLE_ERD=true` evita que se regenere el diagrama `docs/ERD.svg`, que necesita un navegador.

## Copias de seguridad

```bash
npm run backup                                   # guarda la base y las fotos en ./backups
npm run restore -- backups/phalafito_AAAA-MM-DD_HHmmss.dump        # muestra qué haría
npm run restore -- backups/phalafito_AAAA-MM-DD_HHmmss.dump --si   # REEMPLAZA los datos actuales
```

- Usa el contenedor `phalafito-db` de Docker si está corriendo; si no, `pg_dump`/`pg_restore` con `DATABASE_URL`.
- Conserva las últimas 14 copias (`BACKUP_KEEP`). `BACKUP_DIR` las guarda en otra carpeta: lo ideal es una carpeta sincronizada con la nube (Google Drive, OneDrive) o un disco externo, para no perderlas si se daña el equipo.
- Una copia que falla no deja archivos ni borra las anteriores.
- La carpeta `backups/` no se sube a Git: contiene datos de clientes.

**Copia automática diaria en Windows** (PowerShell, una sola vez):

```powershell
schtasks /Create /SC DAILY /ST 20:00 /TN "Phalafito copia de seguridad" /TR "cmd /c cd /d $HOME\Documents\phalafito-api && npm run backup >> backup-registro.txt 2>&1"
```

Docker Desktop debe estar abierto a esa hora. Para revisar que funcione: `schtasks /Run /TN "Phalafito copia de seguridad"` y mira `backup-registro.txt`.

## Asistente virtual

**Phalafito:** categorías solo Eléctricos y Solares; el catálogo público no muestra precios; cada venta registra su método de pago (efectivo, tarjeta, Nequi, Daviplata, Addi, Sistecrédito) y el IVA (19 % o sin IVA) se escoge al vender.

**IVA:** cada producto tiene su propio IVA (`taxRate`: 19 o 0). El precio se guarda neto y la web muestra y cobra el precio final. Para agregar otra tarifa edita `TAX_RATES` en `src/sales/tax.ts` y en `src/lib/api.ts` de la web.

El chat de la tienda (`src/chat/`) usa Google Gemini con *function calling*: la IA no inventa productos, los consulta en la base de datos con las herramientas `buscar_productos`, `ver_producto` y `listar_categorias` (solo datos públicos: nombre, categoría, precio final y si hay existencias).

- **Datos de la tienda** (horario, envíos, pagos, instalación): edítalos en `src/chat/store-info.ts`.
- **Si Gemini falla** (sin clave, sin internet o se acabó la cuota gratis), el chat responde igual con una búsqueda en el catálogo y ofrece WhatsApp.
- **Cambiar de proveedor de IA**: crea otra clase que implemente `ChatModel` (`src/chat/chat-model.ts`) y regístrala en `chat.module.ts`.
- En el nivel gratuito de Gemini, Google puede usar las conversaciones para mejorar sus modelos: el asistente no pide datos personales.

## Pruebas

```bash
npm test        # pruebas unitarias
npm run lint
```

Las pruebas corren en modo ESM (`--experimental-vm-modules`) porque los paquetes de Nest se publican solo como ESM.

## Diagrama de la base de datos

![ERD](docs/ERD.svg)
