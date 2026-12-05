# Plan de despliegue de Miru

Lleva Miru desde tu computador a tres lugares:

- **GitHub**: el repositorio.
- **Supabase**: base de datos, cuentas y tiempo real.
- **GitHub Actions**: pruebas en cada cambio y publicación automática.

Estado de partida, al 4 de diciembre de 2026:

- La app web funciona en local con una base Postgres en el navegador (PGlite).
- El esquema de Supabase está escrito, pero todavía no se ha aplicado en ningún proyecto.
- No hay nada subido.

```
tu computador ──git push──▶ GitHub ──Actions──▶ pruebas + build
                                    ├─────────▶ supabase db push (migraciones)
                                    └─────────▶ GitHub Pages (sitio publicado)
navegador ◀──────── app publicada ────────▶ Supabase (Auth + Postgres + Realtime)
```

---

## Fase 1 · Repositorio en GitHub

1. Crea un repositorio **privado** llamado `miru` en GitHub, sin README ni .gitignore, porque ya existen.
2. Súbelo:
   ```bash
   cd ~/Desktop/miru
   git branch -M main
   git remote add origin git@github.com:<tu-usuario>/miru.git
   git push -u origin main
   ```
3. En Settings › Branches, protege `main`: pide un pull request y que pase la verificación de CI (fase 4) antes de mergear.
4. Revisa que no se suban archivos que no corresponde. `.gitignore` ya excluye `node_modules` y `dist`. Agrega `.env*` antes del primer `.env` (fase 3).

**Listo cuando:** el código está en GitHub y `main` está protegida.

---

## Fase 2 · Proyecto en Supabase

### 2.1 Crear el proyecto
1. En supabase.com crea el proyecto `miru`, en la región **São Paulo (sa-east-1)**, la más cercana a Chile. Guarda la contraseña de la base en tu gestor de contraseñas.
2. Anota tres datos de Project Settings: **Project ref**, **Project URL** y la **anon / publishable key**.
   - La **service_role / secret key** nunca va en la app ni en el repositorio.

### 2.2 Preparar las migraciones con la CLI
1. Instala la CLI de Supabase (`brew install supabase/tap/supabase`) y entra con `supabase login`.
2. En el repo, corre `supabase init`. Crea `supabase/config.toml` y no toca `supabase/migrations/`.
3. Renombra la migración al formato con fecha que usa la CLI:
   `supabase/migrations/0001_esquema_inicial.sql` → `supabase/migrations/20261204000000_esquema_inicial.sql`
4. Agrega una segunda migración, `20261204000100_perfiles_y_grupos.sql`, con lo que falta para el uso real:
   - Un trigger en `auth.users` que cree la fila en `public.profiles` cuando alguien se registra (nombre y correo desde `raw_user_meta_data`).
   - Una función `create_group(name)` (`security definer`) que cree el grupo, sume a quien la llama como integrante y copie los 8 tipos de gasto por defecto, en una sola transacción.
   - Una función `accept_invite(code)` que valide el código y su vencimiento, y cree o vincule al integrante.
   - Una función `purge_member(member_id)` que haga en el servidor lo mismo que `purgeMember` de `src/core/members.ts`, en una transacción. Solo la pueden llamar quien creó el grupo o el propio integrante (decisión pendiente en el plan).
5. Vincula y aplica:
   ```bash
   supabase link --project-ref <project-ref>
   supabase db push
   ```
6. Prueba las políticas de seguridad. Con `supabase test db` (pgTAP) o con dos usuarios de prueba, comprueba que:
   - alguien de otro grupo no ve gastos, integrantes ni pagos;
   - nadie más lee un `personal_budgets` ajeno.

### 2.3 Autenticación
1. Authentication › Providers: activa **Email**, con confirmación de correo, y **Google**. Google pide crear credenciales OAuth en Google Cloud Console y pegar el Client ID y el Secret.
2. Authentication › URL Configuration:
   - **Site URL**: la URL publicada (fase 5), por ejemplo `https://<tu-usuario>.github.io/miru/`.
   - **Redirect URLs**: esa URL y `http://localhost:5173`.
