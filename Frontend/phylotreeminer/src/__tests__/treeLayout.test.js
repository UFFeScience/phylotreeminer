import { describe, it, expect } from 'vitest'
import {
  PX_POR_FOLHA,
  contarFolhas,
  alturaDoLayout,
  rotuloDeSuporte,
  calcularAjusteDeVisao,
  limitesDoLayout,
} from '../components/analysis/Tree/treeLayout'

// Árvore degenerada ("pente") com n folhas: a forma não importa para a contagem.
const arvoreComFolhas = (n) => {
  let no = { name: 'f0' }
  for (let i = 1; i < n; i++) no = { name: `Inner${i}`, children: [no, { name: `f${i}` }] }
  return no
}

describe('treeLayout — altura por folha (A-01, A-02)', () => {
  it('conta folhas', () => {
    expect(contarFolhas(arvoreComFolhas(1))).toBe(1)
    expect(contarFolhas(arvoreComFolhas(51))).toBe(51)
    expect(contarFolhas(null)).toBe(0)
  })

  it('51 folhas (VARV-52) recebem >= 16 px por folha, mesmo com 100 nós', () => {
    const altura = alturaDoLayout(575, 51)
    expect(altura / 51).toBeGreaterThanOrEqual(PX_POR_FOLHA)
    // 51 folhas + 49 internos = 100 nós: o penhasco antigo (`nodeCount > 100`).
    expect(altura).toBe(51 * PX_POR_FOLHA)
  })

  it('51 e 52 táxons seguem o mesmo critério, sem degrau', () => {
    const a51 = alturaDoLayout(575, 51)
    const a52 = alturaDoLayout(575, 52)
    expect(a52 - a51).toBe(PX_POR_FOLHA)
    expect(a52 / a51).toBeLessThan(1.05)
  })

  it('árvore pequena mantém a altura do contêiner', () => {
    expect(alturaDoLayout(575, 20)).toBe(575)
    expect(alturaDoLayout(575, 35)).toBe(575)
  })

  it('é monótona no número de folhas', () => {
    let anterior = 0
    for (let n = 1; n <= 300; n++) {
      const h = alturaDoLayout(575, n)
      expect(h).toBeGreaterThanOrEqual(anterior)
      anterior = h
    }
  })
})

describe('treeLayout — rótulo de suporte inteiro', () => {
  it('"100.00" vira "100" e valores percentuais arredondam', () => {
    expect(rotuloDeSuporte('100.00')).toBe('100')
    expect(rotuloDeSuporte('87.50')).toBe('87.5')
    // Não arredonda: 99.6 não pode aparecer como o limiar UFBoot = 100.
    expect(rotuloDeSuporte('99.6')).toBe('99.6')
    expect(rotuloDeSuporte('95')).toBe('95')
  })

  it('probabilidades (0 a 1) e textos não numéricos ficam como estão', () => {
    expect(rotuloDeSuporte('0.95')).toBe('0.95')
    expect(rotuloDeSuporte('87.3/95')).toBe('87.3/95')
    expect(rotuloDeSuporte('Inner12')).toBe('Inner12')
    expect(rotuloDeSuporte('')).toBe('')
    expect(rotuloDeSuporte(undefined)).toBeUndefined()
  })
})

describe('treeLayout — enquadramento (Fit ao abrir)', () => {
  it('sem tamanho de <svg> não enquadra', () => {
    expect(calcularAjusteDeVisao({ x0: 0, x1: 100, y0: 0, y1: 100 }, 0, 0)).toBeNull()
    expect(calcularAjusteDeVisao(null, 800, 600)).toBeNull()
  })

  it('desenho que cabe fica em escala 1 (não amplia)', () => {
    const ajuste = calcularAjusteDeVisao({ x0: 0, x1: 400, y0: 0, y1: 300 }, 1000, 700)
    expect(ajuste.k).toBe(1)
  })

  it('desenho alto reduz até caber, com a raiz à esquerda e tudo dentro da vista', () => {
    const limites = { x0: -20, x1: 900, y0: -10, y1: 830 }
    const { k, x, y } = calcularAjusteDeVisao(limites, 1000, 675)
    expect(k).toBeLessThan(1)
    expect(k * (limites.y1 - limites.y0)).toBeLessThanOrEqual(675 - 48 + 1e-9)
    // cantos do desenho dentro do <svg>
    expect(x + k * limites.x0).toBeGreaterThanOrEqual(0)
    expect(x + k * limites.x1).toBeLessThanOrEqual(1000)
    expect(y + k * limites.y0).toBeGreaterThanOrEqual(0)
    expect(y + k * limites.y1).toBeLessThanOrEqual(675)
  })

  it('limites do layout linear cobrem os rótulos das folhas e dos nós internos', () => {
    const nos = [
      { x: 0, y: 0, children: [1] },
      { x: 100, y: 400 },
      { x: 300, y: 500 },
    ]
    const l = limitesDoLayout(nos, 'linear', { rotuloFolha: 100, rotuloInterno: 30 }, 0)
    expect(l).toEqual({ x0: -30, x1: 600, y0: -10, y1: 310 })
  })

  it('limites do layout radial são simétricos em torno do centro', () => {
    const l = limitesDoLayout([], 'radial', { rotuloFolha: 50, rotuloInterno: 0 }, 200)
    expect(l).toEqual({ x0: -250, x1: 250, y0: -250, y1: 250 })
  })
})
