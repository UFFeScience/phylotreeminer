import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Card, Col, Divider, Row, Space, Tag, Tooltip, Typography } from "antd";

import { estiloDeTag } from "../../themes";
import TreePatternAnalysis from "./TreePatternAnalysis";
import MethodologicalSupport from "./MethodologicalSupport";
import DivergenceDates from "./DivergenceDates";
import {
  BADGES_CRUZAMENTO,
  indexarCladosComBootstrap,
  indexarPadroesPorClado,
  resumirPadrao,
} from "./cruzamentoDeRobustez";
import { ESTILO_DE_ANCORA } from "./secoesDaAnalise";
import DetalhesTecnicos from "../common/DetalhesTecnicos";
import { REFERENCIAS_INTERNAS } from "../common/referenciasInternas";

const { Text, Paragraph, Title } = Typography;

const PADROES_VAZIOS = { sensiveis: [], robustos: [], esquemaCorrigido: null };

// Legenda: cada termo com a frase que o define (03-metricas §4.1/§4.2,
// suporte_de_ramo.py). As mesmas frases dos tooltips das tabelas.
const TERMOS = [
  {
    termo: "Methodological support (k/M)",
    definicao:
      "Fraction of the pipelines of one aligner (aligner × inference method) that recover this bipartition — robustness to the choice of method, with the data fixed.",
  },
  {
    termo: "Bootstrap (UFBoot · FBP · SH-like · posterior)",
    definicao:
      "Sampling robustness inside a single pipeline. Each metric keeps its own scale and is never rescaled or compared with another; only UFBoot has a high-support threshold (≥ 95) adopted in this project.",
  },
  {
    termo: "FPMax pattern and its support",
    definicao:
      "A maximal set of bipartitions that co-occur in the same trees. Its support is the fraction of ALL the project's trees (every aligner) that contain every bipartition of the set — a different universe from the per-aligner methodological support.",
  },
];

/**
 * Painel Deep Analysis: padrões FPMax e bootstrap × suporte metodológico
 * como duas vistas LIGADAS da mesma pergunta de M3 (bootstrap alto não implica
 * robustez metodológica).
 *
 * Opção (b) da avaliação de UX, não (c): as duas tabelas não têm a mesma
 * granularidade (padrão = conjunto de clados; bootstrap = um valor por
 * pipeline × ramo, em métricas que não se fundem) e o elo entre elas — o
 * clado — só é exato para parte dos itens do FPMax (ver o cabeçalho de
 * `cruzamentoDeRobustez.js`). Uma tabela única esconderia isso numa coluna
 * vazia; aqui o painel diz quantos clados de cada padrão têm par, e por quê
 * os outros não têm.
 *
 * O painel só guarda o estado de ligação (foco sob o ponteiro, filtro fixado)
 * e os índices derivados; cada tabela continua buscando o próprio dado.
 */
