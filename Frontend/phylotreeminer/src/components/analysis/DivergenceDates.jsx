import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Col,
  Input,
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

import { httpGet, httpPost } from "../../services/http";
import { BADGES_CRUZAMENTO } from "./cruzamentoDeRobustez";
import { corDeDestaqueAmbar, estiloDeTag } from "../../themes";
import {
  AVISO_ESTIMATIVA_PONTUAL,
  AVISO_INTERVALO,
  AVISO_LADO_NAO_CANONICO,
  AVISO_RAMOS_COLAPSADOS,
  compararPorData,
  formatarAnoDecimal,
  formatarIntervalo,
  formatarTaxa,
  lerGrupoExterno,
  mensagemDeErroDaApi,
  montarLinhasDeDatas,
  situacaoSemResultado,
} from "./datacaoDeDivergencia";
import { baixarCsv, csvDeDatas, nomeDoCsv } from "./robustezTabela";
import DetalhesTecnicos from "../common/DetalhesTecnicos";
import { estruturarMotivoDaRecusa } from "./motivoDaRecusa";
import { REFERENCIAS_INTERNAS } from "../common/referenciasInternas";

const { Text, Paragraph } = Typography;

const NAO_ESTIMADO = <Text type="secondary">not estimated</Text>;

/** Leitura da tabela de bootstrap para um clado, com os mesmos badges de lá. */
const LeituraBootstrap = ({ leitura }) => {
  if (!leitura) {
    return (
      <Tooltip title="This clade has no branch with bootstrap in the table above (no ML tree with support recovers it, or the tree writes it by its other side).">
        <Text type="secondary">—</Text>
      </Tooltip>
    );
  }
  const chaveDoBadge = leitura.discordante
    ? "discordante"
    : leitura.concordante
      ? "concordante"
      : null;
  const badge = chaveDoBadge ? BADGES_CRUZAMENTO[chaveDoBadge] : null;
  return (
    <Space size={4} wrap>
      <Tooltip title="Number of bootstrap rows (one per ML tree with support) for this clade in the table above.">
        <Text>{leitura.nLinhas} row(s)</Text>
      </Tooltip>
      {badge && (
        <Tooltip title={badge.explicacao}>
          <Tag style={{ marginInlineEnd: 0, ...estiloDeTag(chaveDoBadge) }}>
            {badge.rotulo}
          </Tag>
        </Tooltip>
      )}
    </Space>
  );
};

/** Data como o LSD2 a escreveu, com o ano decimal ao lado quando os dois existem. */
const DataEstimada = ({ texto, anoDecimal }) => {
  const decimal = formatarAnoDecimal(anoDecimal);
  if (texto == null && decimal == null) return NAO_ESTIMADO;
  return (
    <Tooltip title={AVISO_ESTIMATIVA_PONTUAL}>
      <Space size={4} wrap>
        <Text>{texto ?? decimal}</Text>
        {texto != null && decimal != null && (
          <Text type="secondary" style={{ fontSize: 13 }}>
            ({decimal})
          </Text>
        )}
        <Tag style={{ marginInlineEnd: 0, cursor: "help" }}>point est.</Tag>
      </Space>
    </Tooltip>
  );
};

/**
 * Motivo escrito pelo workflow (texto livre em português, não traduzido), como
 * citação sob um rótulo em inglês: números longos com 3 algarismos
 * significativos, um item por árvore em lista, texto bruto em "Technical details".
 */