3. Personaliza en español los correos de confirmación y de recuperación de contraseña (Authentication › Email Templates).

### 2.4 Tiempo real
La migración ya agrega `expenses`, `expense_shares`, `payments` y `group_members` a la publicación `supabase_realtime`. Revisa en Database › Publications que aparezcan.

**Listo cuando:** `supabase db push` aplica sin errores, Google y correo funcionan, y las pruebas de seguridad pasan.

---

## Fase 3 · Conectar la app a Supabase

La app ya está preparada: las pantallas solo usan `useStore()`, y todo el acceso a datos vive en `src/data/db/`.

1. Instala el cliente: `npm install @supabase/supabase-js`.
2. Crea `.env.local` (no se sube) y `.env.example` (sí se sube, con valores vacíos):
   ```
   VITE_SUPABASE_URL=https://<project-ref>.supabase.co
   VITE_SUPABASE_ANON_KEY=<anon-o-publishable-key>
   ```
3. Crea `src/data/supabase/` con las mismas funciones que `src/data/db/repo.ts`:
   - `loadData(groupId)`: lee el grupo, sus integrantes, categorías, gastos con partes, pagos y tu presupuesto. Con RLS, cada consulta ya viene filtrada.
   - `saveChanges(prev, next)`: misma comparación por id. Upsert de gastos y reemplazo de sus partes en una función RPC (`save_expense`) para que sea una transacción. Ojo: supabase-js no tiene transacciones del lado del cliente.
   - El presupuesto con `month` nulo no se puede upsertar por la restricción única (los NULL no chocan). Usa borrar e insertar dentro de una RPC, o cambia a `month = 'base'`.
4. Reemplaza el login local de `src/ui/screens/Login.tsx` por Supabase Auth:
   - `signInWithPassword`, `signUp`, `resetPasswordForEmail` y `signInWithOAuth({ provider: 'google' })`;
   - `onAuthStateChange` para la sesión;
   - "Cerrar sesión" con `signOut`.
5. Agrega una pantalla para crear tu primer grupo (`create_group`) y la de unirse con un enlace de invitación (`#/unirse/<código>` → `accept_invite`).
6. Suscríbete a los cambios del grupo con `supabase.channel(...).on('postgres_changes', ...)` y vuelve a cargar lo que cambió.
7. Deja PGlite solo para desarrollo sin conexión, o elimínalo: sacarlo baja unos 3,7 MB comprimidos del sitio.
8. Migra tus datos actuales si los quieres conservar:
   1. En Ajustes › Base de datos › Descargar datos en SQL para Supabase.
   2. Reemplaza el `profile_id` que indica el encabezado por tu id de Supabase Auth.
   3. Corre el archivo en el editor SQL.
9. Las pruebas de `src/core` siguen igual. Agrega pruebas del repositorio de Supabase contra `supabase start` (base local con Docker).

**Listo cuando:** dos personas en navegadores distintos ven el mismo grupo y un gasto nuevo aparece en el otro en menos de 2 segundos.

---

## Fase 4 · GitHub Actions: verificación en cada cambio

Archivo `.github/workflows/ci.yml`, que corre en cada pull request y en cada push a `main`:

```yaml
name: CI
on:
  pull_request:
  push:
    branches: [main]
jobs:
  verificar:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm run lint
      - run: npx vitest run
      - run: npm run build
        env:
          VITE_SUPABASE_URL: ${{ vars.VITE_SUPABASE_URL }}
          VITE_SUPABASE_ANON_KEY: ${{ vars.VITE_SUPABASE_ANON_KEY }}
```

Notas:
- La URL y la anon key son públicas por diseño (la seguridad la da RLS), así que van como **Variables** del repositorio, no como Secrets.
- Marca el job `verificar` como obligatorio en la protección de `main`.

---

## Fase 5 · GitHub Actions: publicar

### 5.1 Migraciones de Supabase
Archivo `.github/workflows/supabase.yml`. Corre solo en `main` y solo si cambió `supabase/`:

