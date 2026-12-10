/**
 * Pantalla de carga: el ícono de Miru saltando. Es la misma que trae el HTML (index.html), así que no
 * se nota el paso del HTML a la app mientras llegan los datos. Los estilos también están en index.html.
 */
export function Splash({ text }: { text?: string }) {
  return (
    <div className="splash" role="status" aria-label="Cargando Miru">
      <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" />
      <i />
      <strong>Miru</strong>
      <span>{text}</span>
    </div>
  );
}
