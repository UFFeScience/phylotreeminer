/**
 * Geometria do visualizador de árvore (P0-4, A-01..A-04): funções puras, sem
 * D3 e sem DOM, para que o critério de legibilidade seja testável.
 *
 * Nada aqui toca o parser de Newick, a topologia, os comprimentos de ramo ou o
 * suporte: só diz QUANTO ESPAÇO desenhar e COMO ENQUADRAR o desenho. O rótulo
 * de suporte é formatado só para exibição; o dado (o nome do nó) não muda.
 */

/** Altura mínima por folha, em px de layout (fonte de 12 px + folga). */
export const PX_POR_FOLHA = 16;

/**
 * A partir de quantas folhas o desenho troca detalhe por desempenho (raio
 * menor, sem realce dos nós internos). Só isso: o TAMANHO do layout não depende
 * deste limiar. Antes o critério era `nodeCount > 100`, e uma árvore de
 * exatamente 100 nós (VARV-52: 51 folhas) caía do lado "pequeno", enquanto uma
 * de 101 crescia 6x (A-02).
 */
export const FOLHAS_ARVORE_GRANDE = 150;

export const RAIO_FOLHA = 4;
export const RAIO_NO_INTERNO = 3;
export const RAIO_NO_CAMINHO = 5;
export const RAIO_NO_SELECIONADO = 6;

/** Número de folhas de uma árvore `{ children: [...] }` (a raiz sozinha conta como 1). */
export function contarFolhas(no) {
  if (!no) return 0;
  if (!no.children || no.children.length === 0) return 1;
  let total = 0;
  for (const filho of no.children) total += contarFolhas(filho);
  return total;
}

/**
 * Altura do layout em px: a do contêiner, ou 16 px por folha se isso for
 * maior. Contínua no número de folhas, sem degrau.
 *
 * @param {number} alturaDisponivel - altura útil do contêiner (sem as margens)
 * @param {number} nFolhas
 */
export function alturaDoLayout(alturaDisponivel, nFolhas) {
  return Math.max(alturaDisponivel, nFolhas * PX_POR_FOLHA);
}

/**
 * Rótulo de suporte de um nó INTERNO, para exibição: valor numérico a partir
 * de 1 perde só os zeros à direita ("100.00" -> "100", "87.50" -> "87.5"),
 * sem arredondar — "99.6" exibido como "100" faria um ramo parecer ter
 * UFBoot = 100, que é o limiar das faixas do artigo. Probabilidade (0 a 1) e
 * qualquer texto que não seja só um número (ex.: "87.3/95", "Inner12") ficam
 * como estão. O nome do nó, que é o dado, não é alterado.
 */
export function rotuloDeSuporte(nome) {
  if (typeof nome !== 'string') return nome;
  const texto = nome.trim();
  if (!/^\d+(\.\d+)?$/.test(texto)) return nome;
  const valor = Number(texto);
  return valor >= 1 ? String(valor) : nome;
}

/** Largura estimada de um rótulo de `nChars` caracteres em fonte de 12 px. */
export function larguraEstimadaDoRotulo(nChars) {
  return nChars * 7 + 12;
}

/**
 * Transformação (translate + scale) que enquadra `limites` na área do `<svg>`,
 * com o início do desenho à esquerda e centrado na vertical. Nunca amplia
 * (`k` <= `escalaMaxima`, por padrão 1): uma árvore pequena fica no tamanho
 * natural.
 *
 * @param {{x0:number,x1:number,y0:number,y1:number}} limites - em coordenadas do desenho
 * @param {number} larguraSvg
 * @param {number} alturaSvg
 * @param {{preenchimento?:number, escalaMaxima?:number}} [opcoes]
 * @returns {{k:number,x:number,y:number}|null} `null` se o <svg> ainda não tem tamanho
 */
export function calcularAjusteDeVisao(limites, larguraSvg, alturaSvg, opcoes = {}) {
  const { preenchimento = 24, escalaMaxima = 1 } = opcoes;
  if (!limites || !(larguraSvg > 0) || !(alturaSvg > 0)) return null;
  const larguraDoDesenho = Math.max(limites.x1 - limites.x0, 1);
  const alturaDoDesenho = Math.max(limites.y1 - limites.y0, 1);
  const k = Math.min(
    escalaMaxima,
    (larguraSvg - 2 * preenchimento) / larguraDoDesenho,
    (alturaSvg - 2 * preenchimento) / alturaDoDesenho,
  );
  const escala = Math.max(k, 0.01);
  return {
    k: escala,
    x: preenchimento - escala * limites.x0,
    y: (alturaSvg - escala * alturaDoDesenho) / 2 - escala * limites.y0,
  };
}

/**
 * Limites do desenho, em coordenadas do `<g>`, para `calcularAjusteDeVisao`.
 *
 * @param {Array<{x:number,y:number,children?:any}>} nos - `root.descendants()` já posicionados
 * @param {'linear'|'radial'} layoutType
 * @param {{rotuloFolha:number, rotuloInterno:number, legenda?:number}} largura - larguras estimadas dos rótulos
 * @param {number} raio - raio do layout radial
 */
export function limitesDoLayout(nos, layoutType, largura, raio) {
  const extra = largura.legenda || 0;
  if (layoutType === 'radial') {
    const r = raio + largura.rotuloFolha;
    return { x0: -r, x1: r + extra, y0: -r, y1: r };
  }
  let yMin = Infinity;
  let yMax = -Infinity;
  let xMax = 0;
  for (const no of nos) {
    if (no.x < yMin) yMin = no.x;
    if (no.x > yMax) yMax = no.x;
    if (no.y > xMax) xMax = no.y;
  }
  return {
    x0: -largura.rotuloInterno,
    x1: xMax + largura.rotuloFolha + extra,
    y0: yMin - 10,
    y1: yMax + 10,
  };
}