function MotivoDaRecusa({ motivo }) {
  if (motivo == null || motivo === "") {
    return <Paragraph style={{ marginBottom: 8 }}>The backend did not report a reason.</Paragraph>;
  }
  const { cabecalho, itens } = estruturarMotivoDaRecusa(motivo);
  return (
    <div style={{ marginBottom: 8 }}>
      <Text type="secondary" style={{ fontSize: 13 }}>
        Reason recorded by the workflow (in Portuguese)
      </Text>
      <blockquote
        style={{
          margin: "4px 0 8px",
          padding: "4px 12px",
          borderLeft: "3px solid #d9d9d9",
        }}
      >
        {cabecalho && <Paragraph style={{ marginBottom: itens.length ? 4 : 0 }}>{cabecalho}</Paragraph>}
        {itens.length > 0 && (
          <ul style={{ margin: 0, paddingLeft: 20 }}>
            {itens.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        )}
      </blockquote>
      <DetalhesTecnicos>
        <span style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{motivo}</span>
      </DetalhesTecnicos>
    </div>
  );
}

/**
 * E12.9 — datas de divergência estimadas pelo LSD2, clado a clado.
 *
 * Fica numa vista própria, e não como coluna da tabela de bootstrap: aquela
 * tabela tem uma linha por (pipeline × ramo), e a datação é de UMA árvore
 * (`arvore_principal`). Repetir a data em toda linha de pipeline sugeriria
 * que cada árvore foi datada. O elo com as outras vistas é o `clade_id`
 * (mesma bipartição canônica), como bootstrap × FPMax já fazem.
 *
 * Nada de datação acontece aqui: o componente lê `/divergence-dates` e, sem
 * resultado (nunca rodou, ou `estado: "tentado_e_falhou"`), mostra o motivo
 * literal da API e oferece disparar `/molecular-clock/run` com o grupo
 * externo. O disparo é assíncrono (202); `em_execucao` diz se ainda roda.
 *
 * Props de ligação opcionais (vêm de `PainelDeRobustez`): `cladesComBootstrap`,
 * `padroesPorClado`, `taxaPorClado`, `cladeEmFoco`, `padraoEmFoco`,
 * `onCladeEmFoco`.
 */
const DivergenceDates = ({
  projectName,
  cladesComBootstrap,
  padroesPorClado,
  taxaPorClado,
  cladeEmFoco,
  padraoEmFoco,
  onCladeEmFoco,
}) => {
  const { token } = theme.useToken();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [dados, setDados] = useState(null);
  const [recarga, setRecarga] = useState(0);
  const [disparo, setDisparo] = useState({ estado: "ocioso", mensagem: null });
  const [grupoExterno, setGrupoExterno] = useState("");

  useEffect(() => {
    setDados(null);
    setGrupoExterno("");
    setDisparo({ estado: "ocioso", mensagem: null });
  }, [projectName]);

  useEffect(() => {
    if (!projectName) return;

    let cancelado = false;

    const carregar = async () => {
      setLoading(true);
      setError(null);
      try {
        const resposta = await httpGet(
          `/api/tree/${encodeURIComponent(projectName)}/divergence-dates`,
        );
        if (!cancelado) setDados(resposta);
      } catch (err) {
        if (!cancelado) {
          setDados(null);
          setError(err);
        }
      } finally {
        if (!cancelado) setLoading(false);
      }
    };

    carregar();
    return () => {
      cancelado = true;
    };
  }, [projectName, recarga]);

  const recarregar = useCallback(() => setRecarga((n) => n + 1), []);

  const dispararDatacao = useCallback(async () => {
    const acessos = lerGrupoExterno(grupoExterno);
    setDisparo({ estado: "enviando", mensagem: null });
    try {
      // Sem acessos, vai sem corpo: o backend usa `molecular_clock_outgroup`
      // do tree_config do projeto, ou responde 422 dizendo o que falta.
      const resposta = await httpPost(
        `/api/tree/${encodeURIComponent(projectName)}/molecular-clock/run`,
        acessos.length > 0 ? { outgroup: acessos } : undefined,
      );
      const mensagem =
        typeof resposta?.message === "string"
          ? resposta.message
          : typeof resposta?.mensagem === "string"
            ? resposta.mensagem
            : null;
      setDisparo({ estado: "disparado", mensagem });
      recarregar();
    } catch (err) {
      setDisparo({ estado: "erro", mensagem: mensagemDeErroDaApi(err) });
    }
  }, [projectName, grupoExterno, recarregar]);

  const linhas = useMemo(() => montarLinhasDeDatas(dados), [dados]);

  if (!projectName) return null;

  if (loading && !dados) {
    return (
      <Card>
        <Spin tip="Loading divergence dates..." />
      </Card>
    );
  }

  if (error) {
    return (
      <Alert
        type={error.isServiceUnavailable ? "warning" : "error"}
        showIcon
        message={
          error.isServiceUnavailable
            ? "Dating service unavailable"
            : "Could not load divergence dates"
        }
        description={mensagemDeErroDaApi(error)}
        action={
          <Button size="small" onClick={recarregar}>
            Retry
          </Button>
        }
      />
    );
  }

  const emExecucao = dados?.em_execucao === true;
  const semResultado = situacaoSemResultado(dados);

  const avisoEmExecucao = emExecucao && (
    <Alert
      type="info"
      showIcon
      message="A process is running in this project"
      description="Dating (or the full workflow) is still running; the result shown here may change when it finishes."
      action={
        <Button size="small" onClick={recarregar} loading={loading}>
          Check again
        </Button>
      }
    />
  );

  if (semResultado) {
    return (
      <Space direction="vertical" style={{ padding: "24px", width: "100%" }} size="middle">
        {avisoEmExecucao}
        <Alert
          type="warning"
          showIcon
          message={
            semResultado.tipo === "falhou"
              ? "Molecular clock ran but produced no dates"
              : "Molecular clock not run for this project"
          }
          description={
            <>
              <MotivoDaRecusa motivo={semResultado.motivo} />
              <Paragraph type="secondary" style={{ marginBottom: 0, fontSize: 13 }}>
                {AVISO_ESTIMATIVA_PONTUAL}
              </Paragraph>
            </>
          }
        />

        <Card size="small" title="Run the molecular clock on this project's trees">
          <Space direction="vertical" style={{ width: "100%" }} size="small">
            <Text type="secondary" style={{ fontSize: 13 }}>
              Outgroup accessions, one per line or comma-separated. Required
              unless the project&apos;s configuration already declares
              molecular_clock_outgroup. The outgroup roots the tree and is
              excluded from the time tree: the dates depend on this choice as
              much as on the data.
            </Text>
            <DetalhesTecnicos>{REFERENCIAS_INTERNAS.grupoExternoDoRelogio}</DetalhesTecnicos>
            <Input.TextArea
              aria-label="Outgroup accessions"
              value={grupoExterno}
              onChange={(e) => setGrupoExterno(e.target.value)}
              placeholder={"KF268948.1\nKF270886.1"}
              autoSize={{ minRows: 2, maxRows: 6 }}
              disabled={disparo.estado === "enviando"}
            />
            <Space wrap>
              <Button
                type="primary"
                loading={disparo.estado === "enviando"}
                disabled={emExecucao}
                onClick={dispararDatacao}
              >
                Run molecular clock now
              </Button>
              {disparo.estado === "disparado" && !emExecucao && (
                <Button onClick={recarregar} loading={loading}>
                  Check again
                </Button>
              )}
            </Space>
          </Space>
        </Card>

        {disparo.estado === "disparado" && (
          <Alert
            type="success"
            showIcon
            message="Molecular clock requested"
            description={
              <>
                {disparo.mensagem && (
                  <Paragraph style={{ marginBottom: 4 }}>{disparo.mensagem}</Paragraph>
                )}
                <Paragraph style={{ marginBottom: 0 }}>
                  Dating runs in the background on the trees already inferred;
                  the result (or the reason it failed) appears here when it
                  finishes. Use “Check again” to reload.
                </Paragraph>
              </>
            }
          />
        )}
        {disparo.estado === "erro" && (
          <Alert
            type="error"
            showIcon
            message="Could not start the molecular clock"
            description={disparo.mensagem}
          />
        )}
      </Space>
    );
  }

  const taxa = formatarTaxa(dados.taxa_subs_por_sitio_por_ano);
  const intervaloTaxa = formatarIntervalo(dados.intervalo_da_taxa, formatarTaxa);
  const intervaloTmrca = formatarIntervalo(dados.intervalo_do_tmrca);
  const tmrcaDecimal = formatarAnoDecimal(dados.tmrca);
  const tmrcaTexto =
    typeof dados.tmrca_lsd2 === "string" && dados.tmrca_lsd2 ? dados.tmrca_lsd2 : tmrcaDecimal;
  const colapsados = dados.percentual_de_ramos_internos_colapsados;

  const colunas = [
    {
      title: "Divergence date",
      key: "data",
      width: 200,
      sorter: compararPorData,
      render: (_, r) => (
        <Space size={4} wrap>
          <DataEstimada texto={r.dataLsd2} anoDecimal={r.anoDecimal} />
          {!r.ladoCanonico && (
            <Tooltip
              title={`${AVISO_LADO_NAO_CANONICO}${
                r.nTaxaDoCladoDatado != null ? ` Dated clade: ${r.nTaxaDoCladoDatado} taxa.` : ""
              }`}
            >
              <Tag color="default" style={{ marginInlineEnd: 0, cursor: "help" }}>
                larger side
              </Tag>
            </Tooltip>
          )}
        </Space>
      ),
    },
    {
      title: "Interval",
      key: "intervalo",
      width: 150,
      render: (_, r) => {
        const texto = formatarIntervalo(r.intervalo);
        if (!texto) {
          return (
            <Tooltip title="No resampling interval was reported for this clade.">
              <Text type="secondary">—</Text>
            </Tooltip>
          );
        }
        return (
          <Tooltip title={AVISO_INTERVALO}>
            <Text style={{ cursor: "help" }}>{texto}</Text>
          </Tooltip>
        );
      },
    },
    {
      title: "N taxa",
      dataIndex: "nTaxa",
      key: "n_taxa",
      width: 70,
      sorter: (a, b) => (a.nTaxa ?? -1) - (b.nTaxa ?? -1),
      render: (n) => (n == null ? <Text type="secondary">—</Text> : n),
    },
    {
      title: "Clade",
      key: "clade_taxa",
      width: 240,
      render: (_, r) => {
        const nomes = taxaPorClado?.get(r.cladeId);
        if (!nomes || nomes.length === 0) {
          return (
            <Tooltip title="Taxa are listed only for clades that also appear in the bootstrap table.">
              <Text type="secondary">—</Text>
            </Tooltip>
          );
        }
        const visiveis = nomes.slice(0, 2);
        const ocultos = nomes.slice(2);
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
                  <div style={{ maxHeight: 240, overflowY: "auto" }}>{ocultos.join(", ")}</div>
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

  if (cladesComBootstrap) {
    colunas.push({
      title: "In bootstrap table",
      key: "bootstrap",
      width: 190,
      render: (_, r) => <LeituraBootstrap leitura={cladesComBootstrap.get(r.cladeId)} />,
    });
  }

  if (padroesPorClado) {
    colunas.push({
      title: "In FPMax patterns",
      key: "padroes_fpmax",
      width: 170,
      render: (_, r) => {
        const contagem = padroesPorClado.get(r.cladeId);
        if (!contagem) return <Text type="secondary">—</Text>;
        return (
          <Space size={4} wrap>
            {contagem.robustos > 0 && (
              <Tag style={{ marginInlineEnd: 0, ...estiloDeTag("robusto") }}>
                robust ×{contagem.robustos}
              </Tag>
            )}
            {contagem.sensiveis > 0 && (
              <Tag style={{ marginInlineEnd: 0, ...estiloDeTag("sensivel") }}>
                sensitive ×{contagem.sensiveis}
              </Tag>
            )}
          </Space>
        );
      },
    });
  }

  return (
    <Space direction="vertical" style={{ padding: "24px", width: "100%" }} size="middle">
      {avisoEmExecucao}
      <Alert
        type="info"
        showIcon
        message="Conditional point estimate, not a posterior"
        description={AVISO_ESTIMATIVA_PONTUAL}
      />

      <Row gutter={[16, 8]}>
        <Col>
          <Tooltip title={AVISO_INTERVALO}>
            <Statistic
              title="Substitution rate (subs/site/year)"
              value={taxa ?? "not estimated"}
            />
          </Tooltip>
          {intervaloTaxa && (
            <Text type="secondary" style={{ fontSize: 13 }}>
              interval {intervaloTaxa}
            </Text>
          )}
        </Col>
        <Col>
          <Tooltip
            title={
              tmrcaDecimal && tmrcaTexto !== tmrcaDecimal
                ? `${AVISO_ESTIMATIVA_PONTUAL} Decimal year: ${tmrcaDecimal}.`
                : AVISO_ESTIMATIVA_PONTUAL
            }
          >
            <Statistic title="tMRCA (point estimate)" value={tmrcaTexto ?? "not estimated"} />
          </Tooltip>
          {intervaloTmrca && (
            <Tooltip title={AVISO_INTERVALO}>
              <Text type="secondary" style={{ fontSize: 13 }}>
                interval {intervaloTmrca} (decimal years)
              </Text>
            </Tooltip>
          )}
        </Col>
        <Col>
          <Tooltip title="Whether LSD2 reported a unique rate/date solution. When it does not, the controller records the dating as failed instead of showing a number.">
            <Statistic
              title="Unique solution"
              value={
                dados.solucao_unica === true
                  ? "yes"
                  : dados.solucao_unica === false
                    ? "no"
                    : "not reported"
              }
              valueStyle={dados.solucao_unica === false ? { color: corDeDestaqueAmbar } : undefined}
            />
          </Tooltip>
        </Col>
        <Col>
          <Tooltip title={AVISO_RAMOS_COLAPSADOS}>
            <Statistic
              title="Internal branches collapsed"
              value={typeof colapsados === "number" ? colapsados : "not reported"}
              precision={typeof colapsados === "number" ? 1 : undefined}
              suffix={typeof colapsados === "number" ? "%" : undefined}
            />
          </Tooltip>
        </Col>
      </Row>

      {typeof dados.arvore_principal === "string" && dados.arvore_principal && (
        <Text type="secondary" style={{ fontSize: 13 }}>
          Dated tree:{" "}
          <Tooltip title={dados.criterio_da_arvore_principal || undefined}>
            <Text code style={{ fontSize: 12 }}>
              {dados.arvore_principal}
            </Text>
          </Tooltip>{" "}
          — the dates below come from this one tree, not from every pipeline.
        </Text>
      )}

      {linhas.length === 0 ? (
        <Alert
          type="info"
          showIcon
          message="No clade-level dates"
          description="Dating ran, but the backend returned no per-clade dates for this project."
        />
      ) : (
        <>
        <Space>
          <Button
            icon={<DownloadOutlined />}
            onClick={() =>
              baixarCsv(
                nomeDoCsv(projectName, "divergence_dates"),
                csvDeDatas(linhas, projectName, taxaPorClado),
              )
            }
          >
            Export CSV ({linhas.length} rows)
          </Button>
          <Text type="secondary" style={{ fontSize: 13 }}>
            Dates exactly as LSD2 reported them, with the interval of the resampling.
          </Text>
        </Space>
        <Table
          size="small"
          tableLayout="fixed"
          columns={colunas}
          dataSource={linhas}
          pagination={{ pageSize: 15, showSizeChanger: true }}
          onRow={(r) => ({
            onMouseEnter: () => onCladeEmFoco?.(r.cladeId),
            onMouseLeave: () => onCladeEmFoco?.(null),
            style:
              padraoEmFoco?.has(r.cladeId) || cladeEmFoco === r.cladeId
                ? { background: token.colorPrimaryBg }
                : undefined,
          })}
        />
        </>
      )}
    </Space>
  );
};

export default DivergenceDates;
