import React, { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Layout, Spin, Alert, Table, Card, Button, Space, Tag } from "antd";
import { ExportOutlined } from "@ant-design/icons";
import GeographicDistribution from "./GeographicDistribution";
import TemporalInsights from "./TemporalInsights";
import OWIDAnalysisDashboard from "./OWIDAnalysisDashboard";
import TableExporter from "../../../utils/TableExporter";
import { httpGet } from "../../../services/http";
import { estiloDeTag } from "../../../themes";
import { ESTILO_DE_ANCORA } from "../secoesDaAnalise";

const { Content } = Layout;

const PhylogeneticInsights = ({
  projectName,
  owidMetadata,
  loading: parentLoading,
  error: parentError,
}) => {
  const {
    data: insightsData,
    isFetching: isInsightsLoading,
    error: insightsErrorObj,
  } = useQuery({
    queryKey: ["tree-insights", projectName],
    queryFn: () => httpGet(`/api/tree/${projectName}/insights`),
    enabled: Boolean(projectName),
  });
  const insightsError = insightsErrorObj?.message || null;

  const { data: sequencesData, isFetching: isSequencesLoading } = useQuery({
    queryKey: ["tree-search-nodes", projectName],
    queryFn: () => httpGet(`/api/tree/${projectName}/search-nodes`),
    enabled: Boolean(projectName),
  });
  // `sequencesData || []` criaria um array novo a cada render enquanto a
  // busca não resolve, invalidando a memoização de quem depende de
  // `sequences` abaixo — por isso a referência estável vem de `useMemo`.
  const sequences = useMemo(() => sequencesData || [], [sequencesData]);

  const metrics = insightsData?.metrics || {
    totalNodes: 0,
    uniqueLineages: 0,
    uniqueHosts: 0,
    timeSpan: "N/A",
  };

  const timelineData = useMemo(() => {
    const baseTimeline = insightsData?.timelineData || [];
    if (!owidMetadata || Object.keys(owidMetadata).length === 0)
      return baseTimeline;

    return baseTimeline.map((item) => {
      const owidInfo = owidMetadata[item.year] || {};
      return {
        ...item,
        total_cases: owidInfo.total_cases || 0,
        new_cases: owidInfo.new_cases || 0,
      };
    });
  }, [insightsData, owidMetadata]);

  const countryData = useMemo(() => {
    const baseCountry = insightsData?.countryData || [];
    if (!owidMetadata || Object.keys(owidMetadata).length === 0)
      return baseCountry;

    return baseCountry.map((item) => {
      const owidInfo =
        Object.values(owidMetadata).find(
          (owidItem) => owidItem.location === item.country,
        ) || {};

      return {
        ...item,
        population: owidInfo.population || null,
        total_cases: owidInfo.total_cases || null,
      };
    });
  }, [insightsData, owidMetadata]);

  const countryFilters = useMemo(() => {
    const countries = new Set(sequences.map((s) => s.country).filter(Boolean));
    return Array.from(countries)
      .sort()
      .map((c) => ({ text: c, value: c }));
  }, [sequences]);

  const dateFilters = useMemo(() => {
    const dates = new Set(sequences.map((s) => s.year).filter(Boolean));
    return Array.from(dates)
      .sort()
      .map((d) => ({ text: d, value: d }));
  }, [sequences]);

  const accessionFilters = useMemo(() => {
    const accessions = new Set(
      sequences.map((s) => s.accessionId).filter(Boolean),
    );
    return Array.from(accessions)
      .sort()
      .map((accessionId) => ({ text: accessionId, value: accessionId }));
  }, [sequences]);

  const columns = useMemo(
    () => [
      {
        title: "Accession ID",
        dataIndex: "accessionId",
        key: "accessionId",
        width: "250px",
        sorter: (a, b) =>
          (a.accessionId || "").localeCompare(b.accessionId || ""),
        filters: accessionFilters,
        filterSearch: true,
        onFilter: (value, record) => record.accessionId === value,
        render: (text) => <Tag color="blue">{text}</Tag>,
      },
      {
        title: "Collection Date",
        dataIndex: "year",
        key: "year",
        width: "250px",
        filters: dateFilters,
        filterSearch: true,
        onFilter: (value, record) => record.year === value,
        render: (text) => (text === "Unknown Date" ? "-" : text),
        sorter: (a, b) => (a.year || "").localeCompare(b.year || ""),
      },
      {
        title: "Country",
        dataIndex: "country",
        key: "country",
        width: "150px",
        filters: countryFilters,
        filterSearch: true,
        onFilter: (value, record) => record.geoLoc === value,
        render: (text) => (text === "Unknown" ? "-" : text),
        sorter: (a, b) => (a.geoLoc || "").localeCompare(b.geoLoc || ""),
      },
      {
        title: "Host",
        dataIndex: "host",
        key: "host",
        width: "150px",
        render: (text) => (text === "Unknown" ? "-" : text),
      },
      {
        title: "Lineage",
        dataIndex: "lineage",
        key: "lineage",
        width: "150px",
        render: (text) => (text === "Unknown" ? "-" : text),
      },
      {
        title: "NCBI Link",
        key: "link",
        align: "center",
        width: "250px",
        render: (_, record) => {
          const accession_id =
            record.accessionId && record.accessionId !== "Unknown"
              ? record.accessionId.split(".")[0]
              : "";
          if (!accession_id) return "-";

          return (
            <a
              href={`https://www.ncbi.nlm.nih.gov/nuccore/${accession_id}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Button icon={<ExportOutlined />} size="small" type="link">
                More info
              </Button>
            </a>
          );
        },
      },
      {
        title: "PubMed Link",
        key: "pubmedLink",
        align: "center",
        width: "250px",
        render: (_, record) => {
          if (!record.pubmedId) return "-";

          return (
            <a
              href={`https://pubmed.ncbi.nlm.nih.gov/${record.pubmedId}/`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Button icon={<ExportOutlined />} size="small" type="link">
                Source article
              </Button>
            </a>
          );
        },
      },
    ],
    [accessionFilters, dateFilters, countryFilters],
  );

  const isLoading = parentLoading || isInsightsLoading || isSequencesLoading;
  const error = parentError || insightsError;

  if (isLoading) {
    return (
      <Layout style={{ padding: "24px", background: "#fff" }}>
        <Content
          style={{
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            minHeight: 400,
          }}
        >
          <Spin size="large" tip="Loading phylogenetic insights..." />
        </Content>
      </Layout>
    );
  }

  if (error) {
    return (
      <Layout style={{ padding: "24px", background: "#fff" }}>
        <Content>
          <Alert
            message="Error Loading Insights"
            description={error}
            type="error"
            showIcon
          />
        </Content>
      </Layout>
    );
  }

  return (
    <Layout style={{ padding: "24px", background: "#fff" }}>
      <Content>

        <Card
          id="deep-sequencias"
          title={
            <Space>
              <span>Sequences Dataset</span>
              <Tag style={estiloDeTag("robusto")}>{sequences.length} sequences</Tag>
            </Space>
          }
          style={{ marginBottom: 24, ...ESTILO_DE_ANCORA }}
        >
          <TableExporter
            columns={columns}
            dataSource={sequences}
            filename="PhylogeneticInsights.csv"
          />
          <Table
            columns={columns}
            dataSource={sequences.map((seq, index) => ({
              ...seq,
              key: seq.id || index,
            }))}
            pagination={{
              showSizeChanger: true,
              showTotal: (total) => `${total} items`,
            }}
            size="small"
            scroll={{ x: "max-content" }}
          />
        </Card>

        <div id="deep-mapa" style={ESTILO_DE_ANCORA}>
          <GeographicDistribution
            sequences={sequences}
            countryData={countryData}
          />
        </div>

        <div id="deep-tempo" style={ESTILO_DE_ANCORA}>
          <TemporalInsights sequences={sequences} timelineData={timelineData} />
        </div>

        {owidMetadata && Object.keys(owidMetadata).length > 0 && (
          <OWIDAnalysisDashboard analysisData={owidMetadata} />
        )}
      </Content>
    </Layout>
  );
};

const Statistic = ({ title, value }) => (
  <div>
    <div style={{ fontSize: 14, color: "#8c8c8c" }}>{title}</div>
    <div style={{ fontSize: 24, fontWeight: "bold" }}>{value}</div>
  </div>
);

export default PhylogeneticInsights;
