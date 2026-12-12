// Ordenação numérica de códigos PGC: segmento a segmento, como números.
// Garante 31.1.0009 < 31.1.0010 < 31.1.0100 < 31.1.10000 (a ordem alfabética falharia).
export function codigoSortKey(codigo: string): number[] {
  return codigo.split('.').map((s) => parseInt(s, 10) || 0);
}

export function compareCodigos(a: string, b: string): number {
  const ka = codigoSortKey(a);
  const kb = codigoSortKey(b);
  const len = Math.max(ka.length, kb.length);
  for (let i = 0; i < len; i++) {
    const va = ka[i] ?? -1;
    const vb = kb[i] ?? -1;
    if (va !== vb) return va - vb;
  }
  return 0;
}

// Sugestão do próximo código livre sob um pai: maior existente + 1, com padding de 4 dígitos.
// Ex: filhos 31.1.0001 e 31.1.0099 → sugere 31.1.0100. Sem limite rígido (9999 → 10000).
export function nextChildCode(parentCode: string, existingChildCodes: string[]): string {
  let max = 0;
  for (const code of existingChildCodes) {
    const parts = code.split('.');
    const last = parseInt(parts[parts.length - 1], 10);
    if (!Number.isNaN(last) && last > max) max = last;
  }
  const next = max + 1;
  return `${parentCode}.${String(next).padStart(4, '0')}`;
}

export const CODIGO_FORMAT_REGEX = /^\d{1,2}(\.\d{1,4}){0,3}$/;
