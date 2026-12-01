/**
 * Coluna "Model / strategy" da proveniência, derivada dos DADOS do manifesto
 * (`tools_invoked.<ferramenta>.runs[i]`) em vez das frases em português do
 * campo `model`/`bootstrap`. O que não der para derivar volta como veio.
 */

/** Valor que segue `flags` (qualquer uma delas) em um comando; `null` se ausente. */
function argumentoDe(comando, ...flags) {
  const i = (comando || []).findIndex((token) => flags.includes(token));
  return i >= 0 && i + 1 < comando.length ? String(comando[i + 1]) : null;
}

const temFlag = (comando, flag) => (comando || []).includes(flag);

/** Execução de seleção de modelo (`-m MF`), sem árvore: não é uma execução de inferência. */
const ehSelecaoDeModelo = (run) => argumentoDe(run?.command, '-m') === 'MF';

/** Junta linhas iguais seguidas de "(N runs)"; linhas distintas ficam uma por execução. */
function agruparLinhas(linhas) {
  if (linhas.length === 0) return [];
  if (linhas.every((l) => l === linhas[0])) {
    return [linhas.length > 1 ? `${linhas[0]} (${linhas.length} runs)` : linhas[0]];
  }
  return linhas.map((l, i) => `Run ${i + 1}: ${l}`);
}

function suporteDoIqtree(comando) {
  const ultrafast = argumentoDe(comando, '-bb', '-B');
  if (ultrafast) return `UFBoot ${ultrafast}`;
  const padrao = argumentoDe(comando, '-b', '-bo');
  return padrao ? `Standard bootstrap ${padrao}` : null;
}

function modeloDeRun(run, flags) {
  const pedido = argumentoDe(run?.command, ...flags);
  const efetivo = run?.modelo_efetivo ?? run?.modelo ?? pedido;
  if (!efetivo) return null;
  // O modelo realmente usado pode diferir do pedido na linha de comando
  // (RAxML-NG expande `GTR+G` em `GTR+FO+G4m`): mostra os dois.
  return pedido && pedido !== efetivo ? `${efetivo} (requested: ${pedido})` : efetivo;
}

/** Execução de datação (`--date`, LSD2 embutido): outro propósito que a inferência da árvore. */
const ehDatacao = (run) => temFlag(run?.command, '--date');

function linhasDoIqtree(runs) {
  const resumir = (r) =>
    [modeloDeRun(r, ['-m']), suporteDoIqtree(r.command)].filter(Boolean).join(' · ');
  const inferencia = agruparLinhas(
    runs
      .filter((r) => !ehSelecaoDeModelo(r) && !ehDatacao(r))
      .map(resumir)
      .filter(Boolean),
  );
  // A datação reaproveita a topologia: o que a distingue é só o modelo.
  const datacao = agruparLinhas(
    runs
      .filter(ehDatacao)
      .map((r) => modeloDeRun(r, ['-m']))
      .filter(Boolean),
  ).map((linha) => `Dating (--date): ${linha}`);
  return [...inferencia, ...datacao];
}

function linhasDoRaxml(runs) {
  return agruparLinhas(
    runs
      .map((r) => {
        const replicas = argumentoDe(r.command, '--bs-trees');
        const suporte = replicas && temFlag(r.command, '--all') ? `FBP, ${replicas} replicates` : null;
        return [modeloDeRun(r, ['--model', '-m']), suporte].filter(Boolean).join(' · ');
      })
      .filter(Boolean),
  );
}

function linhasDoFasttree(runs) {
  return agruparLinhas(
    runs
      .map((r) => {
        const comando = r.command || [];
        // FastTree: `-gtr` GTR; sem ele, JC (nucleotídeo) ou JTT (proteína).
        const nucleotideo = temFlag(comando, '-nt');
        const base = temFlag(comando, '-gtr') ? 'GTR' : nucleotideo ? 'JC' : null;
        const categorias =
          String(r.modelo_efetivo || '').match(/(\d+)\s+rate categories/i)?.[1] ??
          argumentoDe(comando, '-cat');
        if (!base) return r.modelo_efetivo ? String(r.modelo_efetivo) : null;
        return categorias ? `${base}+CAT (${categorias} categories)` : `${base}+CAT`;
      })
      .filter(Boolean),
  );
}

const DERIVADORES = {
  iqtree: linhasDoIqtree,
  iqtree2: linhasDoIqtree,
  iqtree3: linhasDoIqtree,
  'raxml-ng': linhasDoRaxml,
  fasttree: linhasDoFasttree,
};

/**
 * Linhas da coluna "Model / strategy" de uma ferramenta.
 *
 * @param {string} nome - chave de `tools_invoked` (`iqtree`, `raxml-ng`, `fasttree`, ...)
 * @param {{runs?: object[]}|undefined} invocada - entrada do manifesto
 * @returns {string[]|null} linhas derivadas, ou `null` quando não há como derivar
 *   (o chamador então mostra o texto do manifesto como veio)
 */
export function linhasDeModeloESuporte(nome, invocada) {
  const derivar = DERIVADORES[nome];
  const runs = invocada?.runs;
  if (!derivar || !Array.isArray(runs) || runs.length === 0) return null;
  const linhas = derivar(runs);
  return linhas.length > 0 ? linhas : null;
}
