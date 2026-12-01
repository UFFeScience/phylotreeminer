import { describe, it, expect, vi, afterEach } from "vitest";
import { render, waitFor, cleanup, screen, fireEvent, within } from "@testing-library/react";
import PainelDeRobustez from "../components/analysis/PainelDeRobustez";
import { dividirLinha } from "../components/common/csv";

// jsdom não implementa matchMedia; componentes do antd usam isto para breakpoints.
window.matchMedia =
  window.matchMedia ||
  (() => ({
    matches: false,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
  }));

const PROJETO = "Projeto_Teste";

const BRANCH_SUPPORT = {
  comparabilidade: { nota: "Support values are NOT comparable across inference methods." },
  arvores: [
    {
      pipeline: "mafft_iqtree",
      alinhador: "mafft",
      metodo: "iqtree",
      metrica: { id: "ufboot", rotulo: "UFBoot", limiar_alto: 95.0 },
      suporte_presente: true,
      ramos: [
        { clade_id: 111, n_taxa: 5, taxa: ["a", "b", "c", "d", "e"], valor: 100.0, escala: [0, 100] },
        { clade_id: 222, n_taxa: 3, taxa: ["a", "b", "c"], valor: 98.0, escala: [0, 100] },
        { clade_id: 333, n_taxa: 2, taxa: ["f", "g"], valor: 60.0, escala: [0, 100] },
      ],
    },
  ],
};

const METODOLOGICO = {
  M: 4,
  clados: [
    { clade_id: 111, pipelines: ["p1", "p2"], suporte: 0.5 },
    { clade_id: 222, pipelines: ["p1", "p2", "p3", "p4"], suporte: 1.0 },
    { clade_id: 333, pipelines: ["p1", "p2", "p3"], suporte: 0.75 },
  ],
};

function analisePadroes({ corrigido = true } = {}) {
  return {
    method_sensitive_signatures: [],
    // 444 é item do FPMax sem bipartição correspondente: fica fora do par.
    topologically_robust: [
      {
        pattern: [111, 222, 444],
        node_names: ["n1", "n2", "n3"],
        terminals_by_node: {},
        terminals: [],
        support: 0.8,
        size: 3,
      },
    ],
    pattern_statistics: {
      total_patterns: 1,
      patterns_in_source: 1,
      discarded_by_size: 0,
      method_sensitive_count: 0,
      topologically_robust_count: 1,
      avg_pattern_size: 3,
      support_schema: { corrected: corrigido },
    },
    tree_coverage: {},
  };
}

function mockFetch(padroes, datacao = {}) {
  globalThis.fetch = vi.fn((url) => {
    const corpo = url.includes("/pattern-analysis/")
      ? padroes
      : url.includes("/divergence-dates")
        ? datacao
      : url.includes("/methodological-support")
        ? METODOLOGICO
        : url.includes("/branch-support")
          ? BRANCH_SUPPORT
          : {};
    return Promise.resolve({ ok: true, json: () => Promise.resolve(corpo) });
  });
}

