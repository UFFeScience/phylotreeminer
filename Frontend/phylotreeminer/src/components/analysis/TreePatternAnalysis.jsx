import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  Card,
  Table,
  Tag,
  Spin,
  Alert,
  Typography,
  Space,
  Statistic,
  Row,
  Col,
  Collapse,
  List,
  Button,
  Flex,
  InputNumber,
  Tooltip,
  Popover,
  Badge,
  Dropdown,
  theme,
} from "antd";
import {
  ClusterOutlined,
  InfoCircleOutlined,
  ExportOutlined,
} from "@ant-design/icons";
import TableExporter from "../../utils/TableExporter";
import {
  CLADO_TOOLTIP,
  CLADO_UNIDADE,
  PADRAO_DEFINICAO,
  THETA_AVISO,
  rotuloPadroesAteTheta,
  rotuloPadroesDesdeTheta,
} from "./terminologiaFpmax";
import { httpGet } from "../../services/http";
import { resumirPadrao } from "./cruzamentoDeRobustez";

const { Title, Text } = Typography;
const { Panel } = Collapse;

/**
 * Padrões FPMax (padrões maximais frequentes de clados, `03-metricas §4.2`).
 *
 * As props depois de `projectName` são opcionais e vêm de `PainelDeRobustez`,
 * que liga cada padrão aos seus clados na tabela de bootstrap × suporte
 * metodológico. Sem elas o componente funciona sozinho, como antes.
 */
