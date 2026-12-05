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
| `npx vitest run` | Corre las pruebas del paquete `core` |
| `npm run lint` | Revisa el código con oxlint |

## Qué incluye

- **Iniciar sesión**: entrar, crear cuenta, recuperar contraseña y cerrar sesión. Por ahora es local: acepta cualquier correo válido.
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
  data/          Datos de la app (hoy en localStorage) y datos de ejemplo.
  ui/            Pantallas, hojas (modales), íconos y paletas.
supabase/
  migrations/    Esquema de base de datos con Row Level Security, listo para cuando se conecte Supabase.
```

Los montos son enteros en pesos chilenos. Cada gasto guarda la parte de cada persona (`shares`), así la división igual y la de montos distintos se calculan de la misma forma. En partes iguales, el peso que sobra al redondear lo absorbe quien pagó.

## Lo que falta

- Conectar Supabase: autenticación real (correo, Google), base de datos compartida entre integrantes y tiempo real. El esquema ya está en `supabase/migrations/`; solo hay que cambiar `src/data/store.tsx`.
- Invitar integrantes por enlace.
- Pruebas de las pantallas y de las políticas de seguridad de la base de datos.
