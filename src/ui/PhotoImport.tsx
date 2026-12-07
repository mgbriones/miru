import { useRef, useState } from 'react';
import { clp, itemLine, mergeReads, readReceipt, receiptLines, type ReceiptRead } from '../core';
import { Icon } from './Icon';

interface Leida { nombre: string; read: ReceiptRead }

/** Achica la foto (las de celular son enormes) y la pasa a un canvas: el OCR va más rápido y lee igual. */
async function prepare(file: File): Promise<HTMLCanvasElement> {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 2000 / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  img.close();
  // Capturas en modo oscuro (texto claro sobre negro): se invierten, el OCR lee mejor texto oscuro sobre claro.
  const px = ctx.getImageData(0, 0, canvas.width, canvas.height);
  let sum = 0;
  for (let i = 0; i < px.data.length; i += 16) sum += px.data[i] * 0.3 + px.data[i + 1] * 0.59 + px.data[i + 2] * 0.11;
  if (sum / (px.data.length / 16) < 110) {
    for (let i = 0; i < px.data.length; i += 4) {
      px.data[i] = 255 - px.data[i];
      px.data[i + 1] = 255 - px.data[i + 1];
      px.data[i + 2] = 255 - px.data[i + 2];
    }
    ctx.putImageData(px, 0, 0);
  }
  return canvas;
}

/**
 * Agregar gastos desde fotos de boletas, capturas del banco o listas: se suben una o varias, o se toma una con la cámara.
 * El texto se lee en el mismo teléfono con Tesseract (OCR de código abierto, sin servicios de IA ni
 * envío de la foto) y después reglas simples separan productos, total y lo que no es gasto.
 * Lo leído se agrega a la lista de "Varios gastos", donde se revisa antes de guardar.
 */
export function PhotoImport({ today, onLines }: { today: string; onLines: (lines: string[]) => void }) {
  const files = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<{ i: number; n: number; pct: number } | null>(null);
  const [leidas, setLeidas] = useState<Leida[] | null>(null);
  const [soloTotal, setSoloTotal] = useState(true);
  const [error, setError] = useState('');

  const leer = async (list: FileList | null) => {
    const fotos = [...(list ?? [])].filter((f) => f.type.startsWith('image/'));
    if (!fotos.length) return;
    setError('');
    setLeidas(null);
    setProgress({ i: 1, n: fotos.length, pct: 0 });
    let worker: Awaited<ReturnType<typeof import('tesseract.js')['createWorker']>> | null = null;
    try {
      // Se carga solo cuando se usa: el motor pesa varios MB.
      const { createWorker, PSM } = await import('tesseract.js');
      worker = await createWorker('spa', 1, {
        logger: (m) => { if (m.status === 'recognizing text') setProgress((p) => (p ? { ...p, pct: m.progress } : p)); },
      });
      // Bloque de texto parejo: mantiene cada producto y su precio en la misma línea.
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
      const out: Leida[] = [];
      for (let i = 0; i < fotos.length; i++) {
        setProgress({ i: i + 1, n: fotos.length, pct: 0 });
        const { data } = await worker.recognize(await prepare(fotos[i]));
        out.push({ nombre: fotos.length > 1 ? `Foto ${i + 1}` : 'Foto', read: readReceipt(data.text, today) });
      }
      setLeidas(out);
      // Si alguna foto no tiene TOTAL (una lista, por ejemplo), conviene agregar cada línea.
      setSoloTotal(out.every((l) => l.read.total !== null));
    } catch (e) {
      console.error('No se pudo leer la foto', e);
      setError('No se pudo leer la foto. Revisa tu conexión (la primera vez se descarga el lector) e intenta de nuevo.');
    } finally {
      await worker?.terminate();
      setProgress(null);
      if (files.current) files.current.value = '';
      if (camera.current) camera.current.value = '';
    }
  };

  // Cada producto: se juntan las fotos sin repetir lo que sale en el borde de dos capturas seguidas.
  const lineas = !leidas ? [] : soloTotal
    ? leidas.flatMap((l) => receiptLines(l.read, true, l.nombre))
    : mergeReads(leidas.map((l) => l.read)).map((it) => itemLine(it, 'Gasto'));
  const repetidos = leidas && !soloTotal ? leidas.reduce((t, l) => t + l.read.items.length, 0) - lineas.length : 0;
  const vacias = leidas?.filter((l) => !l.read.items.length && l.read.total === null).length ?? 0;

  return (
    <div className="photo-import">
      <input ref={files} type="file" accept="image/*" multiple hidden onChange={(e) => void leer(e.target.files)} />
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => void leer(e.target.files)} />

      {progress ? (
        <div className="photo-progress" role="status">
          <span>Leyendo {progress.n > 1 ? `foto ${progress.i} de ${progress.n}` : 'la foto'}…</span>
          <div className="bar"><span style={{ width: `${Math.round(progress.pct * 100)}%`, background: 'var(--primary)' }} /></div>
        </div>
      ) : leidas ? (
        <div className="stack" style={{ gap: 10 }}>
          {leidas.map((l, i) => (
            <div key={i} className="photo-result">
              <Icon name="list" size={18} />
              <span className="row-main">
                <strong>{l.read.store ?? l.nombre}</strong>
                <span>
                  {l.read.items.length} {l.read.items.length === 1 ? 'gasto' : 'gastos'}
                  {l.read.total !== null ? ` · total ${clp(l.read.total)}` : ''}
                  {!l.read.items.length && l.read.total === null ? 'No encontré montos' : ''}
                </span>
              </span>
            </div>
          ))}
          {lineas.length > 0 && (
            <div className="seg small" role="group" aria-label="Qué agregar de cada foto">
              <button aria-pressed={soloTotal} onClick={() => setSoloTotal(true)}>Solo el total</button>
              <button aria-pressed={!soloTotal} onClick={() => setSoloTotal(false)}>Cada línea</button>
            </div>
          )}
          {repetidos > 0 && <div className="card-sub" style={{ padding: 0 }}>{repetidos === 1 ? 'Un gasto aparecía' : `${repetidos} gastos aparecían`} en dos fotos: se cuenta una vez.</div>}
          {vacias > 0 && <div className="notice" style={{ background: 'var(--warn-bg)', color: 'var(--warn-ink)' }}>En {vacias === 1 ? 'una foto' : `${vacias} fotos`} no encontré montos. Prueba con más luz, de más cerca y con la boleta derecha.</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn" onClick={() => setLeidas(null)}>Descartar</button>
            <button className="btn primary block" disabled={!lineas.length} onClick={() => { onLines(lineas); setLeidas(null); }}>
              Agregar {lineas.length} {lineas.length === 1 ? 'gasto' : 'gastos'} a la lista
            </button>
          </div>
        </div>
      ) : (
        <div className="photo-card">
          <div className="photo-card-head">
            <span className="photo-card-ico"><Icon name="camera" size={20} stroke={2.2} /></span>
            <strong>Desde capturas o boletas</strong>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
            <button type="button" className="btn" onClick={() => files.current?.click()}><Icon name="image" size={18} />Subir fotos</button>
            <button type="button" className="btn" onClick={() => camera.current?.click()}><Icon name="camera" size={18} />Tomar foto</button>
          </div>
        </div>
      )}
      {error && <div className="alert" role="alert">{error}</div>}
    </div>
  );
}
