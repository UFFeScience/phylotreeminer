import { describe, it, expect } from 'vitest'
import {
  ROTULOS_DO_GRAFO,
  ROTULO_OUTROS,
  PALETA_DO_GRAFO,
  rotuloDoGrafo,
  estiloDoNo,
  legendaDoGrafo,
} from '../components/analysis/graphStyle'
import { razaoDeContraste } from '../utils/contraste'

describe('graphStyle — cor e forma por rótulo do nó (P0-3, Gr-06)', () => {
  it('a paleta é determinística: a mesma entrada dá o mesmo estilo', () => {
    for (const rotulo of ROTULOS_DO_GRAFO) {
      expect(estiloDoNo(rotulo)).toEqual(estiloDoNo(rotulo))
      expect(estiloDoNo(rotulo).color.background).toBe(PALETA_DO_GRAFO[rotulo])
    }
  })

  it('cada rótulo conhecido tem cor E forma próprias', () => {
    const cores = ROTULOS_DO_GRAFO.map((r) => estiloDoNo(r).color.background)
    const formas = ROTULOS_DO_GRAFO.map((r) => estiloDoNo(r).shape)
    expect(new Set(cores).size).toBe(ROTULOS_DO_GRAFO.length)
    // "dot" também é a forma de "Other" e de Subtree; entre os cinco rótulos
    // conhecidos nenhuma forma se repete (segundo canal para daltonismo).
    expect(new Set(formas).size).toBe(ROTULOS_DO_GRAFO.length)
  })

  it('contraste de toda cor de preenchimento contra branco é >= 3:1', () => {
    for (const [rotulo, cor] of Object.entries(PALETA_DO_GRAFO)) {
      expect(razaoDeContraste(cor, '#ffffff'), rotulo).toBeGreaterThanOrEqual(3)
    }
  })

  it('rótulo desconhecido (ou ausente) cai em "Other"', () => {
    expect(rotuloDoGrafo('User')).toBe(ROTULO_OUTROS)
    expect(rotuloDoGrafo(undefined)).toBe(ROTULO_OUTROS)
    expect(rotuloDoGrafo('toString')).toBe(ROTULO_OUTROS)
    expect(estiloDoNo('User').color.background).toBe(PALETA_DO_GRAFO[ROTULO_OUTROS])
  })

  it('legenda: só os rótulos presentes, na ordem da hierarquia, "Other" por último', () => {
    const nos = [
      { id: 1, label: 'Qualifier' },
      { id: 2, label: 'Tree' },
      { id: 3, label: 'User' },
      { id: 4, label: 'Qualifier' },
    ]
    const legenda = legendaDoGrafo(nos)
    expect(legenda.map((i) => [i.rotulo, i.contagem])).toEqual([
      ['Tree', 1],
      ['Qualifier', 2],
      ['Other', 1],
    ])
    expect(legenda[0].cor).toBe(PALETA_DO_GRAFO.Tree)
  })

  it('legenda de grafo vazio ou indefinido é vazia', () => {
    expect(legendaDoGrafo([])).toEqual([])
    expect(legendaDoGrafo(undefined)).toEqual([])
  })
})

describe("tooltipDeLinhas", () => {
  it("monta elementos, com o conteúdo como texto e não como HTML", async () => {
    const { tooltipDeLinhas } = await import("../components/analysis/graphStyle");
    const el = tooltipDeLinhas([
      [null, "Tree"],
      ["Name", "<img src=x onerror=alert(1)>"],
    ]);
    expect(el.querySelectorAll("b")).toHaveLength(2);
    expect(el.querySelector("img")).toBeNull();
    expect(el.textContent).toBe("TreeName: <img src=x onerror=alert(1)>");
  });
});
