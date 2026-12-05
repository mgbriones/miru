import type { IconKey } from '../core';

export interface Theme {
  id: string;
  name: string;
  primary: string;
  bg: string;
  accent: string;
}

export const THEMES: Theme[] = [
  { id: 'grafito', name: 'Grafito', primary: '#16171b', bg: '#f3f2ee', accent: '#2f6fed' },
  { id: 'oceano', name: 'Océano', primary: '#12355b', bg: '#eef3f8', accent: '#1f6fd1' },
  { id: 'bosque', name: 'Bosque', primary: '#1e3b2f', bg: '#eff4ef', accent: '#2b7d52' },
  { id: 'ciruela', name: 'Ciruela', primary: '#3b1f4a', bg: '#f5f0f7', accent: '#7d45c4' },
  { id: 'terracota', name: 'Terracota', primary: '#6b2e1f', bg: '#f8f1ec', accent: '#c24e25' },
  { id: 'medianoche', name: 'Medianoche', primary: '#1b1f3b', bg: '#f0f1f8', accent: '#4c58db' },
  { id: 'vino', name: 'Vino', primary: '#5a1a2c', bg: '#f8eff1', accent: '#b8355a' },
  { id: 'petroleo', name: 'Petróleo', primary: '#0f3d44', bg: '#edf5f5', accent: '#0b7f91' },
];

export const themeById = (id: string) => THEMES.find((t) => t.id === id) ?? THEMES[0];

/** Colores para tipos de gasto: [color, tinte, nombre]. */
export const SWATCHES: [string, string, string][] = [
  ['#2f6fed', '#e6eefd', 'Azul'], ['#7a4ce0', '#efe9fc', 'Morado'], ['#c77800', '#fdf2dd', 'Ámbar'],
  ['#0f8fa3', '#dff3f6', 'Turquesa'], ['#e2543a', '#fde9e4', 'Coral'], ['#8a6a3b', '#f3ece1', 'Café'],
  ['#d23f83', '#fbe6f0', 'Rosado'], ['#2f8a3c', '#e3f3e5', 'Verde'], ['#5e636b', '#ecebe8', 'Gris'],
];

/** Colores para integrantes. */
export const PEOPLE_COLORS = ['#2f6fed', '#e2543a', '#0f8fa3', '#7a4ce0', '#d23f83', '#8a6a3b', '#2f8a3c', '#c77800'];

export const ICON_CHOICES: [IconKey, string][] = [
  ['super', 'Carro de compras'], ['arriendo', 'Casa'], ['servicios', 'Rayo'], ['transporte', 'Auto'],
  ['salidas', 'Cubiertos'], ['hogar', 'Sillón'], ['salud', 'Corazón'], ['viaje', 'Avión'],
  ['mascota', 'Huella'], ['educacion', 'Libro'], ['regalo', 'Regalo'], ['ropa', 'Polera'],
  ['suscripciones', 'Pantalla'], ['cafe', 'Taza'], ['deporte', 'Pesas'], ['otros', 'Puntos'],
];
