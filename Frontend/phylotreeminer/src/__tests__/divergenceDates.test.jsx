import { describe, it, expect, vi, afterEach } from "vitest";
import { render, waitFor, cleanup, screen, fireEvent } from "@testing-library/react";
import DivergenceDates from "../components/analysis/DivergenceDates";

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

const PROJETO = "Zika_Teste";

// Campos e tipos do relogio_molecular.json real do ZIKV-480 (datas em ano
// decimal; o texto de calendário vem nos campos *_lsd2).
const EXECUTADO = {
  executado: true,
  estado: "executado",
  motivo: null,
  arvore_principal: "tree_dataset_final_mafft_iqtree.nexus",
  criterio_da_arvore_principal: "alinhador do projeto ('mafft') primeiro",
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
      clade_id: 111,
      n_taxa: 5,
      data_estimada: 1952.6356,
      data_estimada_lsd2: "1952-08-20",
      intervalo: [1949.1, 1955.2],
      n_taxa_do_clado_datado: 5,
      clado_datado_e_o_lado_canonico: true,
    },
    222: {
      clade_id: 222,
      n_taxa: 3,
      data_estimada: 2013.25,
      data_estimada_lsd2: "2013-04",
      intervalo: null,
      n_taxa_do_clado_datado: 470,
      clado_datado_e_o_lado_canonico: false,
    },
  },
};

// Resposta real de falha devolvida pelo backend (relato do lote de Backend).
const FALHOU = {
  executado: true,
  estado: "tentado_e_falhou",
  motivo: "nenhuma árvore foi datada — sem sinal temporal no grupo interno",
  tmrca: null,
  ferramentas: { iqtree: "3.1.3", lsd2: null },
  em_execucao: false,
};

const NAO_EXECUTADO = {
  executado: false,
  motivo:
    "Molecular clock dating has not been run for this project (no out/outputs/molecular_clock/relogio_molecular.json).",
  em_execucao: false,
};

function resposta(corpo, { status = 200 } = {}) {
  return Promise.resolve({
    ok: status < 400,
    status,
    json: () => Promise.resolve(corpo),
  });
}

