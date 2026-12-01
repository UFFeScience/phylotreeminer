import React, { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Col,
  Row,
  Space,
  Spin,
  Statistic,
  Table,
  Tag,
  Tooltip,
  Typography,
  theme,
} from "antd";
import { DownloadOutlined } from "@ant-design/icons";

import { httpGet } from "../../services/http";
import { corDeDestaqueAmbar, estiloDeTag } from "../../themes";
import {
  BADGES_CRUZAMENTO,
  EXPLICACAO_SEM_LIMIAR,
  classificarCruzamento,
  montarLinhasBootstrap,
} from "./cruzamentoDeRobustez";
import {
  apenasDiscordantes,
  baixarCsv,
  csvDeBootstrapXSuporte,
  nomeDoCsv,
  priorizarDiscordantes,
} from "./robustezTabela";
import DetalhesTecnicos from "../common/DetalhesTecnicos";
import { abreviarNome } from "../../utils/abreviarNome";
import { REFERENCIAS_INTERNAS } from "../common/referenciasInternas";

const { Text, Paragraph } = Typography;

const BadgeCruzamento = ({ leitura }) => {
  const badge = BADGES_CRUZAMENTO[leitura];
  if (!badge) return null;
  return (
    <Tooltip title={badge.explicacao}>
      <Tag style={{ marginInlineEnd: 0, ...estiloDeTag(leitura) }}>
        {badge.rotulo}
      </Tag>
    </Tooltip>
  );
};

/**
 * M3.3 — bootstrap (robustez amostral) e suporte metodológico (robustez entre
 * pipelines) lado a lado, para o MESMO clado.
 *
 * As duas rotas de origem (`/branch-support`, M3.1, e
 * `/methodological-support`, M3.3/M3.4) nunca normalizam nem misturam
 * métricas — este componente também não: cada linha mostra o valor bruto do
 * bootstrap com a métrica que o produziu, e o suporte metodológico como
 * fração M/M, sem converter um no outro. `clade_id` é a mesma bipartição
 * canônica (D3/D5) nas duas rotas — é por ele que as linhas são cruzadas.
 *
 * As props de ligação (`padroesPorClado`, `padraoEmFoco`, `filtroFixado`,
 * `onCladeEmFoco`, `onLinhasCarregadas`) são opcionais: vêm de
 * `PainelDeRobustez`, que liga esta tabela aos padrões FPMax. Sem elas o
 * componente funciona sozinho, como antes.
 */
