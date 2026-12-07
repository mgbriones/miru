/** El ícono de Miru (pila de monedas en pixel art sobre negro), el mismo del favicon. */
export function BrandMark({ size = 36 }: { size?: number }) {
  return (
    <img
      className="brand-img"
      src={`${import.meta.env.BASE_URL}favicon.svg`}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      style={{ borderRadius: Math.round(size * 0.22) }}
    />
  );
}
