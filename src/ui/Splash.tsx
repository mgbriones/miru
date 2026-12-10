/**
 * Pantalla de carga: las monedas del ícono cayendo y apilándose. Es la misma que trae el HTML (index.html), así que no
 * se nota el paso del HTML a la app mientras llegan los datos. Los estilos también están en index.html.
 */
export function Splash({ text }: { text?: string }) {
  return (
    <div className="splash" role="status" aria-label="Cargando Miru">
      <div className="coins"><img src={`${import.meta.env.BASE_URL}carga-monedas.png`} alt="" /></div>
      <strong>Miru</strong>
      <span>{text}</span>
    </div>
  );
}
