import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// P0-9 / G-03: a interface é em INGLÊS (DEC-084, DEC-150) e uma captura de
// artigo não pode trazer palavras em português. Este teste varre os arquivos
// das telas que vão para as capturas, sem os comentários (que são em português
// por convenção do projeto), atrás de termos que já apareceram misturados.
// P1-11: a varredura cobre todos os `.js`/`.jsx` de `src/` (fora de `__tests__`).

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const semComentarios = (txt) =>
  txt
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/([^:'"`])\/\/.*$/gm, '$1')
    // Mensagens de console não são texto de tela.
    .replace(/^\s*console\.\w+\(.*$/gm, '')

const listarFontes = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) return e.name === '__tests__' ? [] : listarFontes(p)
    return /\.jsx?$/.test(e.name) ? [p] : []
  })

const ARQUIVOS = listarFontes(SRC).map((p) => path.relative(SRC, p).split(path.sep).join('/'))

// Termos (e fragmentos) vistos em português nas telas das capturas.
const PROIBIDOS = [
  /\bTodos\b/,
  /\bmais\.\.\./,
  /\bitens\b/,
  /Desconnected/,
  /Comprimento do ramo/,
  /Nucleot[ií]deo/,
  /Erro de Conex/,
  /Erro ao /,
  /message="Erro"/,
  /Nenhum[a]? /,
  /N[ãa]o foi poss[ií]vel/,
  /N[ãa]o [ée] poss[ií]vel/,
  /Por favor/,
  /muito grande/,
  /\badicionais\b/,
  /Reconstru[ií]da/,
  /Declarada pelo/,
  /dura[çc][ãa]o indeterminada/,
  /[áàâãéêíóôõúç]rvore\(s\)/,
  /sequências processadas/,
  /Acompanhe o progresso/,
  /Tente novamente/,
  /Filtrar por/,
  /\bcopiado\b/,
  /prefixo truncado/,
  /Performance do Sistema/,
  /\bBruto\b/,
  /acima do limite/,
  /inv[áa]lida/,
  /Copiar JSON/,
]

// `itens` é nome de variável nestes arquivos (não texto de tela); o bloco P1-11 cobre os literais.
const COM_IDENTIFICADOR_ITENS = new Set([
  'components/analysis/DeepAnalysis.jsx',
  'components/analysis/DivergenceDates.jsx',
  'components/analysis/Tree/GeographicDistribution.jsx',
  'components/analysis/motivoDaRecusa.js',
  'components/displayData/ProvenanceView.jsx',
  'components/displayData/utils/naoDeterminismo.js',
])

// Datas: um formato só (`utils/formatarData.js`), nada de `pt-BR`/`en-US`.
const ARQUIVOS_COM_DATA = [
  'components/displayData/projectsTableView.jsx',
  'components/displayData/projectsCardsView.jsx',
  'components/displayData/SystemHealth.jsx',
  'components/displayData/ProvenanceView.jsx',
]

describe('idioma de todos os fontes de src (P0-9, P1-11)', () => {
  it('há arquivos para varrer', () => {
    expect(ARQUIVOS.length).toBeGreaterThan(90)
  })

  it.each(ARQUIVOS)('%s não traz termos em português', (arquivo) => {
    const texto = semComentarios(fs.readFileSync(path.join(SRC, arquivo), 'utf8'))
    const achados = PROIBIDOS.filter(
      (re) => !(re.source === '\\bitens\\b' && COM_IDENTIFICADOR_ITENS.has(arquivo)) && re.test(texto),
    ).map(String)
    expect(achados).toEqual([])
  })

  it.each(ARQUIVOS_COM_DATA)('%s formata data pelo helper ISO', (arquivo) => {
    const texto = semComentarios(fs.readFileSync(path.join(SRC, arquivo), 'utf8'))
    expect(texto).not.toMatch(/toLocale(Date|Time)?String\(/)
    expect(texto).not.toMatch(/['"](pt-BR|en-US)['"]/)
    expect(texto).toMatch(/formatarDataHora|formatarHora/)
  })

  it('o Modal do grafo usa `open`, não o `visible` depreciado', () => {
    const texto = semComentarios(
      fs.readFileSync(path.join(SRC, 'components/analysis/GraphVisualization.jsx'), 'utf8'),
    )
    expect(texto).not.toMatch(/\bvisible=\{/)
  })
})

// P1-11 (G-03, G-04): TODOS os .jsx de `src/`, não só a lista acima. Procura,
// em texto de tela (literais entre aspas e texto de JSX, sem comentários nem
// console), acento ou palavra comum do português. Uma tela nova em português
// reprova aqui.
const listarJsx = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) return e.name === '__tests__' ? [] : listarJsx(p)
    return e.name.endsWith('.jsx') ? [p] : []
  })

const PT = /[áàâãéêíóôõúç]|\b(Erro|Nenhum|Nenhuma|não|Não|Carregando|Salvar|Executar|Selecione|Digite|Sucesso|Falha|Voltar|Fechar|Buscar|Pesquisar|Adicionar|Remover|Conectado|Desconectado|Memória|Próxima|Anterior|Por favor|linhas|colunas|vazio|vazia|correspondem|filtro|arquivo|Arquivo|Aguarde|Ferramenta)\b/
const SEGMENTO = /"[^"\n]{3,}"|'[^'\n]{3,}'|`[^`\n]{3,}`|>[^<>{}\n]{3,}<|^\s*[A-Za-zÀ-ÿ][^<>{}=;()]{6,}$/g

describe('idioma de todos os .jsx (P1-11)', () => {
  const todos = listarJsx(SRC).map((p) => path.relative(SRC, p))

  it('há arquivos para varrer', () => {
    expect(todos.length).toBeGreaterThan(40)
  })

  it.each(todos)('%s não traz texto de tela em português', (arquivo) => {
    const texto = semComentarios(fs.readFileSync(path.join(SRC, arquivo), 'utf8'))
    const achados = []
    texto.split('\n').forEach((linha, i) => {
      for (const seg of linha.match(SEGMENTO) || []) {
        if (PT.test(seg)) achados.push(`${i + 1}: ${seg.slice(0, 80)}`)
      }
    })
    expect(achados).toEqual([])
  })

  it('nenhum arquivo de tela formata data com toLocale*String(pt-BR|en-US) fora do helper', () => {
    for (const arquivo of todos) {
      const texto = semComentarios(fs.readFileSync(path.join(SRC, arquivo), 'utf8'))
      expect(texto, arquivo).not.toMatch(/toLocale(Date|Time)String\(/)
      expect(texto, arquivo).not.toMatch(/['"]pt-BR['"]/)
    }
  })
})

// P1-7: referências internas (DEC-, E12 §, D4/D5) só em `referenciasInternas.js`,
// mostradas atrás de "Technical details".
describe('referências internas fora do texto de tela (P1-7)', () => {
  const todos = listarJsx(SRC).map((p) => path.relative(SRC, p))
  it.each(todos)('%s não cita DEC-nnn, E12 § nem D4/D5 em texto de tela', (arquivo) => {
    const texto = semComentarios(fs.readFileSync(path.join(SRC, arquivo), 'utf8'))
    expect(texto).not.toMatch(/\bDEC-\d+|E12 §|D4\/D5|\bM1\.[12]\b/)
  })
})
