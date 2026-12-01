import { describe, it, expect } from "vitest";
import { injetarFiltroDeUid } from "../components/analysis/graphQuery";
import {
  NOS_ANTES_DO_AVISO,
  canvasComFundoBranco,
  limiteDeNos,
  limitarGrafo,
  nomeDoPngDoGrafo,
} from "../components/analysis/graphLimite";

/**
 * Saídas do `injectUidFilter` ANTIGO (o do componente, antes de ser movido),
 * obtidas rodando-o com estas entradas. Mover não pode mudar o que o
 * navegador manda ao servidor.
 */
const CASOS_DO_CODIGO_ANTIGO = [
  ["MATCH (t:Tree) RETURN t", "u1", "MATCH (t:Tree) WHERE t.uid = 'u1' \nRETURN t"],
  ["MATCH (t:Tree) WHERE t.name = 'x' RETURN t", "u1", "MATCH (t:Tree) WHERE t.uid = 'u1' AND t.name = 'x' RETURN t"],
  ["MATCH (s:Subtree)-[r]->(m) RETURN s, r, m LIMIT 25", "u1", "MATCH (s:Subtree)-[r]->(m) WHERE s.uid = 'u1' \nRETURN s, r, m LIMIT 25"],
  ["MATCH (m:Metadata) RETURN m", "u1", "MATCH (m:Metadata) RETURN m"],
  ["MATCH (n) RETURN n LIMIT 25", "u1", "MATCH (n) WHERE n.uid = 'u1' \nRETURN n LIMIT 25"],
  ["MATCH (t:Tree) WHERE t.uid = 'zz' RETURN t", "u1", "MATCH (t:Tree) WHERE t.uid = 'zz' RETURN t"],
  ["  MATCH (t:Tree)  ", "u1", "MATCH (t:Tree) WHERE t.uid = 'u1'"],
  ["RETURN 1", "u1", "RETURN 1"],
  ["MATCH (t:Tree) RETURN t", "", "MATCH (t:Tree) RETURN t"],
  ["", "u1", ""],
  ["MATCH (t:Tree)-[:HAS_SUBTREE]->(s:Subtree) RETURN t, s", "u1", "MATCH (t:Tree)-[:HAS_SUBTREE]->(s:Subtree) WHERE t.uid = 'u1' \nRETURN t, s"],
  ["match (t:tree) return t", "u1", "match (t:tree) return t"],
];

describe("injetarFiltroDeUid — o mesmo texto que o código antigo mandava (Gr-04, P1-5)", () => {
  it.each(CASOS_DO_CODIGO_ANTIGO)("%j com uid %j", (entrada, uid, esperado) => {
    expect(injetarFiltroDeUid(entrada, uid).consulta).toBe(esperado);
  });

  it("diz se a consulta foi reescrita, e por que não foi", () => {
    expect(injetarFiltroDeUid("MATCH (t:Tree) RETURN t", "u1")).toMatchObject({ aplicado: true, motivo: "aplicado" });
    expect(injetarFiltroDeUid("MATCH (m:Metadata) RETURN m", "u1")).toMatchObject({ aplicado: false, motivo: "rotulo-sem-uid" });
    expect(injetarFiltroDeUid("MATCH (t:Tree) WHERE t.uid = 'zz' RETURN t", "u1")).toMatchObject({ aplicado: false, motivo: "ja-filtrada" });
    expect(injetarFiltroDeUid("RETURN 1", "u1")).toMatchObject({ aplicado: false, motivo: "sem-match" });
    expect(injetarFiltroDeUid("MATCH (t:Tree) RETURN t", null)).toMatchObject({ aplicado: false, motivo: "sem-uid" });
  });

  it("`aplicado` é verdadeiro exatamente quando o texto enviado difere do digitado", () => {
    for (const [entrada, uid] of CASOS_DO_CODIGO_ANTIGO) {
      const r = injetarFiltroDeUid(entrada, uid);
      if (r.aplicado) expect(r.consulta).not.toBe(entrada.trim());
      else expect(r.consulta.trim()).toBe(entrada.trim());
    }
  });
});

describe("limitarGrafo — aviso, não veredito (Gr-10, regra 8)", () => {
  const grafo = {
    nodes: Array.from({ length: 10 }, (_, i) => ({ id: `n${i}` })),
    edges: [
      { id: "e1", from: "n0", to: "n1" },
      { id: "e2", from: "n1", to: "n9" }, // n9 fica de fora
      { id: "e3", from: "n2", to: "n3" },
    ],
  };

  it("abaixo do limite devolve o mesmo objeto", () => {
    const r = limitarGrafo(grafo, 10);
    expect(r.truncado).toBe(false);
    expect(r.grafo).toBe(grafo);
  });

  it("acima do limite corta os nós e as arestas que perderam uma ponta, e conta o total", () => {
    const r = limitarGrafo(grafo, 4);
    expect(r.truncado).toBe(true);
    expect(r.grafo.nodes.map((n) => n.id)).toEqual(["n0", "n1", "n2", "n3"]);
    expect(r.grafo.edges.map((e) => e.id)).toEqual(["e1", "e3"]);
    expect(r.totalDeNos).toBe(10);
    expect(r.totalDeArestas).toBe(3);
  });

  it("limite infinito (o usuário escolheu desenhar tudo) não corta", () => {
    expect(limitarGrafo(grafo, Infinity).truncado).toBe(false);
  });

  it("o limite vem do ambiente, e valor inválido volta ao padrão", () => {
    expect(limiteDeNos({ VITE_GRAPH_MAX_NODES: "300" })).toBe(300);
    for (const ruim of [undefined, "", "abc", "-5", "0", "1.5"]) {
      expect(limiteDeNos({ VITE_GRAPH_MAX_NODES: ruim })).toBe(NOS_ANTES_DO_AVISO);
    }
  });
});

describe("PNG do grafo", () => {
  it("o nome diz o que há na figura, sem uid nem data", () => {
    expect(nomeDoPngDoGrafo(25, 24)).toBe("neo4j_graph_25nodes_24edges.png");
  });

  it("compõe o canvas sobre fundo branco quando há contexto 2D", () => {
    const chamadas = [];
    const contexto = {
      fillRect: (...a) => chamadas.push(["fillRect", ...a]),
      drawImage: (...a) => chamadas.push(["drawImage", a[1], a[2]]),
      set fillStyle(v) { chamadas.push(["fillStyle", v]); },
    };
    const origem = { width: 120, height: 80 };
    const copia = { getContext: () => contexto };
    const r = canvasComFundoBranco(origem, () => copia);
    expect(r).toBe(copia);
    expect(r.width).toBe(120);
    expect(r.height).toBe(80);
    expect(chamadas[0]).toEqual(["fillStyle", "#ffffff"]);
    expect(chamadas[1]).toEqual(["fillRect", 0, 0, 120, 80]);
    expect(chamadas[2][0]).toBe("drawImage");
  });

  it("sem contexto 2D devolve o canvas original", () => {
    const origem = { width: 1, height: 1 };
    expect(canvasComFundoBranco(origem, () => ({}))).toBe(origem);
  });
});