describe("PainelDeRobustez — padrões FPMax ligados ao bootstrap × suporte metodológico", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("resume cada padrão pelos seus clados na tabela de bootstrap e filtra ao clicar", async () => {
    mockFetch(analisePadroes());
    render(<PainelDeRobustez projectName={PROJETO} />);

    await waitFor(() => expect(screen.getByText(/100\.0/)).toBeInTheDocument());
    await waitFor(() =>
      expect(screen.getByText(/1 of 1 listed pattern\(s\) have at least one linked clade/)).toBeInTheDocument(),
    );

    // A tabela de padrões robustos fica num Collapse fechado.
    fireEvent.click(screen.getByText(/Patterns shared by at least θ = 40% of the trees/, { selector: ".ant-collapse-header-text" }));

    // 2 dos 3 clados do padrão têm ramo com bootstrap; 111 é discordante
    // (UFBoot 100, 2/4) e 222 é robusto nos dois eixos (UFBoot 98, 4/4).
    const ligado = await screen.findByText("2/3 linked");
    expect(screen.getByText("1 discordant")).toBeInTheDocument();
    expect(screen.getByText("1 robust on both")).toBeInTheDocument();

    // O clado 333 não está em nenhum padrão listado; 111 e 222 estão num robusto.
    expect(screen.getAllByText(/robust ×1/)).toHaveLength(2);

    fireEvent.click(ligado);
    expect(
      await screen.findByText(/Showing only the 2 branch\(es\) of FPMax pattern of 3 clade\(s\)/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/60\.0/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("Show all branches"));
    expect(await screen.findByText(/60\.0/)).toBeInTheDocument();
  });

  it("projeto com identidade legada (antes de M1.1/M1.2) não finge ligação", async () => {
    mockFetch(analisePadroes({ corrigido: false }));
    render(<PainelDeRobustez projectName={PROJETO} />);

    expect(
      await screen.findByText("Linking unavailable for this project", {}, { timeout: 4000 }),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText(/100\.0/)).toBeInTheDocument());
    expect(screen.queryByText("In FPMax patterns")).not.toBeInTheDocument();
  });

  it("E12.9: datas de divergência ligadas às outras duas vistas pelo mesmo clade_id", async () => {
    mockFetch(analisePadroes(), {
      executado: true,
      estado: "executado",
      arvore_principal: "tree_dataset_final_mafft_iqtree.nexus",
      taxa_subs_por_sitio_por_ano: 0.000523609,
      intervalo_da_taxa: [0.000432435, 0.000627768],
      tmrca: 1944.9262295081967,
      tmrca_lsd2: "1944-12-05",
      intervalo_do_tmrca: [1933.2849315068493, 1951.2602739726028],
      solucao_unica: true,
      percentual_de_ramos_internos_colapsados: 46.875,
      em_execucao: false,
      datas_por_clado: {
        111: {
          clade_id: 111, n_taxa: 5, data_estimada: 1952.6356, data_estimada_lsd2: "1952-08-20",
          intervalo: [1949.1, 1955.2], n_taxa_do_clado_datado: 5, clado_datado_e_o_lado_canonico: true,
        },
        555: {
          clade_id: 555, n_taxa: 2, data_estimada: 2013.25, data_estimada_lsd2: "2013-04",
          intervalo: null, n_taxa_do_clado_datado: 2, clado_datado_e_o_lado_canonico: true,
        },
      },
    });
    render(<PainelDeRobustez projectName={PROJETO} />);

    expect(await screen.findByText("1952-08-20")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("1 row(s)")).toBeInTheDocument());
    // 111 é discordante na tabela de bootstrap (UFBoot 100, 2/4): a vista de
    // datas mostra o mesmo badge; 555 não tem bootstrap nem padrão.
    expect(screen.getAllByText("discordant").length).toBeGreaterThanOrEqual(2);
    // Taxa do clado 111 vêm da tabela de bootstrap (a datação só traz n_taxa).
    expect(screen.getAllByText("+3 more").length).toBeGreaterThanOrEqual(2);
  });

  it("E12.9: projeto sem datação mostra o motivo da API sem derrubar as outras vistas", async () => {
    // executado: true, mas a etapa falhou — o motivo é o que aparece.
    mockFetch(analisePadroes(), {
      executado: true,
      estado: "tentado_e_falhou",
      motivo: "Grupo externo não monofilético nesta árvore.",
      tmrca: null,
      em_execucao: false,
    });
    render(<PainelDeRobustez projectName={PROJETO} />);

    expect(
      await screen.findByText("Grupo externo não monofilético nesta árvore."),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText(/100\.0/)).toBeInTheDocument());
    expect(screen.getByText("Run molecular clock now")).toBeInTheDocument();
  });
});


