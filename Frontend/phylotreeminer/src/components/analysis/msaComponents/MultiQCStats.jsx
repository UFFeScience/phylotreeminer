import React from "react";
import { Table, Progress, Typography, Tooltip, Space } from "antd";
import { InfoCircleOutlined } from "@ant-design/icons";

const { Text } = Typography;

const MultiQCStats = ({ sequences }) => {
  const ColumnTitle = ({ title, tooltip }) => (
    <Space size={4}>
      <Text>{title}</Text>
      <Tooltip title={tooltip} placement="top">
        <InfoCircleOutlined style={{ fontSize: '12px', color: '#8c8c8c', cursor: 'help' }} />
      </Tooltip>
    </Space>
  );

  const calculateMetrics = (seq) => {
    const s = seq.toUpperCase();
    const total = s.length;
    const g = (s.match(/G/g) || []).length;
    const c = (s.match(/C/g) || []).length;
    const gaps = (s.match(/-/g) || []).length;
    const nonGaps = total - gaps;

    return {
      gc: total > 0 ? (((g + c) / total) * 100).toFixed(1) : 0,
      aligned: total > 0 ? ((nonGaps / total) * 100).toFixed(1) : 0,
      gapPercent: total > 0 ? ((gaps / total) * 100).toFixed(1) : 0,
    };
  };

  const columns = [
    {
      title: "Sample Name",
      dataIndex: "id",
      key: "id",
      width: 180,
      fixed: "left",
      render: (_, record) => (
        <div>
          <Text strong>{record.id}</Text>
          <br />
          <Text type="secondary">{record.subtitle}</Text>
        </div>
      ),
    },
    {
      title: (
        <ColumnTitle 
          title="GC (%)"
          tooltip="G + C as a percentage of the alignment length (gap columns count in the denominator)."
        />
      ),
      key: "gc",
      width: 170,
      render: (_, record) => {
        const { gc } = calculateMetrics(record.sequence);
        return (
          <Progress
            percent={parseFloat(gc)}
            strokeColor="#96CEB4"
            format={() => `${gc}%`}
          />
        );
      },
    },
    {
      title: (
        <ColumnTitle 
          title="Non-gap (%)"
          tooltip="Percentage of alignment columns in which this sequence has a residue instead of a gap."
        />
      ),
      key: "aligned",
      width: 170,
      render: (_, record) => {
        const { aligned } = calculateMetrics(record.sequence);
        return (
          <Progress
            percent={parseFloat(aligned)}
            strokeColor="#B2D8B2"
            format={() => `${aligned}%`}
          />
        );
      },
    },
    {
      title: (
        <ColumnTitle 
          title="Gaps (%)"
          tooltip="Percentage of alignment columns in which this sequence has a gap (-)."
        />
      ),
      key: "gaps",
      width: 170,
      render: (_, record) => {
        const { gapPercent } = calculateMetrics(record.sequence);
        return (
          <Progress
            percent={parseFloat(gapPercent)}
            strokeColor="#B2C2D8"
            format={() => `${gapPercent}%`}
          />
        );
      },
    },
    {
      title: (
        <ColumnTitle 
          title="Length (bp)"
          tooltip="Length of this sequence in the alignment, gaps included."
        />
      ),
      key: "len",
      width: 100,
      render: (_, record) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Text type="secondary">{record.sequence.length} bp</Text>
        </div>
      ),
    },
  ];

  return (
    <div style={{ marginTop: 24 }}>
      <Table
        dataSource={sequences}
        columns={columns}
        rowKey="id"
        pagination={{ pageSize: 10 }}
        size="small"
        bordered
        scroll={{ x: "max-content" }}
      />
    </div>
  );
};

export default MultiQCStats;