const PainelDeRobustez = ({ projectName }) => {
  const [linhasBootstrap, setLinhasBootstrap] = useState([]);
  const [padroes, setPadroes] = useState(PADROES_VAZIOS);
  const [padraoEmFoco, setPadraoEmFoco] = useState(null);
  const [cladeEmFoco, setCladeEmFoco] = useState(null);
  const [filtroFixado, setFiltroFixado] = useState(null);
  const refTabelaBootstrap = useRef(null);

  useEffect(() => {
    setLinhasBootstrap([]);
    setPadroes(PADROES_VAZIOS);
    setPadraoEmFoco(null);
    setCladeEmFoco(null);
    setFiltroFixado(null);
  }, [projectName]);

  // Callbacks estáveis: os filhos os chamam de dentro de efeitos, e uma
  // identidade nova a cada render faria o efeito disparar em laço.
  const aoCarregarLinhas = useCallback((linhas) => setLinhasBootstrap(linhas), []);
  const aoCarregarPadroes = useCallback((p) => setPadroes(p), []);
  const aoFocarPadrao = useCallback((ids) => setPadraoEmFoco(ids), []);
  const aoFocarClado = useCallback((id) => setCladeEmFoco(id), []);
  const aoLimparFiltro = useCallback(() => setFiltroFixado(null), []);
  const aoFixarPadrao = useCallback((filtro) => {
    setFiltroFixado(filtro);
    refTabelaBootstrap.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }, []);

  // Projeto gerado antes de M1.1/M1.2 (D4/D5): os itens do FPMax são a
  // identidade legada de 16 bits e não se comparam com `clade_id`. Ligar as
  // tabelas assim mostraria "nenhum clado ligado" como se fosse um achado.
  const ligacaoDisponivel = padroes.esquemaCorrigido !== false;

  const cladesComBootstrap = useMemo(
    () => indexarCladosComBootstrap(linhasBootstrap),
    [linhasBootstrap],
  );
  const padroesPorClado = useMemo(() => indexarPadroesPorClado(padroes), [padroes]);
  // A resposta de datação só traz `n_taxa` por clado; os nomes vêm da tabela
  // de bootstrap, que já os tem para o mesmo `clade_id`.
  const taxaPorClado = useMemo(() => {
    const indice = new Map();
    for (const linha of linhasBootstrap) {
      if (linha.taxa?.length && !indice.has(linha.cladeId)) {
        indice.set(linha.cladeId, linha.taxa);
      }
    }
    return indice;
  }, [linhasBootstrap]);

  const cobertura = useMemo(() => {
    const listados = [
      ...(Array.isArray(padroes.sensiveis) ? padroes.sensiveis : []),
      ...(Array.isArray(padroes.robustos) ? padroes.robustos : []),
    ];
    const comPar = listados.filter(
      (p) => resumirPadrao(p.pattern, cladesComBootstrap).nPareados > 0,
    ).length;
    return { listados: listados.length, comPar };
  }, [padroes, cladesComBootstrap]);

  if (!projectName) return null;

  return (
    <Space direction="vertical" style={{ width: "100%" }} size="middle">
      <Card size="small" id="deep-visao-geral" style={{ margin: "0 24px", ...ESTILO_DE_ANCORA }}>
        <Title level={4} style={{ marginTop: 0 }}>
          Bootstrap × methodological robustness — two linked views
        </Title>
        <Paragraph style={{ marginBottom: 8 }}>
          Both tables answer the same question — how robust is a clade? — from
          two angles. <b>FPMax patterns</b> (top) group clades that co-occur
          across the project&apos;s trees; the <b>bootstrap table</b> (bottom)
          puts, branch by branch, sampling support inside one pipeline next to
          methodological support across pipelines. High bootstrap does not
          imply methodological robustness, and the badges mark where they
          disagree.
        </Paragraph>

        <Row gutter={[16, 8]} style={{ marginBottom: 8 }}>
          {TERMOS.map(({ termo, definicao }) => (
            <Col key={termo} xs={24} md={8}>
              <Text strong>{termo}</Text>
              <br />
              <Text type="secondary" style={{ fontSize: 13 }}>
                {definicao}
              </Text>
            </Col>
          ))}
        </Row>

        <Space size={[8, 8]} wrap style={{ marginBottom: 8 }}>
          {Object.entries(BADGES_CRUZAMENTO).map(([chave, badge]) => (
            <Tooltip key={badge.rotulo} title={badge.explicacao}>
              <Tag style={{ cursor: "help", ...estiloDeTag(chave) }}>
                {badge.rotulo}
              </Tag>
            </Tooltip>
          ))}
          <Tooltip title="In the pattern table: how many of the pattern's clades have a branch with bootstrap in the table below. Click it to show only those branches.">
            <Tag color="blue" style={{ cursor: "help" }}>
              k/n linked
            </Tag>
          </Tooltip>
          <Text type="secondary" style={{ fontSize: 13 }}>
            Hover a pattern to highlight its clades below; hover a branch to
            highlight the patterns that contain it.
          </Text>
        </Space>

        {!ligacaoDisponivel ? (
          <Alert
            type="warning"
            showIcon
            message="Linking unavailable for this project"
            description={
              <>
                Its FPMax output predates the corrected clade identity: pattern
                items use the legacy 16-bit identity and cannot be matched to
                canonical bipartitions. Rerun the project to link the two views.
                <DetalhesTecnicos>{REFERENCIAS_INTERNAS.identidadeLegada}</DetalhesTecnicos>
              </>
            }
          />
        ) : (
          <Text type="secondary" style={{ fontSize: 13, display: "block", marginTop: 8 }}>
            A pattern item is linked when it is the same taxon set as a
            canonical bipartition with bootstrap. FPMax items and the
            bootstrap table share that identity (the smaller side of the
            unrooted bipartition); an item stays unlinked only when no
            ML tree with support recovers it.
            {linhasBootstrap.length > 0 && cobertura.listados > 0 && (
              <>
                {" "}
                <Text strong style={{ fontSize: 13 }}>
                  {cobertura.comPar} of {cobertura.listados} listed pattern(s)
                  have at least one linked clade.
                </Text>
              </>
            )}
          </Text>
        )}
      </Card>

      <div id="deep-padroes" style={ESTILO_DE_ANCORA}>
        <TreePatternAnalysis
          projectName={projectName}
          cladesComBootstrap={ligacaoDisponivel ? cladesComBootstrap : undefined}
          cladeEmFoco={ligacaoDisponivel ? cladeEmFoco : null}
          onPadroesCarregados={aoCarregarPadroes}
          onPadraoEmFoco={aoFocarPadrao}
          onFixarPadrao={aoFixarPadrao}
        />
      </div>

      <div ref={refTabelaBootstrap} id="deep-bootstrap" style={ESTILO_DE_ANCORA}>
        <Divider orientation="left" style={{ margin: "0 24px", width: "auto" }}>
          Branch by branch: bootstrap × methodological support
        </Divider>
        <MethodologicalSupport
          projectName={projectName}
          padroesPorClado={ligacaoDisponivel ? padroesPorClado : undefined}
          padraoEmFoco={ligacaoDisponivel ? padraoEmFoco : null}
          filtroFixado={filtroFixado}
          onLimparFiltro={aoLimparFiltro}
          onCladeEmFoco={aoFocarClado}
          onLinhasCarregadas={aoCarregarLinhas}
        />
      </div>

      {/* E12.9 — terceira vista, ligada às outras duas pelo mesmo clade_id.
          Vista própria, não coluna da tabela acima: lá há uma linha por
          pipeline × ramo, e a datação é de uma árvore só (ver DivergenceDates). */}
      <div id="deep-datas" style={ESTILO_DE_ANCORA}>
        <Divider orientation="left" style={{ margin: "0 24px", width: "auto" }}>
          Clade by clade: divergence dates (LSD2, light molecular clock)
        </Divider>
        <DivergenceDates
          projectName={projectName}
          cladesComBootstrap={cladesComBootstrap}
          padroesPorClado={ligacaoDisponivel ? padroesPorClado : undefined}
          taxaPorClado={taxaPorClado}
          cladeEmFoco={cladeEmFoco}
          padraoEmFoco={ligacaoDisponivel ? padraoEmFoco : null}
          onCladeEmFoco={aoFocarClado}
        />
      </div>
    </Space>
  );
};

export default PainelDeRobustez;