```yaml
name: Migraciones Supabase
on:
  push:
    branches: [main]
    paths: ['supabase/**']
jobs:
  migrar:
    runs-on: ubuntu-latest
    environment: produccion
    env:
      SUPABASE_ACCESS_TOKEN: ${{ secrets.SUPABASE_ACCESS_TOKEN }}
      SUPABASE_DB_PASSWORD: ${{ secrets.SUPABASE_DB_PASSWORD }}
    steps:
      - uses: actions/checkout@v4
      - uses: supabase/setup-cli@v1
        with:
          version: latest
      - run: supabase link --project-ref ${{ vars.SUPABASE_PROJECT_REF }}
      - run: supabase db push
```

- Crea el environment `produccion` en Settings › Environments y exige tu aprobación manual. Así ninguna migración llega a la base de producción sin que la revises.
- Las migraciones solo se agregan, nunca se editan una vez aplicadas. Para corregir algo, crea una nueva.

### 5.2 Sitio web en GitHub Pages
1. En `vite.config.ts`, agrega `base: '/miru/'` para que funcione en `https://<tu-usuario>.github.io/miru/`. La app ya usa rutas con `#`, así que Pages no necesita reglas extra.
2. Settings › Pages › Source: **GitHub Actions**.
3. Archivo `.github/workflows/deploy.yml`:

```yaml
name: Publicar sitio
on:
  push:
    branches: [main]
  workflow_dispatch:
permissions:
  contents: read
  pages: write
  id-token: write
concurrency:
  group: pages
  cancel-in-progress: true
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npx vitest run
      - run: npm run build
        env:
          VITE_SUPABASE_URL: ${{ vars.VITE_SUPABASE_URL }}
          VITE_SUPABASE_ANON_KEY: ${{ vars.VITE_SUPABASE_ANON_KEY }}
      - uses: actions/configure-pages@v5
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist
  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - id: deployment
        uses: actions/deploy-pages@v4
```

**Alternativa:** Vercel o Netlify. Conectas el repo y te dan vistas previas por cada pull request. En ese caso no hace falta `deploy.yml` ni `base: '/miru/'`.

**Con dominio propio** (`miru.cl` u otro): configúralo en Settings › Pages y quita `base: '/miru/'`. Después actualiza la Site URL y las Redirect URLs de Supabase.

---

## Qué configurar en GitHub

| Nombre | Tipo | Dónde se obtiene | Lo usa |
| --- | --- | --- | --- |
| `VITE_SUPABASE_URL` | Variable | Supabase › Project Settings › API | CI, deploy |
| `VITE_SUPABASE_ANON_KEY` | Variable | Supabase › Project Settings › API (anon / publishable) | CI, deploy |
| `SUPABASE_PROJECT_REF` | Variable | Supabase › Project Settings › General | migraciones |
| `SUPABASE_ACCESS_TOKEN` | Secret (environment `produccion`) | supabase.com › Account › Access Tokens | migraciones |
| `SUPABASE_DB_PASSWORD` | Secret (environment `produccion`) | La contraseña del paso 2.1 | migraciones |

Nunca subas la `service_role` / secret key de Supabase.

---

## Orden recomendado y lista de verificación

- [ ] Fase 1: repositorio privado en GitHub con `main` protegida
- [ ] Fase 4: CI corriendo (lint, pruebas, build) antes de cualquier otro cambio
- [ ] Fase 2: proyecto Supabase, migraciones aplicadas con la CLI, Auth con correo y Google, pruebas de RLS
- [ ] Fase 3: app conectada a Supabase en una rama, probada con dos usuarios en navegadores distintos
- [ ] Fase 5.1: workflow de migraciones con aprobación manual
- [ ] Fase 5.2: sitio publicado en GitHub Pages; Site URL y Redirect URLs actualizadas en Supabase
- [ ] Prueba final en el celular: registrarse, crear grupo, invitar, agregar gasto, quedar a mano

## Pendientes que conviene decidir antes

- Quién puede eliminar integrantes para siempre: quien creó el grupo, cualquier integrante o el propio afectado.
- Si el presupuesto personal es uno solo para todos los grupos o uno por grupo. La tabla permite ambos.
- Hosting: GitHub Pages (gratis, sin vistas previas) o Vercel/Netlify (vistas previas por pull request).
- El dominio final.