const TreePatternAnalysis = ({
  projectName,
  cladesComBootstrap,
  cladeEmFoco,
  onPadroesCarregados,
  onPadraoEmFoco,
  onFixarPadrao,
}) => {
  const { token } = theme.useToken();
  const [analysisData, setAnalysisData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  // 404 é estado do projeto, não falha: uma execução interrompida antes da
  // mineração (o ZIKV-478 original, DEC-150) não tem `all_results_fpmax.csv`.
  const [semPadroes, setSemPadroes] = useState(false);
  const [rareThreshold, setRareThreshold] = useState(0.3);
  const [robustThreshold, setRobustThreshold] = useState(0.4);
  const [method_sensitive_signatures, setMethod_sensitive_signatures] =
    useState({});
  const [topologically_robust, setTopologically_robust] = useState({});
  const [pattern_statistics, setPattern_statistics] = useState({});
  const [tree_coverage, setTree_coverage] = useState({});

  const analysisCache = useRef(new Map());

  const fetchAnalysis = async () => {
    setLoading(true);
    setError(null);
    setSemPadroes(false);

    try {
      const cacheKey = `${projectName}_${rareThreshold}_${robustThreshold}`;

      // O acerto de cache precisa repor as quatro listas também: antes só
      // `analysisData` era reposto, e voltar a um limiar já visto deixava as
      // tabelas com os padrões do limiar anterior.
      const aplicar = (data) => {
        setAnalysisData(data);
        setMethod_sensitive_signatures(data.method_sensitive_signatures);
        setTopologically_robust(data.topologically_robust);
        setPattern_statistics(data.pattern_statistics);
        setTree_coverage(data.tree_coverage);
      };

      if (analysisCache.current.has(cacheKey)) {
        aplicar(analysisCache.current.get(cacheKey));
        setLoading(false);
        return;
      }

      const data = await httpGet(
        `/api/tree/pattern-analysis/${projectName}?rare_threshold=${rareThreshold}&robust_threshold=${robustThreshold}`,
      );

      analysisCache.current.set(cacheKey, data);
      aplicar(data);
    } catch (err) {
      if (err.status === 404) {
        setSemPadroes(true);
      } else {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (projectName) {
      fetchAnalysis();
    }
  }, [projectName]);

  useEffect(() => {
    onPadroesCarregados?.({
      sensiveis: method_sensitive_signatures,
      robustos: topologically_robust,
      esquemaCorrigido: pattern_statistics?.support_schema?.corrected ?? null,
    });
  }, [
    method_sensitive_signatures,
    topologically_robust,
    pattern_statistics,
    onPadroesCarregados,
  ]);

  const sharedSensitiveSequences = useMemo(() => {
    if (
      !method_sensitive_signatures ||
      !Array.isArray(method_sensitive_signatures)
    )
      return [];
    const counts = {};
    method_sensitive_signatures.forEach((item) => {
      const uniqueInRow = new Set(item.terminals || []);
      uniqueInRow.forEach((taxa) => {
        counts[taxa] = (counts[taxa] || 0) + 1;
      });
    });
    return Object.entries(counts)
      .filter(([_, count]) => count > 1)
      .sort((a, b) => b[1] - a[1])
      .map(([taxa, count]) => ({ taxa, count }));
  }, [method_sensitive_signatures]);

  const sharedRobustSequences = useMemo(() => {
    if (!topologically_robust || !Array.isArray(topologically_robust))
      return [];
    const counts = {};
    topologically_robust.forEach((item) => {
      const uniqueInRow = new Set(item.terminals || []);
      uniqueInRow.forEach((taxa) => {
        counts[taxa] = (counts[taxa] || 0) + 1;
      });
    });
    return Object.entries(counts)
      .filter(([_, count]) => count > 1)
      .map(([taxa, count]) => ({ taxa, count }));
  }, [topologically_robust]);

  if (loading) {
    return (
      <div
        style={{ display: "flex", justifyContent: "center", padding: "40px" }}
      >
        <Spin size="large" tip="Analyzing tree patterns..." />
      </div>
    );
  }

  if (semPadroes) {
    return (
      <Alert
        message="No FPMax patterns for this project"
        description="This run has no pattern-mining output (all_results_fpmax.csv or metadata.json). The subtree mining stage did not run or did not finish — typically an interrupted execution. The trees and the other panels are still available."
        type="info"
        showIcon
      />
    );
  }

  if (error) {
    return (
      <Alert
        message="Analysis Error"
        description={error}
        type="error"
        showIcon
        action={
          <Button size="small" onClick={fetchAnalysis}>
            Try Again
          </Button>
        }
      />
    );
  }

  if (!analysisData || Object.keys(analysisData).length === 0) {
    return (
      <Alert
        message="No Data Available"
        description="Pattern analysis returned no data."
        type="info"
        showIcon
      />
    );
  }

  const patternColumns = [
    {
      title: (
        <Space>
          {CLADO_UNIDADE}
          <Tooltip title={CLADO_TOOLTIP}>
            <InfoCircleOutlined />
          </Tooltip>
        </Space>
      ),
      dataIndex: "node_names",
      key: "pattern",
      render: (nodes, record) => {
        if (!nodes || nodes.length === 0) return "-";

        const terminals = record.terminals || [];
        const maxVisible = 3;
        const visibleNodes = nodes.slice(0, maxVisible);
        const hiddenNodes = nodes.slice(maxVisible);

        const makeTooltipContent = (nodeName) => {
          const seqs = record.terminals_by_node?.[nodeName] ?? [];
          return (
            <div
              style={{
                maxWidth: 320,
                maxHeight: 240,
                overflowY: "auto",
                backgroundColor: "white",
              }}
            >
              <Text strong style={{ fontSize: 11 }}>
                Sequences in this subtree:
              </Text>
              <div
                style={{
                  marginTop: 4,
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 4,
                }}
              >
                {seqs.length > 0 ? (
                  seqs.map((seq, i) => (
                    <Tag key={i} style={{ fontSize: 10, margin: 0 }}>
                      {seq}
                    </Tag>
                  ))
                ) : (
                  <Text type="secondary" style={{ fontSize: 10 }}>
                    No sequences
                  </Text>
                )}
              </div>
            </div>
          );
        };

        return (
          <Space size={[0, 4]} wrap>
            {visibleNodes.map((node, index) => (
              <Tooltip
                key={index}
                title={makeTooltipContent(node)}
                trigger="hover"
              >
                <Tag color="blue" style={{ cursor: "default" }}>
                  {node} | N. Seqs.:{" "}
                  {(record.terminals_by_node?.[node] ?? []).length}
                </Tag>
              </Tooltip>
            ))}
            {hiddenNodes.length > 0 && (
              <Popover
                content={
                  <div
                    style={{
                      maxWidth: 400,
                      maxHeight: 600,
                      display: "flex",
                      flexWrap: "wrap",
                      gap: "4px",
                      overflow: "auto",
                    }}
                  >
                    {hiddenNodes.map((node, index) => (
                      <Tooltip
                        key={index}
                        title={makeTooltipContent(node)}
                        trigger="hover"
                      >
                        <Tag color="blue" style={{ cursor: "default" }}>
                          {node} | N. Seqs.:{" "}
                          {(record.terminals_by_node?.[node] ?? []).length}
                        </Tag>
                      </Tooltip>
                    ))}
                  </div>
                }
                title="Additional bipartitions"
                trigger="hover"
              >
                <Tag
                  color="blue"
                  style={{ cursor: "pointer", borderStyle: "dashed" }}
                >
                  + {hiddenNodes.length} more...
                </Tag>
              </Popover>
            )}
          </Space>
        );
      },
    },
    {
      title: (
        <Space>
          Support
          <Tooltip title="FPMax support: fraction of trees (pipelines, every aligner) that contain every clade of this pattern at once.">
            <InfoCircleOutlined />
          </Tooltip>
        </Space>
      ),
      dataIndex: "support",
      key: "support",
      render: (support) => `${(support * 100).toFixed(1)}%`,
      sorter: (a, b) => a.support - b.support,
    },
    {
      title: "Size (clades)",
      dataIndex: "size",
      key: "size",
      sorter: (a, b) => a.size - b.size,
    },
  ];

  if (cladesComBootstrap) {
    patternColumns.push({
      title: "Bootstrap × method. support",
      key: "cruzamento",
      render: (_, record) => {
        const resumo = resumirPadrao(record.pattern, cladesComBootstrap);
        if (resumo.nPareados === 0) {
          return (
            <Tooltip title="None of this pattern's clades is identical to a branch in the bootstrap table below (clade only found in trees without bootstrap, or a project mined before D29, with legacy clade identity). Patterns, bootstrap and dates share one identifier: the canonical bipartition.">
              <Text type="secondary">no linked clade</Text>
            </Tooltip>
          );
        }
        const rotulo = `FPMax pattern of ${resumo.nClados} clade(s), support ${(record.support * 100).toFixed(1)}%`;
        return (
          <Space size={4} wrap>
            <Tooltip title="Clades of this pattern that have a branch with bootstrap in the table below. Hover to highlight them there; click to show only them.">
              <Tag
                color="blue"
                style={{ cursor: "pointer", marginInlineEnd: 0 }}
                onClick={(e) => {
                  e.stopPropagation();
                  onFixarPadrao?.({
                    ids: new Set(resumo.idsPareados),
                    rotulo,
                  });
                }}
              >
                {resumo.nPareados}/{resumo.nClados} linked
              </Tag>
            </Tooltip>
            {resumo.nDiscordantes > 0 && (
              <Tooltip title="Clades of this pattern with high bootstrap in some tree (above the threshold adopted for its metric — today only UFBoot ≥ 95) but not recovered by every pipeline of that aligner — high sampling support without methodological robustness.">
                <Tag color="warning" style={{ marginInlineEnd: 0 }}>
                  {resumo.nDiscordantes} discordant
                </Tag>
              </Tooltip>
            )}
            {resumo.nConcordantes > 0 && (
              <Tooltip title="Clades of this pattern with high bootstrap (above the threshold adopted for its metric — today only UFBoot ≥ 95), never discordant, and recovered by every pipeline of that aligner — robust to resampling and to the choice of method.">
                <Tag color="success" style={{ marginInlineEnd: 0 }}>
                  {resumo.nConcordantes} robust on both
                </Tag>
              </Tooltip>
            )}
          </Space>
        );
      },
    });
  }

  // Realce do padrão que contém o clado em foco na tabela de bootstrap, e
  // aviso ao painel de qual padrão está sob o ponteiro.
  const propsDaLinha = (record) => ({
    onMouseEnter: () => onPadraoEmFoco?.(new Set(record.pattern || [])),
    onMouseLeave: () => onPadraoEmFoco?.(null),
    style:
      cladeEmFoco != null && (record.pattern || []).includes(cladeEmFoco)
        ? { background: token.colorPrimaryBg }
        : undefined,
  });

  const expandedRowRender = (record) => {
    return (
      <div style={{ padding: "10px 20px", backgroundColor: "#f9f9f9" }}>
        <Text strong>Taxa (Sequences) in this pattern:</Text>
        <div
          style={{
            marginTop: 8,
            display: "flex",
            flexWrap: "wrap",
            gap: "8px",
          }}
        >
          {record.terminals?.map((taxa, idx) => (
            <Tag key={idx}>
              {
                <a
                  href={`https://www.ncbi.nlm.nih.gov/nuccore/${taxa}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Button
                    icon={<ExportOutlined />}
                    size="small"
                    type="link"
                    style={{ fontSize: 10 }}
                  >
                    {taxa}
                  </Button>
                </a>
              }
            </Tag>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div style={{ padding: "24px" }}>
      <Flex justify="space-between" align="center" style={{ marginBottom: 16 }}>
        <div>
          <Title level={3} style={{ marginBottom: 4 }}>
            Tree Pattern Analysis
          </Title>
          <Text type="secondary" style={{ fontSize: 13 }}>
            {PADRAO_DEFINICAO}{" "}
            <Tooltip title={CLADO_TOOLTIP}>
              <InfoCircleOutlined />
            </Tooltip>
          </Text>
        </div>
        <Space direction="vertical" style={{ padding: 12 }}>
          <Title strong level={4} style={{ margin: 0 }}>
            Thresholds
          </Title>
          <Space align="end" style={{ width: "100%", justifyContent: "space-between" }}>
            <Space direction="vertical" size={2}>
              <Text type="secondary" strong style={{ fontSize: 13 }}>
                At most: θ (0–1)
              </Text>
              <InputNumber
                value={rareThreshold}
                min={0.1}
                max={1.0}
                step={0.1}
                onChange={setRareThreshold}
                style={{ width: 100 }}
              />
            </Space>
            <Space direction="vertical" size={2}>
              <Text type="secondary" strong style={{ fontSize: 13 }}>
                At least: θ (0–1)
              </Text>
              <InputNumber
                value={robustThreshold}
                min={0.1}
                max={1.0}
                step={0.1}
                onChange={setRobustThreshold}
                style={{ width: 100 }}
              />
            </Space>
            <Button type="primary" onClick={fetchAnalysis} loading={loading}>
              Apply Filter
            </Button>
          </Space>
          <Text type="secondary" style={{ fontSize: 12, maxWidth: 360 }}>
            {THETA_AVISO}
          </Text>
        </Space>
      </Flex>

      {pattern_statistics.discarded_by_size > 0 && (
        <Alert
          message={`${pattern_statistics.discarded_by_size} of ${pattern_statistics.patterns_in_source} patterns are hidden by the size filter`}
          description={
            `Sizes discarded: ${pattern_statistics.discarded_sizes.join(", ")}. ` +
            `Current filter keeps patterns between ${pattern_statistics.size_filter.min} and ` +
            `${pattern_statistics.size_filter.max} items. The largest patterns carry the most ` +
            `phylogenetic content, so this filter can hide precisely what matters.`
          }
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
        />
      )}

      {/* Quatro cartões, cada número uma vez só (R-05): os antigos "antigos
          cartões de clados por limiar repetiam as mesmas
          contagens dos cartões de padrões (42 e 58), com outro nome. */}
      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col span={6}>
          <Card>
            <Tooltip title={PADRAO_DEFINICAO}>
              <Statistic
                title="Patterns"
                value={pattern_statistics.total_patterns}
                prefix={<ClusterOutlined />}
              />
            </Tooltip>
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic
              title={rotuloPadroesAteTheta(rareThreshold)}
              value={pattern_statistics.method_sensitive_count}
            />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic
              title={rotuloPadroesDesdeTheta(robustThreshold)}
              value={pattern_statistics.topologically_robust_count}
            />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic
              title="Average pattern size"
              value={pattern_statistics.avg_pattern_size.toFixed(2)}
              suffix="clades"
            />
          </Card>
        </Col>
      </Row>

      <Row gutter={16} style={{ marginBottom: 16 }}></Row>

      <Collapse style={{ marginBottom: 24 }}>
        <Panel
          header={rotuloPadroesAteTheta(rareThreshold)}
          key="1"
        >
          {sharedSensitiveSequences.length > 0 && (
            <div style={{ marginBottom: 16 }}>
              <Dropdown
                placement="topLeft"
                trigger={["hover"]}
                popupRender={() => (
                  <div
                    style={{
                      backgroundColor: "#fff",
                      padding: "8px",
                      borderRadius: "8px",
                      boxShadow:
                        "0 6px 16px 0 rgba(0,0,0,0.08), 0 3px 6px -4px rgba(0,0,0,0.12)",
                      border: "1px solid #0B7DCF34",
                      width: "600px",
                    }}
                  >
                    <div
                      style={{
                        marginBottom: 12,
                        borderBottom: "1px solid #f0f0f0",
                        paddingBottom: 8,
                      }}
                    >
                      <Text strong>Shared sequences in patterns shared by at most θ of the trees</Text>
                      <br />
                      <Text type="secondary" style={{ fontSize: 13 }}>
                        Ranked by frequency across patterns
                      </Text>
                    </div>

                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: "16px",
                        maxHeight: "200px",
                        overflowY: "auto",
                        padding: "4px",
                      }}
                    >
                      {sharedSensitiveSequences.map(({ taxa, count }) => (
                        <Badge
                          key={taxa}
                          count={count}
                          size="small"
                          color="blue"
                          offset={[2, 2]}
                        >
                          <Tag
                            color="geekblue"
                            variant="filled"
                            style={{ marginRight: 0 }}
                          >
                            <a
                              href={`https://www.ncbi.nlm.nih.gov/nuccore/${taxa}`}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <Button
                                icon={<ExportOutlined />}
                                size="small"
                                type="link"
                                style={{ fontSize: 10 }}
                              >
                                {taxa}
                              </Button>
                            </a>
                          </Tag>
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              >
                <div
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    padding: "4px 8px",
                    backgroundColor: "#108FE938",
                    border: "1px solid #0B7DCF34",
                    borderRadius: "6px",
                    cursor: "pointer",
                  }}
                >
                  <Space>
                    <InfoCircleOutlined style={{ color: "#126BCA" }} />
                    <Text style={{ color: "#126BCA" }}>
                      View Shared Sequences ({sharedSensitiveSequences.length})
                    </Text>
                  </Space>
                </div>
              </Dropdown>
            </div>
          )}

          <TableExporter
            columns={patternColumns}
            dataSource={method_sensitive_signatures}
            filename="MethodSensitiveSignatures.csv"
          />
          <Table
            columns={patternColumns}
            dataSource={method_sensitive_signatures.map((item, index) => ({
              ...item,
              key: index,
            }))}
            expandable={{ expandedRowRender }}
            pagination={{ pageSize: 10 }}
            size="small"
            onRow={propsDaLinha}
          />
        </Panel>
      </Collapse>

      <Collapse style={{ marginBottom: 24 }}>
        <Panel
          header={rotuloPadroesDesdeTheta(robustThreshold)}
          key="2"
        >
          {sharedRobustSequences.length > 0 && (
            <div style={{ marginBottom: 16 }}>
              <Dropdown
                placement="topLeft"
                trigger={["hover"]}
                popupRender={() => (
                  <div
                    style={{
                      backgroundColor: "#fff",
                      padding: "8px",
                      borderRadius: "8px",
                      boxShadow:
                        "0 6px 16px 0 rgba(0,0,0,0.08), 0 3px 6px -4px rgba(0,0,0,0.12)",
                      border: "1px solid #0B7DCF34",
                      width: "600px",
                    }}
                  >
                    <div
                      style={{
                        marginBottom: 12,
                        borderBottom: "1px solid #f0f0f0",
                        paddingBottom: 8,
                      }}
                    >
                      <Text strong>Shared sequences in patterns shared by at least θ of the trees</Text>
                      <br />
                      <Text type="secondary" style={{ fontSize: 13 }}>
                        Ranked by frequency across patterns
                      </Text>
                    </div>

                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: "16px",
                        maxHeight: "200px",
                        overflowY: "auto",
                        padding: "4px",
                      }}
                    >
                      {sharedRobustSequences.map(({ taxa, count }) => (
                        <Badge
                          key={taxa}
                          count={count}
                          size="small"
                          color="green"
                          offset={[2, 2]}
                        >
                          <Tag
                            color="green"
                            variant="filled"
                            style={{ marginRight: 0 }}
                          >
                            <a
                              href={`https://www.ncbi.nlm.nih.gov/nuccore/${taxa}`}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <Button
                                icon={<ExportOutlined />}
                                size="small"
                                type="link"
                                style={{ fontSize: 10 }}
                              >
                                {taxa}
                              </Button>
                            </a>
                          </Tag>
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              >
                <div
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    padding: "4px 8px",
                    backgroundColor: "#10E96A38",
                    border: "1px solid #0ED46156",
                    borderRadius: "6px",
                    cursor: "pointer",
                  }}
                >
                  <Space>
                    <InfoCircleOutlined style={{ color: "#457A10" }} />
                    <Text style={{ color: "#457A10" }}>
                      View Shared Sequences ({sharedRobustSequences.length})
                    </Text>
                  </Space>
                </div>
              </Dropdown>
            </div>
          )}
          <TableExporter
            columns={patternColumns}
            dataSource={topologically_robust}
            filename="TopologicallyRobustSignatures.csv"
          />
          <Table
            columns={patternColumns}
            dataSource={topologically_robust.map((item, index) => ({
              ...item,
              key: index,
            }))}
            expandable={{ expandedRowRender }}
            pagination={{ pageSize: 10 }}
            size="small"
            onRow={propsDaLinha}
          />
        </Panel>
      </Collapse>

      <Card title="Coverage per Tree" style={{ marginBottom: 8 }}>
        <Alert
          message="Methodological Performance Analysis"
          description={
            <ul style={{ paddingLeft: 20, margin: 0 }}>
              <li>
                <b>Bipartition occurrences in patterns:</b> How many (pattern,
                bipartition) pairs have the bipartition in this specific tree. A
                bipartition that belongs to several patterns is counted once per
                pattern.
                {/* A highly discrepant number may
                indicate that the algorithm forces unrealistic groupings or,
                conversely, fails to properly resolve the topology. */}
              </li>
              <li>
                <b>Average support:</b> Mean FPMax support of the patterns counted
                in those pairs.
                {/* Higher values mean that the clades
                produced by this method are strongly supported by the other
                trees in the project. */}
              </li>
              <li>
                <b>Pattern size:</b> The range of sizes (clades per pattern) of
                the patterns counted for this tree.
                {/* It
                helps determine whether the method performs better at resolving
                small, recent groups (smaller sizes) or only major ancestral
                divisions (larger sizes). */}
              </li>
            </ul>
          }
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
        />
        <List
          dataSource={Object.entries(tree_coverage)}
          renderItem={([treeName, stats]) => (
            <List.Item>
              <List.Item.Meta
                title={treeName}
                description={
                  <Space direction="vertical">
                    <Text>Bipartition occurrences in patterns: {stats.pattern_count}</Text>
                    <Text>
                      Average support: {(stats.avg_support * 100).toFixed(1)}%
                    </Text>
                    <Text>
                      Pattern size: {stats.size_range.min}-{stats.size_range.max}{" "}
                      clades (avg: {stats.size_range.avg.toFixed(1)})
                    </Text>
                  </Space>
                }
              />
            </List.Item>
          )}
        />
      </Card>
    </div>
  );
};

export default TreePatternAnalysis;