const MethodologicalSupport = ({
  projectName,
  padroesPorClado,
  padraoEmFoco,
  filtroFixado,
  onLimparFiltro,
  onCladeEmFoco,
  onLinhasCarregadas,
}) => {
  const { token } = theme.useToken();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [bootstrap, setBootstrap] = useState(null);
  const [suporteMetodologicoPorAlinhador, setSuporteMetodologicoPorAlinhador] =
    useState({});
  // P1-1 (R-03): o KPI "alto bootstrap sem unanimidade" é também o filtro.
  const [somenteDiscordantes, setSomenteDiscordantes] = useState(false);

  useEffect(() => {
    if (!projectName) return;

    setSomenteDiscordantes(false);
    let cancelado = false;

    const carregar = async () => {
      setLoading(true);
      setError(null);
      try {
        const dadosBootstrap = await httpGet(
          `/api/tree/${projectName}/branch-support`,
        );
        if (cancelado) return;
        setBootstrap(dadosBootstrap);

        const alinhadores = Array.from(
          new Set(
            (dadosBootstrap.arvores || [])
              .filter((a) => a.suporte_presente)
              .map((a) => a.alinhador),
          ),
        );

        const porAlinhador = {};
        for (const alinhador of alinhadores) {
          try {
            // Mesma tolerância de antes (`if (!resp.ok) continue`): um
            // alinhador sem suporte metodológico calculado não derruba os
            // outros que já responderam.
            porAlinhador[alinhador] = await httpGet(
              `/api/tree/${projectName}/methodological-support?alinhador=${encodeURIComponent(alinhador)}`,
            );
          } catch {
            /* segue para o próximo alinhador */
          }
        }
        if (!cancelado) setSuporteMetodologicoPorAlinhador(porAlinhador);
      } catch (err) {
        if (!cancelado) setError(err.message);
      } finally {
        if (!cancelado) setLoading(false);
      }
    };

    carregar();
    return () => {
      cancelado = true;
    };
  }, [projectName]);

  const linhas = useMemo(
    () => montarLinhasBootstrap(bootstrap, suporteMetodologicoPorAlinhador),
    [bootstrap, suporteMetodologicoPorAlinhador],
  );

  useEffect(() => {
    onLinhasCarregadas?.(linhas);
  }, [linhas, onLinhasCarregadas]);

  const discordanciasAltoBootstrapBaixoSuporte = useMemo(
    () =>
      linhas.filter((l) => classificarCruzamento(l) === "discordante").length,
    [linhas],
  );

  // Filtro do padrão FPMax, depois o do KPI; a ordem padrão põe os
  // discordantes no topo (a tabela central do artigo é sobre eles).
  const linhasVisiveis = useMemo(() => {
    const doPadrao = filtroFixado
      ? linhas.filter((l) => filtroFixado.ids.has(l.cladeId))
      : linhas;
    return somenteDiscordantes
      ? apenasDiscordantes(doPadrao)
      : priorizarDiscordantes(doPadrao);
  }, [linhas, filtroFixado, somenteDiscordantes]);

  const exportarCsv = () =>
    baixarCsv(
      nomeDoCsv(projectName, "bootstrap_x_methodological_support"),
      csvDeBootstrapXSuporte(linhasVisiveis, projectName),
    );

  if (!projectName) return null;

  if (loading) {
    return (
      <Card>
        <Spin tip="Loading bootstrap and methodological support..." />
      </Card>
    );
  }

  if (error) {
    return <Alert type="error" showIcon message="Error" description={error} />;
  }

  if (!bootstrap || linhas.length === 0) {
    return (
      <Alert
        type="info"
        showIcon
        message="No bootstrap to cross with methodological support"
        description={
          bootstrap ? (
            <>
              No tree in this project has bootstrap recorded (RAxML-NG without
              --bs-trees, or a run made before branch support was recorded).
              <DetalhesTecnicos>{REFERENCIAS_INTERNAS.bootstrapNaoGravado}</DetalhesTecnicos>
            </>
          ) : (
            "Nothing loaded yet."
          )
        }
      />
    );
  }

  const colunas = [
    {
      title: "Pipeline",
      dataIndex: "pipeline",
      key: "pipeline",
      width: 190,
      // Reticências no meio: o sufixo (`_iqtree`, `_raxml`) é o que distingue
      // os pipelines; o nome completo fica no tooltip.
      render: (nome) => (
        <Tooltip title={nome}>
          <span>{abreviarNome(nome, 26)}</span>
        </Tooltip>
      ),
    },
    {
      title: "Bootstrap",
      key: "bootstrap",
      width: 130,
      sorter: (a, b) => (a.bootstrap ?? -1) - (b.bootstrap ?? -1),
      render: (_, r) => (
        <Tooltip
          title={
            <>
              {`${r.metricaLabel} (scale ${r.escala[0]}-${r.escala[1]})`}
              {r.limiarAlto == null && (
                <>
                  <br />
                  {EXPLICACAO_SEM_LIMIAR}
                </>
              )}
            </>
          }
        >
          <Text strong={r.limiarAlto != null && r.bootstrap >= r.limiarAlto}>
            {r.bootstrap.toFixed(1)}
          </Text>{" "}
          <Text type="secondary" style={{ fontSize: 13 }}>
            ({r.metricaId})
          </Text>
        </Tooltip>
      ),
    },
    {
      title: "Methodological support",
      key: "suporte_metodologico",
      width: 250,
      sorter: (a, b) =>
        (a.suporteMetodologico ?? -1) - (b.suporteMetodologico ?? -1),
      render: (_, r) =>
        r.suporteMetodologico == null ? (
          <Text type="secondary">not measured</Text>
        ) : (
          <Space size={4} wrap>
            <Text>
              {r.nPipelinesQueRecuperam}/{r.M} (
              {(r.suporteMetodologico * 100).toFixed(0)}%)
            </Text>
            <BadgeCruzamento leitura={classificarCruzamento(r)} />
          </Space>
        ),
    },
    {
      title: "N taxa",
      dataIndex: "nTaxa",
      key: "n_taxa",
      width: 70,
      sorter: (a, b) => a.nTaxa - b.nTaxa,
    },
    {
      title: "Clade",
      key: "clade_taxa",
      width: 260,
      render: (_, r) => {
        if (!r.taxa || r.taxa.length === 0) return <Text type="secondary">—</Text>;
        const maxVisivel = 2;
        const visiveis = r.taxa.slice(0, maxVisivel);
        const ocultos = r.taxa.slice(maxVisivel);
        return (
          <Space size={[4, 4]} wrap>
            {visiveis.map((t) => (
              <Tag key={t} style={{ marginInlineEnd: 0 }}>
                {t}
              </Tag>
            ))}
            {ocultos.length > 0 && (
              <Tooltip
                title={
                  <div style={{ maxHeight: 240, overflowY: "auto" }}>
                    {ocultos.join(", ")}
                  </div>
                }
              >
                <Tag style={{ cursor: "default", borderStyle: "dashed" }}>
                  +{ocultos.length} more
                </Tag>
              </Tooltip>
            )}
          </Space>
        );
      },
    },
  ];

  if (padroesPorClado) {
    colunas.push({
      title: "In FPMax patterns",
      key: "padroes_fpmax",
      width: 170,
      render: (_, r) => {
        const contagem = padroesPorClado.get(r.cladeId);
        if (!contagem) {
          return (
            <Tooltip title="No FPMax pattern listed above (at the current thresholds) has this bipartition as an item. Patterns between the two thresholds are not listed. Patterns, bootstrap and dates share one identifier: the canonical bipartition.">
              <Text type="secondary">—</Text>
            </Tooltip>
          );
        }
        return (
          <Space size={4} wrap>
            {contagem.robustos > 0 && (
              <Tooltip title="Number of topologically robust FPMax patterns that contain this bipartition.">
                <Tag style={{ marginInlineEnd: 0, ...estiloDeTag("robusto") }}>
                  robust ×{contagem.robustos}
                </Tag>
              </Tooltip>
            )}
            {contagem.sensiveis > 0 && (
              <Tooltip title="Number of method-sensitive FPMax patterns that contain this bipartition.">
                <Tag style={{ marginInlineEnd: 0, ...estiloDeTag("sensivel") }}>
                  sensitive ×{contagem.sensiveis}
                </Tag>
              </Tooltip>
            )}
          </Space>
        );
      },
    });
  }

  return (
    <Space direction="vertical" style={{ padding: "24px", width: "100%" }} size="middle">
      <Alert
        type="info"
        showIcon
        message="Bootstrap and methodological support are orthogonal measures"
        description={
          <>
            <Paragraph style={{ marginBottom: 4 }}>
              {bootstrap.comparabilidade?.nota}
            </Paragraph>
            <Paragraph style={{ marginBottom: 0 }}>
              Methodological support is the fraction of pipelines (aligner ×
              inference method) that recover the same clade — it measures
              methodological robustness, not sampling robustness. A clade
              with maximum bootstrap may not be recovered by other methods,
              and vice versa.
            </Paragraph>
          </>
        }
      />

      <Row gutter={[16, 8]} align="stretch">
        <Col>
          <Statistic title="Branches with bootstrap" value={linhas.length} />
        </Col>
        <Col>
          {/* O KPI é um botão: alternar mostra só essas linhas. */}
          <Tooltip
            title={
              somenteDiscordantes
                ? "Showing only these branches. Click to show every branch again."
                : "Click to list only the branches with high bootstrap that not every pipeline of the aligner recovers."
            }
          >
            <Card
              size="small"
              role="button"
              tabIndex={0}
              aria-pressed={somenteDiscordantes}
              aria-label={`High bootstrap, no methodological unanimity: ${discordanciasAltoBootstrapBaixoSuporte} branches. ${
                somenteDiscordantes ? "Showing only these." : "Click to show only these."
              }`}
              onClick={() => setSomenteDiscordantes((v) => !v)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setSomenteDiscordantes((v) => !v);
                }
              }}
              style={{
                cursor: "pointer",
                borderColor: somenteDiscordantes ? token.colorPrimary : undefined,
                background: somenteDiscordantes ? token.colorPrimaryBg : undefined,
              }}
            >
              <Statistic
                title="High bootstrap, no methodological unanimity"
                value={discordanciasAltoBootstrapBaixoSuporte}
                valueStyle={
                  discordanciasAltoBootstrapBaixoSuporte > 0
                    ? { color: corDeDestaqueAmbar }
                    : undefined
                }
              />
              <Text type="secondary" style={{ fontSize: 13 }}>
                {somenteDiscordantes ? "Showing only these" : "Click to show only these"}
              </Text>
            </Card>
          </Tooltip>
        </Col>
      </Row>

      {filtroFixado && (
        <Alert
          type="info"
          showIcon
          message={`Showing only the ${linhasVisiveis.length} branch(es) of ${filtroFixado.rotulo}`}
          action={
            <Button size="small" onClick={onLimparFiltro}>
              Show all branches
            </Button>
          }
        />
      )}

      <Space>
        <Button icon={<DownloadOutlined />} onClick={exportarCsv}>
          Export CSV ({linhasVisiveis.length} rows)
        </Button>
        <Text type="secondary" style={{ fontSize: 13 }}>
          The rows listed below, with the raw bootstrap value, its metric and the
          fraction of pipelines.
        </Text>
      </Space>

      <Table
        size="small"
        tableLayout="fixed"
        columns={colunas}
        dataSource={linhasVisiveis}
        pagination={{ pageSize: 15, showSizeChanger: true }}
        onRow={(r) => ({
          onMouseEnter: () => onCladeEmFoco?.(r.cladeId),
          onMouseLeave: () => onCladeEmFoco?.(null),
          style: padraoEmFoco?.has(r.cladeId)
            ? { background: token.colorPrimaryBg }
            : undefined,
        })}
      />
    </Space>
  );
};

export default MethodologicalSupport;
