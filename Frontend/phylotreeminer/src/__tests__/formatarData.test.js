import { describe, it, expect } from 'vitest'
import { formatarDataHora, formatarHora } from '../utils/formatarData'

describe('formatarDataHora — ISO 8601, igual em qualquer máquina (G-04, P0-9)', () => {
  it('instante com Z sai em UTC, sem depender do fuso do navegador', () => {
    expect(formatarDataHora('2026-10-16T16:54:53Z')).toBe('2026-10-16 16:54 UTC')
    expect(formatarDataHora('2026-10-16T16:54:53.123456Z')).toBe('2026-10-16 16:54 UTC')
  })

  it('offset explícito é convertido para UTC', () => {
    expect(formatarDataHora('2026-10-16T18:54:53+02:00')).toBe('2026-10-16 16:54 UTC')
    expect(formatarDataHora('2026-10-16T13:54:53-0300')).toBe('2026-10-16 16:54 UTC')
  })

  it('texto SEM zona (hora local do servidor) não ganha rótulo de zona nem é deslocado', () => {
    expect(formatarDataHora('2026-09-01T17:07:50')).toBe('2026-09-01 17:07')
    expect(formatarDataHora('2026-09-01T17:07:50.123456')).toBe('2026-09-01 17:07')
    expect(formatarDataHora('2026-09-01 17:07:50')).toBe('2026-09-01 17:07')
  })

  it('época em milissegundos e objeto Date', () => {
    const ms = Date.UTC(2026, 9, 16, 16, 54, 53)
    expect(formatarDataHora(ms)).toBe('2026-10-16 16:54 UTC')
    expect(formatarDataHora(new Date(ms))).toBe('2026-10-16 16:54 UTC')
  })

  it('"01/09/2026" deixa de ser ambíguo: ano-mês-dia, sempre', () => {
    expect(formatarDataHora('2026-09-01T00:00:00Z')).toBe('2026-09-01 00:00 UTC')
  })

  it('vazio ou inválido vira "—", nunca "Invalid Date"', () => {
    for (const v of [null, undefined, '', 'ontem', 'NaN']) {
      expect(formatarDataHora(v)).toBe('—')
    }
  })
})

describe('formatarHora', () => {
  it('hora do dia com segundos', () => {
    expect(formatarHora('2026-10-16T16:54:53Z')).toBe('16:54:53 UTC')
    expect(formatarHora('2026-09-01T17:07:50')).toBe('17:07:50')
    expect(formatarHora(null)).toBe('—')
  })
})