// P1-1 (R-03): o KPI "discordant" é filtro, a ordem padrão o prioriza e a
// tabela central do artigo sai em CSV. Fixture de 288 ramos (o tamanho do
// VARV-52) com leituras de todo tipo.
const N_RAMOS = 288;
// i % 3 === 0 -> 4/4 (unânime); senão 1/4 ou 2/4. Os 3 últimos não têm suporte
// metodológico medido: a célula tem de sair VAZIA, nunca 0.
const kDoRamo = (i) => (i % 3 === 0 ? 4 : 1 + (i % 3));
const valorDoRamo = (i) => 100 - (i % 50);
const idDoRamo = (i) => 1000 + i;
const semMedida = (i) => i >= N_RAMOS - 3;

const BRANCH_288 = {
  comparabilidade: { nota: "Support values are NOT comparable across inference methods." },
  arvores: [
    {
      pipeline: "mafft_iqtree",
      alinhador: "mafft",
      metodo: "iqtree",
      metrica: { id: "ufboot", rotulo: "UFBoot", limiar_alto: 95.0 },
      suporte_presente: true,
      ramos: Array.from({ length: N_RAMOS }, (_, i) => ({
        clade_id: idDoRamo(i),
        n_taxa: 2 + (i % 10),
        taxa: [`t${i}a`, `t${i}b`],
        valor: valorDoRamo(i),
        escala: [0, 100],
      })),
    },
  ],
};

const METODOLOGICO_288 = {
  M: 4,
  clados: Array.from({ length: N_RAMOS }, (_, i) => i)
    .filter((i) => !semMedida(i))
    .map((i) => ({
      clade_id: idDoRamo(i),
      pipelines: Array.from({ length: kDoRamo(i) }, (_, k) => `p${k}`),
      suporte: kDoRamo(i) / 4,
    })),
};

// Discordante = UFBoot >= 95 e nem todo pipeline recupera (k < M). Calculado
// aqui, à parte da implementação.
const ehDiscordante = (i) => !semMedida(i) && valorDoRamo(i) >= 95 && kDoRamo(i) < 4;
const N_DISCORDANTES = Array.from({ length: N_RAMOS }, (_, i) => i).filter(ehDiscordante).length;

function mockFetch288() {
  globalThis.fetch = vi.fn((url) => {
    const corpo = url.includes("/pattern-analysis/")
      ? analisePadroes()
      : url.includes("/divergence-dates")
        ? {}
        : url.includes("/methodological-support")
          ? METODOLOGICO_288
          : url.includes("/branch-support")
            ? BRANCH_288
            : {};
    return Promise.resolve({ ok: true, json: () => Promise.resolve(corpo) });
  });
}

/** Captura o que o botão manda baixar, sem navegar (jsdom não navega). */
function capturarDownloads() {
  const baixados = [];
  URL.createObjectURL = vi.fn((blob) => {
    baixados.push({ blob });
    return "blob:teste";
  });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function clicar() {
    baixados[baixados.length - 1].nome = this.download;
  });
  return baixados;
}

const lerBlob = (blob) =>
  new Promise((resolver, rejeitar) => {
    const leitor = new FileReader();
    leitor.onload = () => resolver(leitor.result);
    leitor.onerror = rejeitar;
    leitor.readAsText(blob);
  });

const linhasDoCsv = (texto) => texto.replace(/\r\n$/, "").split("\r\n");

