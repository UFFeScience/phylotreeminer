import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ProvenanceView from "../components/displayData/ProvenanceView";
import {
  etapasNaoDeterministicas,
  efetivoDosComandos,
  estrategiasDoMafft,
  resolverNaoDeterminismo,
} from "../components/displayData/utils/naoDeterminismo";

window.matchMedia =
  window.matchMedia ||
  (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const mafft = (...comando) => ({ mafft: { runs: [{ command: ["mafft", ...comando, "entrada"], saida: "out/x.aln" }] } });

// Cópia reduzida do manifesto real de Variola_VARV52_reexec_20261029b (só
// `tools_invoked` e `reproducibility`), gravado antes dos campos novos.
const MANIFESTO_VARV52 = {
  "tools_invoked": {
    "mafft": {
      "estrategia": "--retree 2 --maxiterate 2",
      "runs": [
        {
          "command": [
            "mafft",
            "--thread",
            "16",
            "--retree",
            "2",
            "--maxiterate",
            "0",
            "dataset_final_NoPipe"
          ],
          "saida": "out/tmp/dataset_final_mafft.aln"
        },
        {
          "command": [
            "mafft",
            "--thread",
            "16",
            "--retree",
            "2",
            "--maxiterate",
            "2",
            "dataset_final_NoPipe"
          ],
          "saida": "out/tmp/dataset_final_mafft_iterative.aln"
        }
      ],
      "threads": 16
    },
    "iqtree": {
      "runs": [
        {
          "command": [
            "iqtree3",
            "-s",
            "out/Align/dataset_final_mafft.aln",
            "-te",
            "out/outputs/molecular_clock/tree_dataset_final_mafft_raxml/tree_dataset_final_mafft_raxml.entrada.nwk",
            "-m",
            "GTR+G",
            "--keep-ident",
            "--date",
            "out/outputs/molecular_clock/tree_dataset_final_mafft_raxml/tree_dataset_final_mafft_raxml.datas.txt",
            "--prefix",
            "out/outputs/molecular_clock/tree_dataset_final_mafft_raxml/tree_dataset_final_mafft_raxml",
            "-T",
            "1",
            "-redo",
            "-o",
            "AY009089.1,NC_003391.1,NC_008291.1",
            "--date-no-outgroup",
            "-seed",
            "12345",
            "--date-ci",
            "100"
          ],
          "via": "isolado",
          "registrado_em": "2026-10-29T19:21:57.759870+00:00",
          "saida": "out/outputs/molecular_clock/tree_dataset_final_mafft_raxml/tree_dataset_final_mafft_raxml.timetree.nex"
        }
      ]
    },
    "raxml-ng": {
      "runs": [
        {
          "arvore_lida": ".raxml.support",
          "command": [
            "raxml-ng",
            "--all",
            "--msa",
            "out/tmp/raxml_tree_dataset_final_mafft_raxml/tree_dataset_final_mafft_raxml.phylip",
            "--model",
            "GTR+G",
            "--threads",
            "8",
            "--workers",
            "1",
            "--seed",
            "12345",
            "--tree",
            "rand{10}",
            "--bs-trees",
            "1000",
            "--prefix",
            "out/tmp/raxml_tree_dataset_final_mafft_raxml/tree_dataset_final_mafft_raxml"
          ],
          "modelo": "GTR+G",
          "modelo_efetivo": "GTR+FO+G4m",
          "modelo_origem": "seleção BIC (C′): ModelFinder escolheu GTR+F+G4",
          "saida": "out/Trees/tree_dataset_final_mafft_raxml.nexus"
        }
      ]
    }
  },
  "reproducibility": {
    "iqtree_threads": 16,
    "random_seed": 12345,
    "raxml_threads": 8
  }
};

describe("etapasNaoDeterministicas — mesma regra do pipeline", () => {
  it("--maxiterate 2 com --thread 16 é não determinístico", () => {
    const itens = etapasNaoDeterministicas(mafft("--thread", "16", "--maxiterate", "2"));
    expect(itens).toHaveLength(1);
    expect(itens[0].saidas_afetadas).toEqual(["out/x.aln"]);
  });
  it("--maxiterate 0 não", () => {
    expect(etapasNaoDeterministicas(mafft("--thread", "16", "--maxiterate", "0"))).toEqual([]);
  });
  it("--thread 1 não", () => {
    expect(etapasNaoDeterministicas(mafft("--thread", "1", "--maxiterate", "2"))).toEqual([]);
  });
  it("--threadit 0 não", () => {
    expect(etapasNaoDeterministicas(mafft("--thread", "16", "--threadit", "0", "--maxiterate", "2"))).toEqual([]);
  });
  it("sem mafft, ou sem --thread, não", () => {
    expect(etapasNaoDeterministicas({})).toEqual([]);
    expect(etapasNaoDeterministicas(undefined)).toEqual([]);
    expect(etapasNaoDeterministicas(mafft("--maxiterate", "2"))).toEqual([]);
  });
  it("a chave `nondeterminism` do manifesto manda; ausente, deriva", () => {
    expect(resolverNaoDeterminismo({ nondeterminism: [], tools_invoked: mafft("--thread", "16", "--maxiterate", "2") })).toEqual({ itens: [], derivado: false });
    expect(resolverNaoDeterminismo({ tools_invoked: mafft("--thread", "16", "--maxiterate", "2") }).derivado).toBe(true);
  });
});

describe("caracterização: manifesto real do VARV-52 (20261029b)", () => {
  it("1 etapa não determinística; efetivo com iqtree_threads 1 e MAFFT por execução", () => {
    const { tools_invoked: t } = MANIFESTO_VARV52;
    expect(etapasNaoDeterministicas(t)).toHaveLength(1);
    const efetivo = efetivoDosComandos(t);
    expect(efetivo.iqtree_threads).toBe(1);
    expect(efetivo.raxml_threads).toBe(8);
    expect(efetivo.raxml_workers).toBe(1);
    expect(efetivo.mafft_threads).toBe(16);
    expect(efetivo.mafft_threadit).toBeNull();
    expect(efetivo.random_seed).toBe(12345);
    expect(estrategiasDoMafft(t.mafft.runs)).toEqual(["--retree 2 --maxiterate 0", "--retree 2 --maxiterate 2"]);
  });
});

describe("ProvenanceView — bloco de não determinismo", () => {
  const BASE = {
    run_id: "abc",
    started_at_utc: "2026-10-16T16:54:53Z",
    finished_at_utc: "2026-10-16T17:30:00Z",
    outcome: "completed",
    git: {},
    tools_available: { mafft: "7.526" },
    inputs_sha256: {},
    outputs_sha256: {},
  };
  const resposta = (corpo, status = 200) =>
    Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(corpo) });
  const montar = (manifesto) => {
    globalThis.fetch = vi.fn((url) => {
      const u = String(url);
      if (u.includes("/projects/details")) return resposta({});
      if (u.includes("manifest.prov.json")) return resposta({ detail: "nf" }, 404);
      if (u.includes("manifest.json")) return resposta({ content: manifesto });
      return resposta({});
    });
    return render(
      <MemoryRouter>
        <ProvenanceView projectName="P" />
      </MemoryRouter>,
    );
  };

  it("manifesto antigo: deriva a lista, mostra a etiqueta, a frase, o comando e o efetivo", async () => {
    montar({ ...BASE, ...MANIFESTO_VARV52 });
    const bloco = await screen.findByLabelText("Non-deterministic steps");
    expect(within(bloco).getByText(/derived from the recorded commands \(manifest written before this field existed\)/)).toBeInTheDocument();
    expect(within(bloco).getByText(/can return a different alignment in each run/)).toBeInTheDocument();
    expect(bloco.textContent).toContain("mafft --thread 16 --retree 2 --maxiterate 2 dataset_final_NoPipe");
    expect(within(bloco).getByText("Source")).toHaveAttribute("href", expect.stringContaining("mafft.cbrc.jp"));
    expect(screen.getByText("Used in the commands")).toBeInTheDocument();
    expect(screen.getByText("Configured")).toBeInTheDocument();
    expect(screen.getByText("Run 2: --retree 2 --maxiterate 2")).toBeInTheDocument();
  });

  it("com `nondeterminism: []` mostra 'None recorded'", async () => {
    montar({ ...BASE, nondeterminism: [], tools_invoked: {}, reproducibility: { random_seed: 1, efetivo: { random_seed: 1, iqtree_threads: null } } });
    expect(await screen.findByText("None recorded for this run.")).toBeInTheDocument();
    expect(screen.queryByText(/derived from the recorded commands/)).not.toBeInTheDocument();
  });

  it("D5: `etapa` do manifesto aparece em inglês; valor desconhecido aparece como veio", async () => {
    montar({
      ...BASE,
      tools_available: { mafft: "7.526", deduplicacao: "interno" },
      tools_invoked: {},
      nondeterminism: [
        { ferramenta: "mafft", etapa: "alinhamento", comando: ["mafft"] },
        { ferramenta: "mafft", etapa: "etapa_nova", comando: ["mafft"] },
      ],
    });
    const bloco = await screen.findByLabelText("Non-deterministic steps");
    expect(bloco.textContent).toContain("MAFFT · alignment");
    expect(bloco.textContent).not.toContain("alinhamento");
    expect(bloco.textContent).toContain("MAFFT · etapa_nova");
    expect(screen.getByText("sequence deduplication (internal step)")).toBeInTheDocument();
    expect(screen.queryByText("deduplicacao")).not.toBeInTheDocument();
  });
});
