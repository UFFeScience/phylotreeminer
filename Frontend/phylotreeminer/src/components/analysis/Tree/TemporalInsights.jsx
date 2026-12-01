import React, { useMemo } from "react";
import { Card, Row, Col, Statistic, Alert, Empty } from "antd";
import { Column } from "@ant-design/charts";
import {
  computeFieldCoverage,
  LOW_COVERAGE_THRESHOLD_PCT,
} from "../../../utils/metadataCoverage";
import { analisarData, serieAnual, ticksInteiros } from "./serieTemporal";

const TemporalInsights = ({ sequences,timelineData }) => {
  const processedSequences = useMemo(
    () =>
      sequences
        .map((seq) => ({ ...seq, dateObj: analisarData(seq.collectionDate || seq.year) }))
        .filter((item) => item.dateObj !== null)
        .sort((a, b) => a.dateObj - b.dateObj),
    [sequences],
  );

  // Sequências por ano, com o eixo de tempo contínuo (S-02).
  const serie = useMemo(() => serieAnual(timelineData, sequences), [timelineData, sequences]);

  const stats = useMemo(() => {
    const total = sequences.length;
    const countries = new Set(sequences.map(s => s.country).filter(c => c && c !== "Unknown")).size;
    let range = "N/A";

    if (processedSequences.length > 0) {
      const first = processedSequences[0].collectionDate || processedSequences[0].year;
      const last = processedSequences[processedSequences.length - 1].collectionDate || processedSequences[processedSequences.length - 1].year;
      range = `${first} - ${last}`;
    }

    return { total, countries, range };
  }, [sequences, processedSequences]);

  const temporalCoverage = useMemo(
    () => computeFieldCoverage(sequences, "year"),
    [sequences],
  );

  const maximo = Math.max(0, ...serie.pontos.map((p) => p.n));
  const config = {
    data: serie.pontos,
    xField: "ano",
    yField: "n",
    axis: {
      x: { title: "Collection year" },
      y: { title: "Number of sequences" },
    },
    // Contagem é inteira: nada de ticks em 0,5.
    scale: { y: { domainMin: 0, tickMethod: () => ticksInteiros(maximo) } },
    tooltip: { items: [{ field: "n", name: "Sequences" }] },
    height: 200,
  };

  return (
    <Card title="Time Series Analysis">
      {temporalCoverage.pct < LOW_COVERAGE_THRESHOLD_PCT && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message={`Only ${temporalCoverage.pct}% of sequences (${temporalCoverage.known}/${temporalCoverage.total}) have a collection date in the source GenBank record`}
          description="This is a gap in the original NCBI submission, not a pipeline defect: older or historical isolates are frequently deposited without a structured collection_date field. Use the NCBI and PubMed links in the Sequences Dataset table above to confirm this directly on the original record."
        />
      )}
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={8}>
          <Card size="small" style={{ minHeight: '270px' }}>
            <Statistic title="Total Sequences" value={stats.total} />
            <Statistic title="Period" value={stats.range} style={{ marginTop: 16 }} />
            <Statistic title="Countries" value={stats.countries} style={{ marginTop: 16 }} />
          </Card>

         
        </Col>

        <Col xs={24} lg={16}>
          <Card title="Time Distribution" size="small">
            {serie.pontos.length > 0 ? (
              <Column {...config} />
            ) : (
              <Empty
                description={`None of the ${sequences.length} sequences has a collection date, so there is no time distribution to draw.`}
              />
            )}
            {serie.pontos.length > 0 && temporalCoverage.known < temporalCoverage.total && (
              <div style={{ fontSize: 13, color: "#595959", marginTop: 8 }}>
                {temporalCoverage.total - temporalCoverage.known} of {temporalCoverage.total} sequences
                have no collection date and are not in the chart.
              </div>
            )}
          </Card>

        </Col>
      </Row>
    </Card>
  );
};

export default TemporalInsights;
