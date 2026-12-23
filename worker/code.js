// Codes de salon : 6 lettres sans I ni O, faciles à dicter.
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const CODE = /^[A-HJ-NP-Z]{3}-[A-HJ-NP-Z]{3}$/;
export function newCode() {
  const s = [...crypto.getRandomValues(new Uint32Array(6))].map((n) => LETTERS[n % LETTERS.length]).join('');
  return `${s.slice(0, 3)}-${s.slice(3)}`;
}
