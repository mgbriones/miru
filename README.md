# Miru

Web app de gastos compartidos: cada persona anota lo que pagó, se divide en partes iguales o en montos distintos, y la app calcula quién le debe a quién cada mes. Cada uno tiene además un presupuesto personal privado.

Diseño de referencia: maqueta en Claude Design "Gastos compartidos". Plan: documento "Plan de desarrollo · Gastos compartidos".

## Cómo correrla

```bash
npm install
npm run dev        # http://localhost:5173
```

Otros comandos:

| Comando | Qué hace |
| --- | --- |
| `npm run build` | Revisa tipos y genera la versión de producción en `dist/` |
| `npx vitest run` | Corre las pruebas de `core` y de la base de datos |
| `npm run lint` | Revisa el código con oxlint |

## Qué incluye

- **Iniciar sesión**: entrar, crear cuenta, recuperar contraseña y cerrar sesión. Por ahora es local: acepta cualquier correo válido y no revisa la contraseña.
- **Inicio**: tu saldo del mes, lo que gastó el grupo, tu parte, lo que se deben con cada uno y los últimos movimientos.
- **Gastos**: lista por día, búsqueda, filtros por persona y tipo, y detalle con edición y borrado (se puede deshacer).
- **Agregar gasto**: monto, tipo, quién pagó, división en partes iguales o en montos distintos (con "Repartir lo que falta"), fecha y nota.
- **Varios gastos**: un gasto por línea en texto libre, con detección de montos, categoría automática y confirmación antes de guardar.
- **Saldos**: el plan con la menor cantidad de transferencias, registrar un pago y el saldo de cada uno.
- **Presupuesto personal**: tu monto mensual, tu parte gastada, cuánto puedes gastar al día y con cuánto cierras el mes.
- **Ajustes**: tu cuenta, integrantes (agregar, archivar o eliminar para siempre), tipos de gasto con ícono y color, 8 paletas de color y datos del grupo.

## Estructura

```
src/
  core/          Reglas de dinero, sin React: división, saldos, plan de pagos, presupuesto, carga rápida. Con pruebas.
  data/          Estado de la app, datos de ejemplo y la base local (data/db).
  ui/            Pantallas, hojas (modales), íconos y paletas.
supabase/
  migrations/    Esquema de base de datos con Row Level Security, listo para cuando se conecte Supabase.
```

Los montos son enteros en pesos chilenos. Cada gasto guarda la parte de cada persona (`shares`), así la división igual y la de montos distintos se calculan de la misma forma. En partes iguales, el peso que sobra al redondear lo absorbe quien pagó.

## Base de datos local

Mientras no se conecte Supabase, los datos viven en **PGlite**: Postgres real que corre dentro del navegador y se guarda en IndexedDB con el nombre `miru`. Usa las mismas tablas y columnas que Supabase, así el cambio después es solo de cliente.

| Archivo | Qué hace |
| --- | --- |
| `src/data/db/schema.ts` | Esquema local: el mismo de `supabase/migrations/0001_esquema_inicial.sql`, sin Auth ni Row Level Security |
| `src/data/db/repo.ts` | Lee todo el grupo y guarda solo lo que cambió, en una transacción |
| `src/data/db/exportSql.ts` | Exporta los datos como `INSERT` para correrlos en Supabase |
| `src/data/db/repo.test.ts` | Pruebas con un Postgres en memoria (`npx vitest run`) |

Tablas: `profiles`, `groups`, `group_members`, `categories`, `expenses`, `expense_shares`, `payments`, `personal_budgets` y `app_settings` (esta última es solo local: sesión y preferencias).

La base revisa que las partes de cada gasto sumen exactamente el total y rechaza la transacción si no.

**Ver o borrar los datos**: en Ajustes › Base de datos está el conteo por tabla. Para empezar de cero, en las herramientas del navegador borra la base IndexedDB `/pglite/miru`.

### Pasar a Supabase

1. En el proyecto de Supabase, corre `supabase/migrations/0001_esquema_inicial.sql` en el editor SQL.
2. En Miru, Ajustes › Base de datos › **Descargar datos en SQL para Supabase**.
3. Crea tu usuario en Supabase Auth y reemplaza en el archivo descargado el `profile_id` indicado en su encabezado por el id de ese usuario.
4. Corre el archivo en el editor SQL de Supabase.
5. Cambia `src/data/db/` por un cliente de Supabase con las mismas funciones (`loadData`, `saveChanges`).

## Lo que falta

- Conectar Supabase: autenticación real (correo, Google), base de datos compartida entre integrantes y tiempo real. Hoy cada navegador tiene su propia base.
- Invitar integrantes por enlace.
- Pruebas de las pantallas y de las políticas de seguridad de la base de datos.