describe("DivergenceDates (E12.9) — datas de divergência do LSD2", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("mostra taxa, tMRCA do LSD2, árvore datada e datas ligadas por clade_id", async () => {
    globalThis.fetch = vi.fn(() => resposta(EXECUTADO));
    const cladesComBootstrap = new Map([
      [111, { discordante: true, concordante: false, nLinhas: 2 }],
    ]);
    const padroesPorClado = new Map([[222, { robustos: 1, sensiveis: 0 }]]);
    const taxaPorClado = new Map([[111, ["a", "b", "c", "d", "e"]]]);

    render(
      <DivergenceDates
        projectName={PROJETO}
        cladesComBootstrap={cladesComBootstrap}
        padroesPorClado={padroesPorClado}
        taxaPorClado={taxaPorClado}
      />,
    );

    expect(await screen.findByText("1952-08-20")).toBeInTheDocument();
    expect(globalThis.fetch.mock.calls[0][0]).toContain(
      `/api/tree/${PROJETO}/divergence-dates`,
    );
    expect(screen.getByText("Conditional point estimate, not a posterior")).toBeInTheDocument();
    expect(screen.getByText("5.24e-4")).toBeInTheDocument();
    expect(screen.getByText(/4\.32e-4 – 6\.28e-4/)).toBeInTheDocument();
    // tMRCA: o texto do LSD2, não o float cru; intervalo em ano decimal.
    expect(screen.getByText("1944-12-05")).toBeInTheDocument();
    expect(screen.getByText(/1933\.28 – 1951\.26/)).toBeInTheDocument();
    expect(screen.queryByText(/1944\.9262/)).not.toBeInTheDocument();
    expect(screen.getByText("tree_dataset_final_mafft_iqtree.nexus")).toBeInTheDocument();

    expect(screen.getAllByText("point est.")).toHaveLength(2);
    expect(screen.getByText("(1952.64)")).toBeInTheDocument();
    expect(screen.getByText("1949.10 – 1955.20")).toBeInTheDocument();
    // Clado 222: o lado datado não é o canônico.
    expect(screen.getByText("larger side")).toBeInTheDocument();

    // Clado 111: mesma leitura da tabela de bootstrap (discordante, 2 linhas).
    expect(screen.getByText("2 row(s)")).toBeInTheDocument();
    expect(screen.getByText("discordant")).toBeInTheDocument();
    // Clado 222: sem bootstrap, mas num padrão robusto.
    expect(screen.getByText(/robust ×1/)).toBeInTheDocument();
    expect(screen.getByText("+3 more")).toBeInTheDocument();
  });

  it("executado: true com estado tentado_e_falhou mostra o motivo, não números", async () => {
    globalThis.fetch = vi.fn(() => resposta(FALHOU));
    render(<DivergenceDates projectName={PROJETO} />);

    expect(await screen.findByText(FALHOU.motivo)).toBeInTheDocument();
    expect(screen.getByText("Molecular clock ran but produced no dates")).toBeInTheDocument();
    expect(screen.queryByText("tMRCA (point estimate)")).not.toBeInTheDocument();
    expect(screen.getByText("Run molecular clock now")).toBeInTheDocument();
  });

  it("não executado: motivo literal; disparo envia o grupo externo digitado e recarrega", async () => {
    let corpoEnviado;
    globalThis.fetch = vi.fn((url, opcoes) => {
      if (url.includes("/molecular-clock/run")) {
        expect(opcoes.method).toBe("POST");
        corpoEnviado = JSON.parse(opcoes.body);
        return resposta(
          { message: `Datação molecular do projeto '${PROJETO}' iniciada.`, projeto: PROJETO },
          { status: 202 },
        );
      }
      return resposta(corpoEnviado ? { ...NAO_EXECUTADO, em_execucao: true } : NAO_EXECUTADO);
    });

    render(<DivergenceDates projectName={PROJETO} />);

    expect(await screen.findByText(NAO_EXECUTADO.motivo)).toBeInTheDocument();
    expect(screen.getByText("Molecular clock not run for this project")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Outgroup accessions"), {
      target: { value: "KF268948.1\nKF270886.1, KF270887.1" },
    });
    fireEvent.click(screen.getByText("Run molecular clock now"));

    expect(
      await screen.findByText(`Datação molecular do projeto '${PROJETO}' iniciada.`),
    ).toBeInTheDocument();
    expect(corpoEnviado).toEqual({ outgroup: ["KF268948.1", "KF270886.1", "KF270887.1"] });

    // Depois do POST (202, assíncrono) o componente recarrega o GET sozinho,
    // e em_execucao desabilita um segundo disparo.
    expect(await screen.findByText("A process is running in this project")).toBeInTheDocument();
    const urls = globalThis.fetch.mock.calls.map((c) => c[0]);
    expect(urls.filter((u) => u.includes("/divergence-dates"))).toHaveLength(2);
    expect(screen.getByText("Run molecular clock now").closest("button")).toBeDisabled();
  });

  it("sem grupo externo vai sem corpo, e o 422 real do backend aparece literal", async () => {
    const detalhe =
      "Grupo externo não declarado: envie `outgroup` ou declare `molecular_clock_outgroup` no tree_config do projeto.";
    let opcoesDoPost;
    globalThis.fetch = vi.fn((url, opcoes) => {
      if (url.includes("/molecular-clock/run")) {
        opcoesDoPost = opcoes;
        return resposta({ detail: detalhe }, { status: 422 });
      }
      return resposta(NAO_EXECUTADO);
    });

    render(<DivergenceDates projectName={PROJETO} />);
    fireEvent.click(await screen.findByText("Run molecular clock now"));

    expect(await screen.findByText("Could not start the molecular clock")).toBeInTheDocument();
    expect(screen.getByText(detalhe)).toBeInTheDocument();
    expect(opcoesDoPost.body).toBeUndefined();
  });

  it("422 de validação (detail em lista) vira frase legível", async () => {
    globalThis.fetch = vi.fn((url) =>
      url.includes("/molecular-clock/run")
        ? resposta(
            {
              detail: [
                {
                  loc: ["body", "outgroup", 0],
                  msg: "String should match pattern '^[A-Za-z0-9][A-Za-z0-9_.|-]*$'",
                },
              ],
            },
            { status: 422 },
          )
        : resposta(NAO_EXECUTADO),
    );

    render(<DivergenceDates projectName={PROJETO} />);
    fireEvent.change(await screen.findByLabelText("Outgroup accessions"), {
      target: { value: "-invalido" },
    });
    fireEvent.click(screen.getByText("Run molecular clock now"));

    expect(
      await screen.findByText(/outgroup\.0: String should match pattern/),
    ).toBeInTheDocument();
  });

  it("503 é 'indisponível', distinto de 'não executado' e de erro genérico", async () => {
    globalThis.fetch = vi.fn(() =>
      resposta({ detail: "Serviço temporariamente fora do ar." }, { status: 503 }),
    );
    render(<DivergenceDates projectName={PROJETO} />);

    expect(await screen.findByText("Dating service unavailable")).toBeInTheDocument();
    expect(screen.getByText("Serviço temporariamente fora do ar.")).toBeInTheDocument();
    expect(screen.queryByText("Run molecular clock now")).not.toBeInTheDocument();
  });

  it("404 (projeto inexistente) é erro, não 'não executado'", async () => {
    globalThis.fetch = vi.fn(() =>
      resposta({ detail: "Projeto não encontrado." }, { status: 404 }),
    );
    render(<DivergenceDates projectName={PROJETO} />);

    expect(await screen.findByText("Could not load divergence dates")).toBeInTheDocument();
    expect(screen.getByText("Projeto não encontrado.")).toBeInTheDocument();
  });

  it("não renderiza nada sem projectName", () => {
    globalThis.fetch = vi.fn();
    const { container } = render(<DivergenceDates projectName={null} />);
    expect(container).toBeEmptyDOMElement();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("valores ausentes não viram número", async () => {
    globalThis.fetch = vi.fn(() =>
      resposta({
        executado: true,
        estado: "executado",
        taxa_subs_por_sitio_por_ano: null,
        intervalo_da_taxa: null,
        tmrca: null,
        tmrca_lsd2: null,
        intervalo_do_tmrca: null,
        solucao_unica: null,
        percentual_de_ramos_internos_colapsados: null,
        datas_por_clado: {},
      }),
    );
    render(<DivergenceDates projectName={PROJETO} />);

    await waitFor(() => expect(screen.getAllByText("not estimated")).toHaveLength(2));
    expect(screen.getAllByText("not reported")).toHaveLength(2);
    expect(screen.getByText("No clade-level dates")).toBeInTheDocument();
  });
});
