import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Col,
  Collapse,
  Descriptions,
  Empty,
  Input,
  Row,
  Select,
  Space,
  Spin,
  Statistic,
  Table,
  Tag,
  Tooltip,
  Typography,
  message,
} from "antd";
import {
  AuditOutlined,
  BranchesOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloudServerOutlined,
  CopyOutlined,
  DatabaseOutlined,
  ExperimentOutlined,
  FileProtectOutlined,
  FileTextOutlined,
  NodeIndexOutlined,
  PartitionOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  WarningOutlined,
} from "@ant-design/icons";

import { linhasDeModeloESuporte } from "./utils/resumoDeFerramentas";
import { STATUS_MAP, formatarDuracao } from "../../constants/executionStatus";
import { httpGet, httpPost } from "../../services/http";
import JsonViewer from "./utils/JsonViewer";
import { rotuloDaChave, rotuloDaEtapa, rotuloDaFerramenta } from "./utils/rotulosDaProveniencia";
import {
  FRASE_MAFFT,
  estrategiasDoMafft,
  resolverNaoDeterminismo,
  resolverReproducibilidade,
} from "./utils/naoDeterminismo";
import DetalhesTecnicos from "../common/DetalhesTecnicos";
import { REFERENCIAS_INTERNAS } from "../common/referenciasInternas";
import { formatarDataHora, formatarHora } from "../../utils/formatarData";

const { Title, Text, Paragraph } = Typography;

const copiar = async (texto, rotulo = "Value") => {
  try {
    await navigator.clipboard.writeText(texto);
    message.success(`${rotulo} copied.`);
  } catch {
    message.error("The browser blocked access to the clipboard.");
  }
};

/** Monospace with a copy button — used for run_id, commits and hashes. */
const CampoMonoCopiavel = ({ valor, truncarEm, rotulo }) => {
  if (!valor) return <Text type="secondary">—</Text>;
  const exibido =
    truncarEm && valor.length > truncarEm ? `${valor.slice(0, truncarEm)}…` : valor;
  return (
    <Space size={4}>
      <Tooltip title={valor}>
        <Text code style={{ fontSize: 12 }}>
          {exibido}
        </Text>
      </Tooltip>
      <Tooltip title="Copy">
        <Button
          type="text"
          size="small"
          icon={<CopyOutlined />}
          onClick={() => copiar(valor, rotulo)}
        />
      </Tooltip>
    </Space>
  );
};

const formatarData = formatarDataHora;

/** Same label treatment as "Review Final Settings" in pipelineConfigurator.jsx. */
/** Above this many entries, a nested object's table gets a max height and scroll. */
const LIMIAR_ROLAGEM = 15;

const capitalizarPalavras = (chave) =>
  chave.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

/**
 * Renders a parameter value in the same format as the pre-run summary
 * (`pipelineConfigurator.jsx`, "Review Final Settings" step): boolean becomes
 * Yes/No, array becomes one line per item, object becomes a nested
 * `Descriptions`. The original version didn't recurse into an object inside
 * an object — this one does, because `manifest.params` has more than one
 * level (`tree_config.subtree_config...`), which the live form never had.
 */
const renderValorParametro = (valor) => {
  if (typeof valor === "boolean") return valor ? "Yes" : "No";
  if (valor === null || valor === undefined || valor === "") {
    return <Text type="secondary">—</Text>;
  }
  if (Array.isArray(valor)) {
    if (valor.length === 0) return <Text type="secondary">None</Text>;
    return (
      <div>
        {valor.map((item, i) => (
          <div key={i} style={{ marginBottom: 4 }}>
            {typeof item === "object" && item !== null
              ? renderValorParametro(item)
              : String(item)}
          </div>
        ))}
      </div>
    );
  }
  if (typeof valor === "object") {
    const entradas = Object.entries(valor);
    const tabela = (
      <Descriptions column={1} bordered size="small" style={{ marginTop: 8 }}>
        {entradas.map(([chave, filho]) => (
          <Descriptions.Item key={chave} label={capitalizarPalavras(chave)}>
            {renderValorParametro(filho)}
          </Descriptions.Item>
        ))}
      </Descriptions>
    );
    // outputs_sha256 of a large run can pass 200 entries — without a cap,
    // the table tanks the performance of the whole page.
    if (entradas.length > LIMIAR_ROLAGEM) {
      return (
        <div style={{ maxHeight: 420, overflow: "auto", border: "1px solid #f0f0f0" }}>
          {tabela}
        </div>
      );
    }
    return tabela;
  }
  return String(valor);
};

