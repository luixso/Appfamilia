# App Familia

App web instalable (PWA) para organizar la familia: agenda con traslados, quehaceres compartidos, compras, trámites y vencimientos, menú semanal, contactos y notas, y una vista con estrellitas para la nena.

- **Datos y login:** Supabase (plan gratis). Cada adulto tiene su usuario y los dos ven todo en tiempo real.
- **Notificaciones:** cuando el otro te asigna una tarea o carga un evento, recordatorio antes de cada evento, resumen a las 8:00 y avisos de vencimientos.
- **Sin compilación:** HTML + CSS + JavaScript puro. Se sube tal cual a cualquier hosting estático con HTTPS.

## Archivos

| Archivo | Qué es |
|---|---|
| `index.html`, `styles.css`, `app.js` | La app |
| `config.js` | **Lo único que tenés que editar**: URL y claves |
| `sw.js`, `manifest.webmanifest`, `icons/` | Lo que la hace instalable y recibe las notificaciones |
| `supabase/schema.sql` | Tablas, seguridad, avisos automáticos y cron |
| `supabase/functions/enviar-push/index.ts` | Función que manda las notificaciones push al celular |
| `generar-vapid.mjs` | Genera las claves para las notificaciones push |

---

## Puesta en marcha (unos 30 minutos)

### 1. Crear el proyecto en Supabase
En <https://supabase.com> creá una cuenta y un proyecto nuevo (región São Paulo, la más cercana).

### 2. Crear la base de datos
**SQL Editor → New query**, pegá todo `supabase/schema.sql` y tocá **Run**. Crea las tablas, la seguridad, los avisos automáticos y las personas Papá, Mamá y Nena.

### 3. Crear los dos usuarios y cerrar el registro
1. **Authentication → Users → Add user → Create new user**: tu email y contraseña, con *Auto Confirm User* tildado. Repetir para ella.
2. En la configuración de Authentication (*Sign In / Providers*), desactivá **Allow new users to sign up**, así nadie más puede crearse una cuenta.

### 4. Vincular cada usuario con su persona
En el SQL Editor (cambiá los emails y, si querés, los nombres):

```sql
update personas set user_id = (select id from auth.users where email = 'tu@mail.com'),   nombre = 'Papá' where nombre = 'Papá';
update personas set user_id = (select id from auth.users where email = 'ella@mail.com'), nombre = 'Mamá' where nombre = 'Mamá';
```

Los nombres y colores también se cambian después desde la app (**Más → Personas y colores**).

### 5. Conectar la app
En **Project Settings → API** copiá **Project URL** y la clave **anon public**, y pegalas en `config.js`. La clave anon puede ser pública: la seguridad la dan las reglas de la base (solo los dos usuarios vinculados ven y editan datos).

### 6. Notificaciones push
1. En tu compu: `node generar-vapid.mjs`. Te da una clave pública y una privada.
2. Pegá la **pública** en `config.js` (`VAPID_PUBLIC_KEY`).
3. En Supabase, **Edge Functions → Secrets**, agregá:
   - `VAPID_PUBLIC_KEY` = la pública
   - `VAPID_PRIVATE_KEY` = la privada (no la pongas en ningún otro lado)
   - `VAPID_SUBJECT` = `mailto:tu@mail.com`
4. Subí la función. Opción fácil: **Edge Functions → Deploy a new function → Via editor**, nombre `enviar-push`, pegá `supabase/functions/enviar-push/index.ts` y **Deploy**.
   Con la CLI: `supabase login`, `supabase link --project-ref TU_REF` y `supabase functions deploy enviar-push`.
5. **Database → Webhooks → Create a new hook**:
   - Tabla `notificaciones`, evento **Insert**
   - Tipo **Supabase Edge Functions**, función `enviar-push`, método POST

### 7. Publicar la app
Necesita HTTPS. Con GitHub Pages:

```bash
cd app-familia
git init && git add . && git commit -m "App Familia"
git branch -M main
git remote add origin git@github.com:TU_USUARIO/app-familia.git
git push -u origin main
```

En el repo: **Settings → Pages → Deploy from a branch → main / (root)**. Queda en `https://TU_USUARIO.github.io/app-familia/`.
(GitHub Pages gratis requiere repo público; si lo querés privado, Cloudflare Pages o Netlify sirven igual.)

### 8. Instalar en los celulares
- **Android (Chrome):** abrir la dirección → menú ⋮ → **Instalar app**.
- **iPhone (Safari, iOS 16.4 o más):** Compartir → **Agregar a inicio**. En iPhone las notificaciones solo funcionan con la app instalada.

Después, en cada celular: **Más → Notificaciones en este celular → Activar**.

---

## Cómo funciona

- **Tareas:** pueden ser de una vez (con fecha opcional), diarias o de algunos días. Las que se repiten se reinician solas cada día.
- **Eventos:** al elegir quién lleva y quién busca, aparecen en *Traslados de hoy y mañana* y el otro recibe el aviso.
- **Avisos automáticos (cron de Supabase):**
  - 8:00, resumen del día para cada uno, más los vencimientos que llegan a su día de aviso, a 1 día y el mismo día.
  - Cada 10 minutos, recordatorio de los eventos según el tiempo que elegiste (15 min a 1 día antes).
  - Se borran las notificaciones leídas de más de 30 días.
- **Vista de la nena:** cada tarea marcada suma una estrella. Al llegar a la meta aparece el botón para canjear el premio.
- **Menú → Compras:** pasa a la lista los ingredientes de la semana que todavía no estén.

## Si algo no anda

- **"Este usuario no está vinculado":** falta el paso 4 para ese email.
- **No llegan las push:** revisá en Supabase **Edge Functions → enviar-push → Logs**. Si no hay registros, falta el webhook (paso 6.5). Si dice error de VAPID, revisá los secrets. Las notificaciones igual aparecen en la campanita de la app.
- **Cambiaste algún archivo y el celu muestra lo viejo:** cerrá y abrí la app. Si sigue igual, subí el número de `CACHE` en `sw.js` (`familia-v2`).
- **Proyecto pausado:** Supabase pausa proyectos gratis tras 7 días sin uso. Con uso diario no pasa; si pasa, se reactiva desde el panel.
