/** Personajes para la imagen de perfil: [clave guardada en la base, emoji, nombre]. */
export const CHARACTERS: [string, string, string][] = [
  ['gato', '🐱', 'Gato'], ['perro', '🐶', 'Perro'], ['zorro', '🦊', 'Zorro'], ['panda', '🐼', 'Panda'],
  ['koala', '🐨', 'Koala'], ['leon', '🦁', 'León'], ['tigre', '🐯', 'Tigre'], ['oso', '🐻', 'Oso'],
  ['conejo', '🐰', 'Conejo'], ['mono', '🐵', 'Mono'], ['rana', '🐸', 'Rana'], ['cerdo', '🐷', 'Chancho'],
  ['vaca', '🐮', 'Vaca'], ['pollito', '🐥', 'Pollito'], ['pinguino', '🐧', 'Pingüino'], ['buho', '🦉', 'Búho'],
  ['tortuga', '🐢', 'Tortuga'], ['pulpo', '🐙', 'Pulpo'], ['ballena', '🐳', 'Ballena'], ['unicornio', '🦄', 'Unicornio'],
  ['dinosaurio', '🦖', 'Dinosaurio'], ['robot', '🤖', 'Robot'], ['alien', '👽', 'Alien'], ['fantasma', '👻', 'Fantasma'],
];
const BY_KEY = new Map(CHARACTERS.map(([k, e]) => [k, e]));

/** El emoji de un personaje, o undefined si no eligió (o la clave ya no existe). */
export const characterEmoji = (key?: string | null) => (key ? BY_KEY.get(key) : undefined);
