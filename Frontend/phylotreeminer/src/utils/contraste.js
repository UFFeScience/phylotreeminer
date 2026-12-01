/**
 * Razão de contraste WCAG 2.x entre duas cores (função pura).
 *
 * Usada nos testes que seguram a legibilidade dos pares de cor de `themes.js`
 * e da paleta do grafo (P0-3, P0-7): texto pequeno precisa de 4,5:1 (AA) e
 * elemento gráfico de 3:1.
 */

function canalLinear(canal) {
  const c = canal / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Aceita `#rgb` ou `#rrggbb`; devolve `[r, g, b]` em 0..255. */
export function hexParaRgb(hex) {
  let h = String(hex).trim().replace(/^#/, '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(h)) {
    throw new Error(`invalid hexadecimal color: ${hex}`);
  }
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

/** Luminância relativa (0 = preto, 1 = branco). */
export function luminanciaRelativa(hex) {
  const [r, g, b] = hexParaRgb(hex).map(canalLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Razão de contraste entre duas cores, de 1 (iguais) a 21 (preto sobre branco). */
export function razaoDeContraste(corA, corB) {
  const la = luminanciaRelativa(corA);
  const lb = luminanciaRelativa(corB);
  const [maior, menor] = la >= lb ? [la, lb] : [lb, la];
  return (maior + 0.05) / (menor + 0.05);
}