describe("PainelDeRobustez — KPI discordant como filtro, ordem padrão e CSV (P1-1, R-03)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const abrirTabela = async () => {
    mockFetch288();
    const { container } = render(<PainelDeRobustez projectName={PROJETO} />);
    await screen.findByText(/Export CSV \(\d+ rows\)/, {}, { timeout: 4000 });
    return container.querySelector("#deep-bootstrap");
  };
  const linhasDaTabela = (secao) => Array.from(secao.querySelectorAll("tbody tr.ant-table-row"));

  it("a fixture tem discordantes, e o maior bootstrap NÃO é discordante", () => {
    // Sem isto os testes abaixo não distinguiriam "priorizado" de "já vinha primeiro".
    expect(N_DISCORDANTES).toBeGreaterThan(10);
    expect(ehDiscordante(0)).toBe(false); // i=0: UFBoot 100, 4/4
  });

  it("a ordem padrão põe os discordantes no topo", async () => {
    const secao = await abrirTabela();
    const primeira = linhasDaTabela(secao)[0];
    expect(within(primeira).getByText("discordant")).toBeInTheDocument();
  });

  it("clicar no KPI mostra só os discordantes e clicar de novo desfaz", async () => {
    const secao = await abrirTabela();
    expect(screen.getByText(`Export CSV (${N_RAMOS} rows)`, { exact: false })).toBeInTheDocument();

    const kpi = within(secao).getByRole("button", { name: /High bootstrap, no methodological unanimity/ });
    expect(kpi).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(kpi);

    expect(kpi).toHaveAttribute("aria-pressed", "true");
    await screen.findByText(`Export CSV (${N_DISCORDANTES} rows)`, { exact: false });
    for (const linha of linhasDaTabela(secao)) {
      expect(within(linha).getByText("discordant")).toBeInTheDocument();
    }

    fireEvent.click(kpi);
    await screen.findByText(`Export CSV (${N_RAMOS} rows)`, { exact: false });
    expect(kpi).toHaveAttribute("aria-pressed", "false");
  });

  it("o KPI também responde ao teclado (Enter)", async () => {
    const secao = await abrirTabela();
    const kpi = within(secao).getByRole("button", { name: /High bootstrap, no methodological unanimity/ });
    fireEvent.keyDown(kpi, { key: "Enter" });
    await screen.findByText(`Export CSV (${N_DISCORDANTES} rows)`, { exact: false });
  });

  it("o CSV tem cabeçalho e 288 linhas, com a leitura de cada ramo e célula vazia onde não há medida", async () => {
    const baixados = capturarDownloads();
    await abrirTabela();
    fireEvent.click(screen.getByText(`Export CSV (${N_RAMOS} rows)`, { exact: false }));

    expect(baixados).toHaveLength(1);
    expect(baixados[0].nome).toBe("Projeto_Teste_bootstrap_x_methodological_support.csv");
    const linhas = linhasDoCsv(await lerBlob(baixados[0].blob));

    expect(linhas[0]).toBe(
      "project,pipeline,inference_method,clade_id,n_taxa,support_metric,support_value,high_support_threshold,methodological_support,pipelines_recovering,pipelines_total,reading,taxa",
    );
    expect(linhas).toHaveLength(1 + N_RAMOS);

    // Leitura com o parser RFC 4180 do projeto: "unanimous, low bootstrap" tem vírgula.
    const celulas = linhas.slice(1).map((l) => dividirLinha(l, ","));
    for (const c of celulas) expect(c).toHaveLength(13);

    // Uma linha pelo clade_id: o ramo i=1 (UFBoot 99, 2/4) é discordante.
    const doRamo1 = celulas.find((c) => c[3] === String(idDoRamo(1)));
    expect(doRamo1.slice(5, 12)).toEqual(["ufboot", "99", "95", "0.5", "2", "4", "discordant"]);
    expect(doRamo1[12]).toBe("t1a;t1b");

    expect(celulas.filter((c) => c[11] === "discordant")).toHaveLength(N_DISCORDANTES);

    // Sem suporte metodológico medido: VAZIO, nunca 0 (regra 5).
    const semMedidaCsv = celulas.find((c) => c[3] === String(idDoRamo(N_RAMOS - 1)));
    expect(semMedidaCsv.slice(8, 12)).toEqual(["", "", "", "methodological support not measured"]);
  });

  it("com o filtro ligado o CSV exporta só o que a tabela lista", async () => {
    const baixados = capturarDownloads();
    const secao = await abrirTabela();
    fireEvent.click(within(secao).getByRole("button", { name: /High bootstrap, no methodological unanimity/ }));
    fireEvent.click(await screen.findByText(`Export CSV (${N_DISCORDANTES} rows)`, { exact: false }));

    const linhas = linhasDoCsv(await lerBlob(baixados[0].blob));
    expect(linhas).toHaveLength(1 + N_DISCORDANTES);
    expect(linhas.slice(1).every((l) => dividirLinha(l, ",")[11] === "discordant")).toBe(true);
  });
});