/**
 * Provenance and reproducibility of a run — an analytical reading of the
 * `manifest.json` the pipeline has written since M2.5 (DEC-027).
 *
 * Nothing here is recomputed: every field comes straight from the manifest,
 * which is the source declared by the pipeline itself. A project with no
 * manifest (never run, or run before M2.5) has no provenance to show — the
 * screen says so explicitly instead of inventing zeros.
 */
const ProvenanceView = ({ projectName }) => {
  const [manifest, setManifest] = useState(null);
  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState(null);
  const [semManifesto, setSemManifesto] = useState(false);
  const [filtroSaidas, setFiltroSaidas] = useState("");
  const [paramsBruto, setParamsBruto] = useState(false);
  const [manifestoResumo, setManifestoResumo] = useState(true);
  const [atualizadoEm, setAtualizadoEm] = useState(null);
  // PROV (W3C, DEC-149): manifest.prov.json é gerado à parte do manifest.json
  // (conversor retroativo, docs/science/scripts/gerar_prov.py) e só existe
  // para os projetos já convertidos — ausência é estado normal, não erro.
  const [provManifest, setProvManifest] = useState(null);
  const [semProv, setSemProv] = useState(false);
  const [entidadeLinhagem, setEntidadeLinhagem] = useState(null);

  const carregar = useCallback(async () => {
    if (!projectName) return;
    setLoading(true);
    setErro(null);
    setSemManifesto(false);
    setProvManifest(null);
    setSemProv(false);
    setEntidadeLinhagem(null);

    try {
      // Igual a `detailsRes.ok ? ... : {}` de antes: sem detalhes, a tela
      // segue sem eles em vez de virar erro.
      const detailsData = await httpPost("/projects/details", [
        projectName,
      ]).catch(() => ({}));
      setDetails(detailsData[projectName] || null);

      const manifestPath = `${projectName}/out/outputs/manifest.json`;
      try {
        const resultado = await httpGet(
          `/api/file/paginated?path=${encodeURIComponent(manifestPath)}&index=0`,
        );
        setManifest(resultado.content);
      } catch (err) {
        // 404 é um estado de UI próprio ("sem manifesto"), não um erro —
        // qualquer outro status continua indo para o catch de fora.
        if (err.status === 404) {
          setSemManifesto(true);
          setManifest(null);
        } else {
          throw err;
        }
      }

      const provPath = `${projectName}/out/outputs/manifest.prov.json`;
      try {
        const resultadoProv = await httpGet(
          `/api/file/paginated?path=${encodeURIComponent(provPath)}&index=0`,
        );
        setProvManifest(resultadoProv.content);
      } catch (err) {
        if (err.status === 404) {
          setSemProv(true);
          setProvManifest(null);
        } else {
          throw err;
        }
      }

      setAtualizadoEm(new Date());
    } catch (error) {
      setErro(error.message || "Failed to load provenance.");
    } finally {
      setLoading(false);
    }
  }, [projectName]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const duracaoSegundos = useMemo(() => {
    if (!manifest?.started_at_utc) return null;
    const inicio = new Date(manifest.started_at_utc);
    if (!manifest.finished_at_utc) return null;
    const fim = new Date(manifest.finished_at_utc);
    return Math.max(Math.round((fim - inicio) / 1000), 0);
  }, [manifest]);

  const reposSujos = useMemo(() => {
    if (!manifest?.git) return [];
    return Object.entries(manifest.git).filter(([, info]) => info?.dirty);
  }, [manifest]);

  const ferramentas = useMemo(() => {
    if (!manifest) return [];
    const disponiveis = manifest.tools_available || {};
    const invocadas = manifest.tools_invoked || {};
    const nomes = new Set([...Object.keys(disponiveis), ...Object.keys(invocadas)]);
    return Array.from(nomes)
      .sort()
      .map((nome) => {
        const invocada = invocadas[nome];
        const runs = invocada?.runs || [];
        // Por execução: o campo único legado `estrategia` esconde que o MAFFT
        // roda mais de uma vez com estratégias diferentes.
        const estrategiasMafft = nome === "mafft" ? estrategiasDoMafft(runs) : [];
        const resumoPartes = [
          invocada?.model,
          nome === "mafft" ? null : invocada?.estrategia,
          invocada?.bootstrap,
        ].filter(Boolean);
        return {
          key: nome,
          nome,
          versaoDisponivel: disponiveis[nome] || null,
          foiInvocada: Boolean(invocada),
          execucoes: runs.length,
          resumo: resumoPartes.join(" · "),
          // Derivado dos comandos e dos modelos efetivos de cada execução; o
          // texto em português do manifesto só entra quando não há como derivar.
          linhasDeModelo: linhasDeModeloESuporte(nome, invocada),
          estrategiasMafft,
          detalhes: invocada
            ? Object.entries(invocada).filter(([chave]) => chave !== "runs")
            : [],
          runs,
        };
      });
  }, [manifest]);

  const naoDeterminismo = useMemo(() => resolverNaoDeterminismo(manifest), [manifest]);
  const reprodutibilidade = useMemo(() => resolverReproducibilidade(manifest), [manifest]);

  // `null` é "não aplicável/ilegível" e aparece como traço, nunca como 0.
  const linhasReprodutibilidade = useMemo(() => {
    const { configurado, efetivo } = reprodutibilidade;
    const fmt = (v) => (v === null || v === undefined ? "—" : String(v));
    const chaves = [
      ...Object.keys(configurado),
      ...Object.keys(efetivo).filter((k) => efetivo[k] !== null && !(k in configurado)),
    ];
    return chaves.map((chave) => ({
      chave,
      configurado: fmt(configurado[chave]),
      efetivo: fmt(efetivo[chave]),
    }));
  }, [reprodutibilidade]);

  const entradas = useMemo(
    () => Object.entries(manifest?.inputs_sha256 || {}).map(([caminho, hash]) => ({ caminho, hash })),
    [manifest],
  );

  const saidas = useMemo(() => {
    const todas = Object.entries(manifest?.outputs_sha256 || {}).map(([caminho, hash]) => ({
      caminho,
      hash,
    }));
    if (!filtroSaidas) return todas;
    const alvo = filtroSaidas.toLowerCase();
    return todas.filter((item) => item.caminho.toLowerCase().includes(alvo));
  }, [manifest, filtroSaidas]);

  // PROV-JSON (spec W3C) tipa alguns valores como {"$": valor, "type": "xsd:..."}
  // em vez do valor cru — desempacota os dois formatos igual.
  const desempacotarProv = (v) => (v && typeof v === "object" && "$" in v ? v.$ : v);

  const provChamadas = useMemo(() => {
    if (!provManifest) return [];
    const atividades = provManifest.activity || {};
    const agentes = provManifest.agent || {};
    const entidades = provManifest.entity || {};
    const assoc = Object.values(provManifest.wasAssociatedWith || {});
    const gerado = Object.values(provManifest.wasGeneratedBy || {});
    const informado = Object.values(provManifest.wasInformedBy || {});

    return Object.entries(atividades)
      .filter(([, a]) => a["ptm:ferramenta"])
      .map(([id, a]) => {
        const relAgente = assoc.find((r) => r["prov:activity"] === id);
        const agente = relAgente ? agentes[relAgente["prov:agent"]] : null;
        const relSaida = gerado.find((r) => r["prov:activity"] === id);
        const saida = relSaida ? entidades[relSaida["prov:entity"]] : null;
        const informantes = informado
          .filter((r) => r["prov:informed"] === id)
          .map((r) => atividades[r["prov:informant"]]?.["prov:label"])
          .filter(Boolean);

        return {
          key: id,
          rotulo: a["prov:label"] || id,
          ferramenta: a["ptm:ferramenta"],
          versao: desempacotarProv(agente?.["ptm:versao"]) || null,
          comando: a["ptm:comando"] || null,
          saida: saida?.["ptm:caminho"] || saida?.["prov:label"] || null,
          informadoPor: informantes,
        };
      })
      .sort((x, y) => x.rotulo.localeCompare(y.rotulo));
  }, [provManifest]);

  const provArquivos = useMemo(() => {
    if (!provManifest) return [];
    return Object.entries(provManifest.entity || {})
      .filter(([, e]) => e["ptm:caminho"])
      .map(([id, e]) => ({ id, rotulo: e["prov:label"] || e["ptm:caminho"] }))
      .sort((a, b) => a.rotulo.localeCompare(b.rotulo));
  }, [provManifest]);

  const provLinhagem = useMemo(() => {
    if (!provManifest || !entidadeLinhagem) return [];
    const derivacoes = Object.values(provManifest.wasDerivedFrom || {});
    const entidades = provManifest.entity || {};
    const cadeia = [entidadeLinhagem];
    const vistos = new Set(cadeia);
    let atual = entidadeLinhagem;
    // Guarda contra ciclo: WAS_DERIVED_FROM nunca deveria formar um, mas o
    // laço não pode travar a tela se algum projeto tiver um caso degenerado.
    while (true) {
      const rel = derivacoes.find((r) => r["prov:generatedEntity"] === atual);
      if (!rel || vistos.has(rel["prov:usedEntity"])) break;
      atual = rel["prov:usedEntity"];
      cadeia.push(atual);
      vistos.add(atual);
    }
    return cadeia.map((id) => entidades[id]?.["prov:label"] || entidades[id]?.["ptm:caminho"] || id);
  }, [provManifest, entidadeLinhagem]);

  if (!projectName) {
    return (
      <Empty description="Select a project to see its provenance." />
    );
  }

  if (loading && !manifest && !semManifesto) {
    return (
      <div style={{ textAlign: "center", padding: 50 }}>
        <Spin size="large" tip="Loading provenance…" />
      </div>
    );
  }

  if (erro) {
    return (
      <Alert
        type="error"
        showIcon
        message="Could not load provenance"
        description={erro}
        action={
          <Button size="small" onClick={carregar}>
            Try again
          </Button>
        }
      />
    );
  }

  const statusInfo = STATUS_MAP[details?.state] || STATUS_MAP.unknown;

  const cabecalho = (
    <Row justify="space-between" align="middle" gutter={[16, 16]}>
      <Col>
        <Title level={3} style={{ marginBottom: 0 }}>
          <AuditOutlined /> Provenance
        </Title>
        <Text type="secondary">{projectName}</Text>
      </Col>
      <Col>
        <Space direction="vertical" align="end" size={4}>
          <Button icon={<ReloadOutlined />} onClick={carregar} loading={loading}>
            Refresh
          </Button>
          {atualizadoEm && (
            <Text type="secondary" style={{ fontSize: 12 }}>
              Updated at {formatarHora(atualizadoEm)}
            </Text>
          )}
        </Space>
      </Col>
    </Row>
  );

  if (semManifesto) {
    return (
      <Space direction="vertical" style={{ width: "100%" }} size="large">
        {cabecalho}
        <Alert
          type="warning"
          showIcon
          message="This project has no execution manifest"
          description={
            <Paragraph style={{ marginBottom: 0 }}>
              Provenance (code version, environment, seeds and file hashes)
              only exists from the manifest the pipeline has written since
              M2.5. Projects never run, or run before that fix, don't have
              this record — this isn't a loading error, it's a genuine
              absence of data.
              {details?.state && (
                <>
                  {" "}
                  Current state from the log:{" "}
                  <Tag color={statusInfo.color} icon={statusInfo.icon}>
                    {statusInfo.text}
                  </Tag>
                </>
              )}
            </Paragraph>
          }
        />
      </Space>
    );
  }

  return (
    <Space direction="vertical" style={{ width: "100%" }} size="large">
      {cabecalho}

      {reposSujos.length > 0 && (
        <Alert
          type="warning"
          showIcon
          icon={<WarningOutlined />}
          message="This run was made with uncommitted changes"
          description={
            <>
              The exact code state is still captured below (commit hash per
              repository), but{" "}
              {reposSujos.map(([repo]) => (
                <Tag key={repo} color="orange">
                  {repo}
                </Tag>
              ))}
              {" "}had additional uncommitted changes at the time of this run
              — normal during active development, not a sign that the result
              is wrong. It does mean the exact binary can't be rebuilt from a
              tagged, clean checkout of that commit alone; re-running after
              the pending changes land on that commit reproduces it exactly.
            </>
          }
        />
      )}

      <Row gutter={[16, 16]}>
        <Col xs={12} md={6}>
          <Card>
            <Statistic
              title="Status"
              valueRender={() => (
                <Tag color={statusInfo.color} icon={statusInfo.icon} style={{ fontSize: 13 }}>
                  {statusInfo.text}
                </Tag>
              )}
            />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card>
            <Statistic
              title="Duration"
              value={formatarDuracao(duracaoSegundos)}
              prefix={<ClockCircleOutlined />}
            />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card>
            <Statistic
              title="Hashed artifacts"
              value={entradas.length + saidas.length}
              prefix={<FileProtectOutlined />}
            />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card>
            <Statistic
              title="Dirty repositories"
              value={reposSujos.length}
              valueStyle={{ color: reposSujos.length > 0 ? "#faad14" : "#52c41a" }}
              prefix={reposSujos.length > 0 ? <WarningOutlined /> : <CheckCircleOutlined />}
            />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card>
            <Statistic
              title="Non-deterministic steps"
              value={naoDeterminismo.itens.length}
              valueStyle={{ color: naoDeterminismo.itens.length > 0 ? "#faad14" : "#52c41a" }}
              prefix={naoDeterminismo.itens.length > 0 ? <WarningOutlined /> : <CheckCircleOutlined />}
            />
          </Card>
        </Col>
      </Row>

      <Card
        title={
          <Space>
            <WarningOutlined />
            <span>Non-deterministic steps</span>
          </Space>
        }
        size="small"
        aria-label="Non-deterministic steps"
      >
        {naoDeterminismo.derivado && (
          <Tag style={{ marginBottom: 12 }}>
            derived from the recorded commands (manifest written before this field existed)
          </Tag>
        )}
        {naoDeterminismo.itens.length === 0 ? (
          <Text>None recorded for this run.</Text>
        ) : (
          <Space direction="vertical" style={{ width: "100%" }}>
            {naoDeterminismo.itens.map((item, i) => (
              <Alert
                key={i}
                type="warning"
                showIcon
                icon={<WarningOutlined />}
                message={`${String(item.ferramenta || "").toUpperCase()} · ${rotuloDaEtapa(item.etapa) || "step"}`}
                description={
                  <Space direction="vertical" style={{ width: "100%" }}>
                    <Text>{FRASE_MAFFT}</Text>
                    <pre
                      style={{
                        margin: 0,
                        fontSize: 12,
                        background: "#fafafa",
                        padding: 8,
                        borderRadius: 4,
                        overflowX: "auto",
                        fontFamily: "monospace",
                      }}
                    >
                      {(item.comando || []).join(" ")}
                    </pre>
                    {item.fonte && (
                      <a href={item.fonte} target="_blank" rel="noopener noreferrer">
                        Source
                      </a>
                    )}
                    {(item.saidas_afetadas || []).length > 0 && (
                      <div>
                        <Text type="secondary">Affected outputs: </Text>
                        {item.saidas_afetadas.map((saida) => (
                          <Text code key={saida}>
                            {saida}
                          </Text>
                        ))}
                      </div>
                    )}
                  </Space>
                }
              />
            ))}
          </Space>
        )}
      </Card>

      <Card title="Run identity" size="small">
        <Descriptions bordered size="small" column={{ xs: 1, sm: 2 }}>
          <Descriptions.Item label="Run ID">
            <CampoMonoCopiavel valor={manifest.run_id} rotulo="run_id" />
          </Descriptions.Item>
          <Descriptions.Item label="Manifest version">
            {manifest.manifest_version ?? "—"}
          </Descriptions.Item>
          <Descriptions.Item label="Started (UTC)">
            {formatarData(manifest.started_at_utc)}
          </Descriptions.Item>
          <Descriptions.Item label="Finished (UTC)">
            {formatarData(manifest.finished_at_utc)}
          </Descriptions.Item>
          <Descriptions.Item label="Log file" span={2}>
            <Text code>{manifest.log_file || "—"}</Text>
          </Descriptions.Item>
        </Descriptions>
      </Card>

      <Card
        title={
          <Space>
            <BranchesOutlined />
            <span>Code (git)</span>
          </Space>
        }
        size="small"
      >
        <Table
          size="small"
          pagination={false}
          rowKey={([repo]) => repo}
          dataSource={Object.entries(manifest.git || {})}
          columns={[
            { title: "Repository", render: ([repo]) => <Text strong>{repo}</Text> },
            { title: "Branch", render: ([, info]) => info?.branch || "—" },
            {
              title: "Commit",
              render: ([, info]) =>
                info?.commit ? (
                  <CampoMonoCopiavel valor={info.commit} truncarEm={12} rotulo="commit" />
                ) : (
                  "—"
                ),
            },
            {
              title: "State",
              render: ([, info]) =>
                info?.dirty ? (
                  <Tag color="orange">uncommitted changes</Tag>
                ) : (
                  <Tag color="green">clean</Tag>
                ),
            },
          ]}
        />
      </Card>

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}>
          <Card
            title={
              <Space>
                <CloudServerOutlined />
                <span>Execution environment</span>
              </Space>
            }
            size="small"
            style={{ height: "100%" }}
          >
            {manifest.environment ? (
              <Descriptions bordered size="small" column={1}>
                {Object.entries(manifest.environment).map(([chave, valor]) => (
                  <Descriptions.Item key={chave} label={rotuloDaChave(chave)}>
                    {String(valor)}
                  </Descriptions.Item>
                ))}
              </Descriptions>
            ) : (
              <Empty description="Environment not recorded." />
            )}
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card
            title={
              <Space>
                <SafetyCertificateOutlined />
                <span>Seeds and determinism parameters</span>
              </Space>
            }
            size="small"
            style={{ height: "100%" }}
          >
            {linhasReprodutibilidade.length > 0 ? (
              <>
                {reprodutibilidade.derivado && (
                  <Tag style={{ marginBottom: 12 }}>
                    derived from the recorded commands (manifest written before this field existed)
                  </Tag>
                )}
                <Table
                  size="small"
                  bordered
                  pagination={false}
                  rowKey="chave"
                  dataSource={linhasReprodutibilidade}
                  columns={[
                    { title: "Parameter", dataIndex: "chave", render: (c) => rotuloDaChave(c) },
                    { title: "Configured", dataIndex: "configurado" },
                    { title: "Used in the commands", dataIndex: "efetivo" },
                  ]}
                />
              </>
            ) : (
              <Empty description="No determinism parameter declared for this run." />
            )}
          </Card>
        </Col>
      </Row>

      <Card
        title={
          <Space>
            <ExperimentOutlined />
            <span>Tools</span>
            <Badge count={ferramentas.filter((f) => f.foiInvocada).length} showZero color="#52c41a" />
          </Space>
        }
        size="small"
      >
        <Table
          size="small"
          rowKey="key"
          dataSource={ferramentas}
          pagination={false}
          columns={[
            { title: "Tool", dataIndex: "nome", render: (n) => rotuloDaFerramenta(n) },
            {
              title: "Available version",
              dataIndex: "versaoDisponivel",
              render: (v) => v || <Text type="secondary">not detected</Text>,
            },
            {
              title: "Invoked in this run",
              dataIndex: "foiInvocada",
              render: (v, r) =>
                v ? (
                  <Tag color="blue">{r.execucoes} run(s)</Tag>
                ) : (
                  <Tag>no</Tag>
                ),
            },
            {
              title: "Model / strategy",
              dataIndex: "resumo",
              render: (resumo, r) =>
                r.estrategiasMafft.length > 0 ? (
                  <Space direction="vertical" size={0}>
                    {r.estrategiasMafft.map((estrategia, i) => (
                      <span key={i}>
                        Run {i + 1}: {estrategia || "—"}
                      </span>
                    ))}
                  </Space>
                ) : r.linhasDeModelo ? (
                  <Space direction="vertical" size={0}>
                    {r.linhasDeModelo.map((linha) => (
                      <span key={linha}>{linha}</span>
                    ))}
                  </Space>
                ) : (
                  resumo
                ),
            },
          ]}
          expandable={{
            rowExpandable: (r) => r.foiInvocada,
            expandedRowRender: (r) => (
              <Space direction="vertical" style={{ width: "100%" }}>
                {r.detalhes.length > 0 && (
                  <Space wrap>
                    {r.detalhes.map(([chave, valor]) => (
                      <Tag key={chave}>
                        {rotuloDaChave(chave)}: {String(valor)}
                      </Tag>
                    ))}
                  </Space>
                )}
                {r.runs.map((run, i) => (
                  <div key={i}>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      → {run.saida}
                    </Text>
                    <pre
                      style={{
                        margin: "4px 0 0",
                        fontSize: 12,
                        background: "#fafafa",
                        padding: 8,
                        borderRadius: 4,
                        overflowX: "auto",
                      }}
                    >
                      {(run.command || []).join(" ")}
                    </pre>
                  </div>
                ))}
              </Space>
            ),
          }}
        />
      </Card>

      <Card
        title={
          <Space>
            <NodeIndexOutlined />
            <span>W3C Provenance (PROV)</span>
            {provManifest && (
              <Badge count={provChamadas.length} showZero color="#1677ff" />
            )}
          </Space>
        }
        size="small"
      >
        {semProv ? (
          <Empty
            description={
              <>
                <Paragraph style={{ marginBottom: 0 }}>
                  This project has no PROV graph yet. It is generated
                  retroactively from the manifest and only exists for projects
                  already converted — this isn&apos;t a loading error, it&apos;s a
                  genuine absence of data.
                </Paragraph>
                <DetalhesTecnicos>{REFERENCIAS_INTERNAS.provRetroativo}</DetalhesTecnicos>
              </>
            }
          />
        ) : !provManifest ? (
          <Spin />
        ) : (
          <Space direction="vertical" style={{ width: "100%" }} size="middle">
            <Row gutter={[16, 16]}>
              <Col xs={8}>
                <Statistic
                  title="Activities"
                  value={Object.keys(provManifest.activity || {}).length}
                />
              </Col>
              <Col xs={8}>
                <Statistic
                  title="Entities"
                  value={Object.keys(provManifest.entity || {}).length}
                />
              </Col>
              <Col xs={8}>
                <Statistic
                  title="Agents"
                  value={Object.keys(provManifest.agent || {}).length}
                />
              </Col>
            </Row>

            {provChamadas.length === 0 && (
              <Alert
                type="info"
                showIcon
                message="No per-call activity in this project's provenance"
                description={
                  <>
                    This run's manifest didn't record per-tool-call detail, so the{" "}
                    {Object.keys(provManifest.activity || {}).length} activities above only cover
                    the run as a whole and there's no per-tool row to list here.
                    File lineage below is still complete.
                    <DetalhesTecnicos>{REFERENCIAS_INTERNAS.provSemChamadas}</DetalhesTecnicos>
                  </>
                }
              />
            )}

            <Table
              size="small"
              rowKey="key"
              dataSource={provChamadas}
              pagination={{ pageSize: 10 }}
              columns={[
                { title: "Tool", dataIndex: "ferramenta" },
                {
                  title: "Version",
                  dataIndex: "versao",
                  render: (v) => v || <Text type="secondary">—</Text>,
                },
                {
                  title: "Command",
                  dataIndex: "comando",
                  render: (v) =>
                    v ? (
                      <Text
                        code
                        style={{ fontSize: 12, wordBreak: "break-word", overflowWrap: "anywhere" }}
                      >
                        {v}
                      </Text>
                    ) : (
                      "—"
                    ),
                },
                {
                  title: "Output",
                  dataIndex: "saida",
                  render: (v) =>
                    v ? (
                      <Text
                        code
                        style={{ fontSize: 12, wordBreak: "break-word", overflowWrap: "anywhere" }}
                      >
                        {v}
                      </Text>
                    ) : (
                      "—"
                    ),
                },
                {
                  title: "Informed by",
                  dataIndex: "informadoPor",
                  render: (v) =>
                    v?.length ? (
                      v.map((l) => (
                        <Tag key={l} color="purple">
                          {l}
                        </Tag>
                      ))
                    ) : (
                      <Text type="secondary">—</Text>
                    ),
                },
              ]}
            />

            <div>
              <Text strong>Trace file lineage: </Text>
              <Select
                showSearch
                allowClear
                placeholder="Select a file"
                style={{ width: "100%", maxWidth: 360 }}
                value={entidadeLinhagem || undefined}
                onChange={setEntidadeLinhagem}
                options={provArquivos.map((a) => ({ value: a.id, label: a.rotulo }))}
                optionFilterProp="label"
              />
              {provLinhagem.length > 1 && (
                <div style={{ marginTop: 8, display: "flex", flexWrap: "wrap", gap: 4, alignItems: "center" }}>
                  {provLinhagem.map((rotulo, i) => (
                    <React.Fragment key={i}>
                      <Tag
                        color={i === 0 ? "blue" : "default"}
                        style={{ maxWidth: "100%", whiteSpace: "normal", wordBreak: "break-word", overflowWrap: "anywhere" }}
                      >
                        {rotulo}
                      </Tag>
                      {i < provLinhagem.length - 1 && <span>←</span>}
                    </React.Fragment>
                  ))}
                </div>
              )}
            </div>

            <Collapse
              items={[
                {
                  key: "prov-bruto",
                  label: "Raw PROV-JSON",
                  children: <JsonViewer data={provManifest} nomeArquivo="manifest.prov.json" />,
                },
              ]}
            />
          </Space>
        )}
      </Card>

      <Card
        title={
          <Space>
            <DatabaseOutlined />
            <span>Artifact integrity (SHA-256)</span>
          </Space>
        }
        size="small"
      >
        <Collapse
          defaultActiveKey={entradas.length > 0 ? ["entradas"] : []}
          items={[
            {
              key: "entradas",
              label: `Inputs (${entradas.length})`,
              children: (
                <Table
                  size="small"
                  rowKey="caminho"
                  dataSource={entradas}
                  pagination={false}
                  columns={[
                    {
                      title: "Path",
                      dataIndex: "caminho",
                      render: (v) => <Text code style={{ fontSize: 12 }}>{v}</Text>,
                    },
                    {
                      title: "SHA-256",
                      dataIndex: "hash",
                      render: (v) => <CampoMonoCopiavel valor={v} truncarEm={16} rotulo="hash" />,
                    },
                  ]}
                />
              ),
            },
            {
              key: "saidas",
              label: `Outputs (${saidas.length}${filtroSaidas ? ` of ${Object.keys(manifest.outputs_sha256 || {}).length}` : ""})`,
              children: (
                <Space direction="vertical" style={{ width: "100%" }}>
                  <Input.Search
                    allowClear
                    placeholder="Filter by path"
                    value={filtroSaidas}
                    onChange={(e) => setFiltroSaidas(e.target.value)}
                    style={{ maxWidth: 320 }}
                  />
                  <Table
                    size="small"
                    rowKey="caminho"
                    dataSource={saidas}
                    pagination={{ pageSize: 10, showSizeChanger: true }}
                    columns={[
                      {
                        title: "Path",
                        dataIndex: "caminho",
                        render: (v) => <Text code style={{ fontSize: 12 }}>{v}</Text>,
                      },
                      {
                        title: "SHA-256",
                        dataIndex: "hash",
                        render: (v) => <CampoMonoCopiavel valor={v} truncarEm={16} rotulo="hash" />,
                      },
                    ]}
                  />
                </Space>
              ),
            },
          ]}
        />
      </Card>

      <Card
        title="Workflow parameters"
        size="small"
        extra={
          manifest.params && (
            <Tooltip title={paramsBruto ? "View as summary" : "View raw JSON"}>
              <Button
                size="small"
                icon={paramsBruto ? <PartitionOutlined /> : <FileTextOutlined />}
                onClick={() => setParamsBruto((v) => !v)}
              >
                {paramsBruto ? "Summary" : "Raw"}
              </Button>
            </Tooltip>
          )
        }
      >
        {manifest.params ? (
          paramsBruto ? (
            <JsonViewer data={manifest.params} nomeArquivo="params" />
          ) : (
            <Descriptions bordered column={1} size="small">
              {Object.entries(manifest.params).map(([chave, valor]) => (
                <Descriptions.Item key={chave} label={capitalizarPalavras(chave)}>
                  {renderValorParametro(valor)}
                </Descriptions.Item>
              ))}
            </Descriptions>
          )
        ) : (
          <Empty description="No parameters recorded." />
        )}
      </Card>

      <Collapse
        items={[
          {
            key: "bruto",
            label: "Raw manifest",
            extra: (
              <Tooltip title={manifestoResumo ? "View raw JSON" : "View as summary"}>
                <Button
                  size="small"
                  icon={manifestoResumo ? <FileTextOutlined /> : <PartitionOutlined />}
                  onClick={(e) => {
                    e.stopPropagation();
                    setManifestoResumo((v) => !v);
                  }}
                >
                  {manifestoResumo ? "Raw" : "Summary"}
                </Button>
              </Tooltip>
            ),
            children: manifestoResumo ? (
              <Descriptions bordered column={1} size="small">
                {Object.entries(manifest).map(([chave, valor]) => (
                  <Descriptions.Item key={chave} label={capitalizarPalavras(chave)}>
                    {renderValorParametro(valor)}
                  </Descriptions.Item>
                ))}
              </Descriptions>
            ) : (
              <JsonViewer data={manifest} nomeArquivo="manifest.json" />
            ),
          },
        ]}
      />
    </Space>
  );
};

export default ProvenanceView;
