import { describe, it, expect } from 'vitest'
import {
  paresDeCor,
  estiloDeTag,
  corDoTextoSecundario,
  corDeDestaqueAmbar,
  temaDeContraste,
} from '../themes'
import { razaoDeContraste } from '../utils/contraste'
import { BADGES_CRUZAMENTO } from '../components/analysis/cruzamentoDeRobustez'

// P0-7 / R-04: axe-core 4.10.2 mediu "robust on both" a 2,2:1, "discordant" a
// 1,82:1, "robust ×N" a 3,37:1 e o texto secundário a 3,36:1. O mínimo AA para
// texto pequeno é 4,5:1.
const AA_TEXTO_PEQUENO = 4.5

describe('razaoDeContraste (WCAG)', () => {
  it('preto sobre branco = 21 e cores iguais = 1', () => {
    expect(razaoDeContraste('#000000', '#ffffff')).toBeCloseTo(21, 5)
    expect(razaoDeContraste('#336699', '#336699')).toBeCloseTo(1, 5)
  })

  it('reproduz as medidas do axe nos pares ANTIGOS (a função mede o que o axe mediu)', () => {
    expect(razaoDeContraste('#52c41a', '#f6ffed')).toBeCloseTo(2.2, 1)
    expect(razaoDeContraste('#faad14', '#fffbe6')).toBeCloseTo(1.82, 1)
    expect(razaoDeContraste('#8c8c8c', '#ffffff')).toBeCloseTo(3.36, 1)
  })

  it('aceita #rgb e rejeita lixo', () => {
    expect(razaoDeContraste('#000', '#fff')).toBeCloseTo(21, 5)
    expect(() => razaoDeContraste('azul', '#fff')).toThrow()
  })
})

describe('themes.js — pares de cor das telas de captura', () => {
  it.each(Object.entries(paresDeCor))('%s: texto sobre fundo >= 4,5:1', (nome, par) => {
    expect(razaoDeContraste(par.texto, par.fundo), nome).toBeGreaterThanOrEqual(AA_TEXTO_PEQUENO)
  })

  it('texto secundário sobre branco e sobre o fundo âmbar dos alertas >= 4,5:1', () => {
    expect(razaoDeContraste(corDoTextoSecundario, '#ffffff')).toBeGreaterThanOrEqual(AA_TEXTO_PEQUENO)
    expect(razaoDeContraste(corDoTextoSecundario, '#fffbe6')).toBeGreaterThanOrEqual(AA_TEXTO_PEQUENO)
  })

  it('destaque âmbar sobre branco >= 4,5:1', () => {
    expect(razaoDeContraste(corDeDestaqueAmbar, '#ffffff')).toBeGreaterThanOrEqual(AA_TEXTO_PEQUENO)
  })

  it('link e botão primário do painel: azul sobre branco e branco sobre o azul >= 4,5:1', () => {
    const azul = temaDeContraste.token.colorPrimary
    expect(razaoDeContraste(azul, '#ffffff')).toBeGreaterThanOrEqual(AA_TEXTO_PEQUENO)
    expect(temaDeContraste.token.colorLink).toBe(azul)
  })

  it('todo badge de leitura cruzada tem um par de cor, e "discordant" difere de "robust on both"', () => {
    for (const chave of Object.keys(BADGES_CRUZAMENTO)) {
      expect(paresDeCor[chave], chave).toBeDefined()
    }
    expect(paresDeCor.discordante.texto).not.toBe(paresDeCor.concordante.texto)
    expect(paresDeCor.discordante.fundo).not.toBe(paresDeCor.concordante.fundo)
  })

  it('estiloDeTag devolve o par como style e undefined para chave desconhecida', () => {
    expect(estiloDeTag('discordante')).toEqual({
      color: paresDeCor.discordante.texto,
      background: paresDeCor.discordante.fundo,
      borderColor: paresDeCor.discordante.borda,
    })
    expect(estiloDeTag('nao_existe')).toBeUndefined()
  })
})
