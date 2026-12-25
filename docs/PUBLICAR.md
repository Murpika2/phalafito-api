# Publicar Phalafito en internet

Guía paso a paso para dejar la tienda y el panel funcionando en internet:

| Parte | Dónde | Para qué |
| --- | --- | --- |
| Base de datos + API | **Render** (render.com) | Guarda productos, ventas y usuarios; responde a la web |
| Web (tienda y panel) | **Vercel** (vercel.com) | La página que ven los clientes y el equipo |
| Fotos de productos | **Cloudinary** (cloudinary.com) | Para que las fotos no se borren en cada actualización |
| Asistente virtual | **Google AI Studio** | La clave de Gemini (ya la tienes) |

Haz los pasos en orden. Cada cuenta se puede crear con tu cuenta de GitHub o de Google.

---

## 1. Cloudinary (fotos)

1. Crea una cuenta gratis en <https://cloudinary.com>.
2. En el **Dashboard** copia la **API environment variable**. Empieza por `cloudinary://…`.
3. Guárdala: la pegarás en Render en el paso 2.

## 2. Render (base de datos y API)

1. Crea una cuenta en <https://render.com> entrando con GitHub, y dale acceso al repositorio `phalafito-api`.
2. **New → Blueprint** y elige `phalafito-api`. Render lee el archivo `render.yaml` y propone crear:
   - `phalafito-db` (PostgreSQL)
   - `phalafito-api` (la API)
3. Te pedirá estas variables:

   | Variable | Qué poner |
   | --- | --- |
   | `CORS_ORIGIN` | Por ahora `https://phalafito.vercel.app` (lo ajustas en el paso 4 con la dirección real) |
   | `SITE_URL` | Lo mismo que `CORS_ORIGIN` |
   | `CLOUDINARY_URL` | La del paso 1 |
   | `GEMINI_API_KEY` | Tu clave de Google AI Studio |

   `DATABASE_URL` y `JWT_SECRET` las crea Render solo.
4. **Apply**. La primera vez tarda unos minutos. Cuando termine, abre `https://phalafito-api.onrender.com/health` (o el nombre que te dé Render): debe decir `"status":"ok"`.

> **Plan gratis de Render:** la base de datos **se borra a los 30 días** y la API se "duerme" si nadie la usa, así que la primera visita tarda ~1 minuto. Sirve para probar y mostrar. **Para la tienda real**, cambia la base y la API a un plan pago en Render (Settings → Plan); el plan pago de la base incluye copias de seguridad diarias.

## 3. Cargar los datos

Desde tu computador, con la base de Render. En Render, abre `phalafito-db` → **Connect** → copia la **External Database URL**:

```powershell
cd $HOME\Documents\phalafito-api
$env:DATABASE_URL="pega-aqui-la-External-Database-URL"
$env:ADMIN_EMAIL="tu-correo@ejemplo.com"; $env:ADMIN_PASSWORD="UnaClaveSegura123"; npx tsx scripts/create-admin.ts
npx tsx scripts/import-products.ts $HOME\Downloads\inventario-phalafito.csv
$env:CLOUDINARY_URL="la-de-cloudinary"
npx tsx scripts/import-images.ts $HOME\Downloads\fotos-phalafito
npx tsx scripts/import-images.ts $HOME\Downloads\fotos-phalafito-2
```

Con `CLOUDINARY_URL` puesta, las fotos se suben a Cloudinary. **Cierra esa ventana de PowerShell al terminar**: así no queda la dirección de la base de producción en tu terminal.

Para el administrador usa una contraseña **nueva y segura** (letras y números, mínimo 8), no la de pruebas.

## 4. Vercel (la web)

1. Crea una cuenta en <https://vercel.com> entrando con GitHub.
2. **Add New → Project** y elige `phalafito-web`. Vercel detecta que es Vite.
3. En **Environment Variables** agrega:

   | Variable | Valor |
   | --- | --- |
   | `VITE_API_URL` | La dirección de la API en Render, sin `/` al final (ej. `https://phalafito-api.onrender.com`) |
   | `VITE_WHATSAPP` | `573176367809` (o el número de la tienda) |

4. **Deploy**. Te dará una dirección como `https://phalafito.vercel.app`.
5. **Vuelve a Render** → `phalafito-api` → **Environment** y pon esa dirección exacta en `CORS_ORIGIN` y `SITE_URL`. Guarda: la API se reinicia sola.

## 5. Revisar

- [ ] La tienda carga los productos con fotos.
- [ ] El chat responde.
- [ ] Entras al panel con el administrador del paso 3.
- [ ] Una venta de prueba sale bien (anúlala después).
- [ ] `https://…onrender.com/sitemap.xml` lista los productos con la dirección de Vercel.

## 6. Después

- **Cada cambio que se sube a `main` se publica solo**: Vercel actualiza la web y Render la API, aplicando las migraciones.
- **Dominio propio** (ej. `phalafito.com.co`): se compra aparte y se conecta en Vercel → Settings → Domains. Luego actualiza `CORS_ORIGIN` y `SITE_URL` en Render.
- **Google**: en <https://search.google.com/search-console> agrega la tienda y envía el sitemap (`https://…onrender.com/sitemap.xml`) para que aparezca en las búsquedas.
- **Copias de seguridad**: con el plan pago de la base, Render las hace a diario. Además puedes correr `npm run backup` desde tu computador con la `DATABASE_URL` de Render.
