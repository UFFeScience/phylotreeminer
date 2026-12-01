import { describe, it, expect, vi, afterEach } from 'vitest'
import { request, textoDeErro, ApiError } from '../services/http'

// G-01 / P0-1: o backend usa mais de um formato de corpo de erro. O 503 real do
// Neo4j é `{"detail": {"connected": false, "message": "..."}}`
// (`Backend/src/routers/neo4j_router.py::_neo4j_indisponivel`); a versão
// anterior pegava `detail` inteiro e o texto virava "[object Object]".

function respostaDeErro(status, corpo) {
  return {
    ok: false,
    status,
    json: () => (corpo === undefined ? Promise.reject(new Error('sem corpo')) : Promise.resolve(corpo)),
  }
}

async function erroDe(status, corpo) {
  globalThis.fetch = vi.fn(() => Promise.resolve(respostaDeErro(status, corpo)))
  try {
    await request('/api/qualquer')
  } catch (e) {
    return e
  }
  throw new Error('request deveria ter lançado')
}

describe('textoDeErro — formatos de corpo de erro do backend', () => {
  it('detail como texto', () => {
    expect(textoDeErro({ detail: 'Consulta não fornecida' }, 400)).toBe('Consulta não fornecida')
  })

  it('detail como objeto com message (o 503 real do Neo4j)', () => {
    const corpo = {
      detail: { connected: false, message: 'Neo4j indisponível. Tente novamente em instantes.' },
    }
    expect(textoDeErro(corpo, 503)).toBe('Neo4j indisponível. Tente novamente em instantes.')
  })

  it('message no nível de cima', () => {
    expect(textoDeErro({ connected: false, message: 'fora do ar' }, 503)).toBe('fora do ar')
  })

  it('detail como lista de {loc, msg} (422 do FastAPI)', () => {
    const corpo = {
      detail: [
        { loc: ['header', 'x-user-id'], msg: 'Field required' },
        { loc: ['body', 'query'], msg: 'Field required' },
      ],
    }
    expect(textoDeErro(corpo, 422)).toBe('Field required; Field required')
  })

  it('sem corpo útil cai em "HTTP <status>"', () => {
    expect(textoDeErro(null, 500)).toBe('HTTP 500')
    expect(textoDeErro({}, 502)).toBe('HTTP 502')
    expect(textoDeErro({ detail: { connected: false } }, 503)).toBe('HTTP 503')
  })

  it('nunca devolve "[object Object]"', () => {
    const corpos = [
      { detail: { connected: false } },
      { detail: { a: { b: 1 } } },
      { detail: [{ loc: ['x'] }] },
      { message: { aninhado: true } },
    ]
    for (const corpo of corpos) {
      expect(textoDeErro(corpo, 500)).not.toContain('[object Object]')
    }
  })
})

describe('request — ApiError carrega o texto e o status', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('503 com detail objeto: mensagem legível, status e detalhe preservados', async () => {
    const corpo = {
      detail: { connected: false, message: 'Neo4j indisponível. Tente novamente em instantes.' },
    }
    const erro = await erroDe(503, corpo)

    expect(erro).toBeInstanceOf(ApiError)
    expect(erro.message).toBe('Neo4j indisponível. Tente novamente em instantes.')
    expect(erro.message).not.toContain('[object Object]')
    expect(erro.status).toBe(503)
    expect(erro.isServiceUnavailable).toBe(true)
    // `detail` continua o valor cru: `datacaoDeDivergencia.js` lê a lista do 422.
    expect(erro.detail).toEqual(corpo.detail)
  })

  it('400 com detail texto', async () => {
    const erro = await erroDe(400, { detail: 'X-User-ID header missing' })
    expect(erro.message).toBe('X-User-ID header missing')
    expect(erro.isServiceUnavailable).toBe(false)
  })

  it('corpo que não é JSON cai em "HTTP <status>"', async () => {
    const erro = await erroDe(500, undefined)
    expect(erro.message).toBe('HTTP 500')
  })
})
