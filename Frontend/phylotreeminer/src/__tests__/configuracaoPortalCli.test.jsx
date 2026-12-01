import { describe, it, expect, vi, afterEach } from "vitest";
import { render, fireEvent, waitFor, cleanup, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import PipelineConfigurator from "../components/configures/pipelineConfigurator";
import {
  montarPayloadDoPipeline,
  serializarConfiguracao,
  paraLinhaDeComando,
} from "../components/configures/montarPayloadDoPipeline";

window.matchMedia =
  window.matchMedia ||
  (() => ({
    matches: false,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
  }));

// Chaves de `tree_config` da execução do artigo (manifesto de
// Variola_VARV52_reexec_20261029b), sem `iqtree_threads` — a CLI grava o valor
// mas roda o IQ-TREE com `-nt 1` fixo (D21) — e sem os caminhos.
const CONFIG_DO_ARTIGO = {
  align_method: "mafft",
  aligners: ["mafft", "mafft_iterative"],
  ignore_mode: ["mrbayes", "parsimony"],
  mode: "advanced",
  num_threads: 16,
  output_format: "nexus",
  random_seed: 12345,
  raxml_threads: 8,
};

describe("portal e CLI leem o mesmo tree_config", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("o payload reproduz as chaves da configuração do artigo", () => {
    const payload = montarPayloadDoPipeline({
      config: {
        general: { project_name: "VARV52" },
        trees: {
          mode: "advanced",
          aligners: ["mafft", "mafft_iterative"],
          random_seed: 12345,
          raxml_threads: 8,
          num_threads: 16,
          ignore_mode: ["mrbayes", "parsimony"],
          output_format: "nexus",
        },
      },
      dataset: { name: "varv52.fasta" },
    });
    expect(payload.tree_config).toMatchObject(CONFIG_DO_ARTIGO);
  });

  it("sem aligners, semente e threads definidos, o payload não inventa essas chaves", () => {
    const { tree_config } = montarPayloadDoPipeline({
      config: { general: { project_name: "P" }, trees: { mode: "basic" } },
      dataset: { name: "d.fasta" },
    });
    expect(tree_config).not.toHaveProperty("aligners");
    expect(tree_config).not.toHaveProperty("random_seed");
    expect(tree_config).not.toHaveProperty("raxml_threads");
    expect(tree_config.align_method).toBe("mafft");
  });

  it("paraLinhaDeComando põe nos campos de caminho o mesmo desenho do config_backup.json do pipeline", () => {
    const payload = montarPayloadDoPipeline({
      config: {
        general: { project_name: "Zika_21seq_validacao_20261029b" },
        trees: { mode: "advanced" },
        subtrees: { subtree_miner: true },
      },
      dataset: { name: "Zika479_Test_large" },
    });
    const cli = paraLinhaDeComando(payload);
    const p = "./projects/Zika_21seq_validacao_20261029b/out";
    // Chaves de caminho do config_backup.json real (lá absolutas; aqui
    // relativas a BioComp_UFF/, sem o prefixo do servidor).
    expect(cli.output_log).toBe(p);
    expect(cli.tree_config.input_path).toBe("./data/Zika479_Test_large");
    expect(cli.tree_config.output_path).toBe(p);
    expect(cli.subtree_config.input_path).toBe(`${p}/Trees`);
    expect(cli.subtree_config.output_path).toBe(p);
    expect(cli.subtree_config.subtree_miner_configs.output_path).toBe(p);
    expect(JSON.stringify(cli)).not.toContain("#");
    expect(payload.output_log).toContain("#");
  });

  it("sem tocar em nada no modo Advanced, o payload traz os dois alinhadores", () => {
    const payload = montarPayloadDoPipeline({
      config: { general: { project_name: "P" }, trees: { mode: "advanced", aligners: ["mafft", "mafft_iterative"] } },
      dataset: { name: "d" },
    });
    expect(payload.tree_config.aligners).toEqual(["mafft", "mafft_iterative"]);
  });

  it("serializarConfiguracao devolve JSON que lido de volta é o payload", () => {
    const payload = montarPayloadDoPipeline({
      config: { general: { project_name: "P" }, trees: { mode: "advanced", aligners: ["mafft_iterative"] } },
      dataset: { name: "d.fasta" },
    });
    expect(JSON.parse(serializarConfiguracao(payload))).toEqual(paraLinhaDeComando(payload));
    expect(payload.tree_config.align_method).toBe("mafft_iterative");
  });

  it("sem tocar em nada, o formulário e o payload enviado coincidem, e o JSON baixado é o payload", async () => {
    const corpos = [];
    globalThis.fetch = vi.fn((url, opts) => {
      if (String(url).includes("/dataFolders")) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve([{ name: "Dataset_A" }]) });
      }
      if (String(url).includes("/run")) corpos.push(JSON.parse(opts.body));
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    });
    const blobs = [];
    URL.createObjectURL = vi.fn((b) => {
      blobs.push(b);
      return "blob:teste";
    });
    URL.revokeObjectURL = vi.fn();
    HTMLAnchorElement.prototype.click = vi.fn();

    const { container } = render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter>
          <PipelineConfigurator />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    fireEvent.change(container.querySelector("#pipeline_config_project_name"), {
      target: { value: "Projeto de teste" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Next/ }));
    await waitFor(() => expect(screen.getByText("Sequence Data Source")).toBeInTheDocument());
    fireEvent.mouseDown(container.querySelector(".ant-card-body .ant-select-selector"));
    fireEvent.click(
      Array.from(document.querySelectorAll(".ant-select-item-option")).find(
        (el) => el.textContent.trim() === "Dataset_A",
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: /Next/ }));
    await waitFor(() => expect(screen.getByText("Review Final Settings")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /Download config/ }));
    expect(blobs).toHaveLength(1);
    const baixado = JSON.parse(
      await new Promise((ok) => {
        const r = new FileReader();
        r.onload = () => ok(r.result);
        r.readAsText(blobs[0]);
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: /Start Workflow/ }));
    await waitFor(() => expect(corpos).toHaveLength(1));
    const enviado = corpos[0].configs;

    expect(enviado.tree_config.ignore_mode).toEqual(["mrbayes", "parsimony"]);
    // Igual ao padrão da CLI (treeBuilderController.py:1224) e ao artigo.
    expect(enviado.tree_config.aligners).toEqual(["mafft", "mafft_iterative"]);
    expect(enviado.tree_config.align_method).toBe("mafft");
    expect(enviado.tree_config.random_seed).toBe(12345);
    expect(enviado.tree_config.raxml_threads).toBe(4);
    // O baixado é o enviado com os caminhos da CLI (única diferença).
    expect(baixado).toEqual(paraLinhaDeComando(enviado));
    expect(baixado.tree_config.aligners).toEqual(enviado.tree_config.aligners);
    expect(serializarConfiguracao(enviado)).toBe(JSON.stringify(baixado, null, 2));
  });
});

describe("falha de método (on_method_failure)", () => {
  const montar = (trees) =>
    montarPayloadDoPipeline({
      config: { general: { project_name: "P" }, trees: { mode: "advanced", ...trees } },
      dataset: { name: "d.fasta" },
    }).tree_config;

  it("continue chega ao payload", () => {
    expect(montar({ on_method_failure: "continue" }).on_method_failure).toBe("continue");
  });

  it("o padrão (fail) e a ausência não enviam a chave: vale o padrão da CLI", () => {
    expect(montar({ on_method_failure: "fail" })).not.toHaveProperty("on_method_failure");
    expect(montar({})).not.toHaveProperty("on_method_failure");
  });
});
