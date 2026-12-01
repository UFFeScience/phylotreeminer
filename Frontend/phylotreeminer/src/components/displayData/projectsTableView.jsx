import { useEffect, useState } from "react";
import {
  Typography,
  Button,
  Space,
  Tag,
  Table,
  Progress,
  Dropdown,
  Menu,
  Modal,
  Empty,
  Tooltip,
  message,
} from "antd";

import {
  MoreOutlined,
  FileOutlined,
  PlayCircleOutlined,
  DeleteOutlined,
  AuditOutlined,
  ExclamationCircleFilled,
} from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import { formatarDuracao } from "../../constants/executionStatus";
import { abreviarNome } from "../../utils/abreviarNome";
import { httpGet, httpPost, httpDelete } from "../../services/http";
import { formatarDataHora } from "../../utils/formatarData";

const { Text } = Typography;

const ProjectsTableView = ({
  projects,
  statusMap,
  onProjectSelect,
  progressData = {},
  onRefresh,
  columnFilters = {},
  columnSorter = {},
  onColumnStateChange,
}) => {
  const [rerunLoading, setRerunLoading] = useState({});
  const [deleteLoading, setDeleteLoading] = useState({});

  const navigate = useNavigate();
  if (projects.length === 0) {
    return (
      <Empty
        description={
          <Typography.Text>
            No projects found. Start a new project.
          </Typography.Text>
        }
      >
        <Button
          type="primary"
          onClick={() => {
            navigate("/workflow");
          }}
        >
          Create Now
        </Button>
      </Empty>
    );
  }

  const handleRerunProject = async (projectName) => {
    try {
      const checkData = await httpGet(`/projects/${projectName}/can-rerun`);

      if (!checkData.can_rerun) {
        message.warning(`Cannot rerun: ${checkData.reason}`);
        return;
      }
    } catch (error) {
      message.error("Could not check the project");
      return;
    }
    setRerunLoading((prev) => ({ ...prev, [projectName]: true }));

    try {
      await httpPost(`/projects/${projectName}/rerun`);
      message.success(`Project ${projectName} is being rerun!`);
      onRefresh();
    } catch (error) {
      // `ApiError.isNetworkError` distingue "não deu para nem contatar o
      // backend" (mensagem antiga) de "backend respondeu com erro" — mesma
      // distinção que `catch` vs. `!response.ok` fazia antes.
      if (error.isNetworkError) {
        message.error("Connection error while rerunning the project");
      } else {
        message.error(`Could not rerun: ${error.detail || error.message}`);
      }
    } finally {
      setRerunLoading((prev) => ({ ...prev, [projectName]: false }));
    }
  };

  const handleDeleteProject = (projectName) => {
    Modal.confirm({
      title: "Delete project permanently?",
      icon: <ExclamationCircleFilled style={{ color: "#ff4d4f" }} />,
      content: (
        <>
          <p>
            This removes <Text strong>"{projectName}"</Text> and everything in{" "}
            <Text code>out/</Text> — trees, alignments, mined metadata, and
            the execution manifest.
          </p>
          <p>
            <Text type="danger">This action cannot be undone.</Text>
          </p>
        </>
      ),
      okText: "Delete",
      okType: "danger",
      cancelText: "Cancel",
      onOk: async () => {
        setDeleteLoading((prev) => ({ ...prev, [projectName]: true }));
        try {
          await httpDelete(`/projects/${projectName}`);
          message.success(`Project "${projectName}" deleted.`);
          onRefresh?.();
        } catch (error) {
          if (error.isNetworkError) {
            message.error("Connection error while deleting project");
          } else {
            message.error(error.detail || error.message);
          }
        } finally {
          setDeleteLoading((prev) => ({ ...prev, [projectName]: false }));
        }
      },
    });
  };

  const columns = [
    {
      title: "Project Name",
      dataIndex: "name",
      key: "name",
      width: 290,
      ellipsis: { showTitle: false },
      sorter: (a, b) => a.name.localeCompare(b.name),
      sortOrder: columnSorter.columnKey === "name" ? columnSorter.order : null,
      render: (text, record) => (
        <Tooltip title={text}>
          <a onClick={() => onProjectSelect(record.name)}>{abreviarNome(text, 30)}</a>
        </Tooltip>
      ),
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      width: 120,
      filters: [
        { text: "All", value: "all" },
        ...Object.entries(statusMap).map(([key, value]) => ({
          text: value.text,
          value: key,
        })),
      ],
      onFilter: (value, record) =>
        value === "all" ? true : record.status === value,
      filteredValue: columnFilters.status || null,
      render: (status) => {
        const statusInfo = statusMap[status] || {
          color: "default",
          icon: null,
          text: status,
        };
        return (
          <Tag color={statusInfo.color} icon={statusInfo.icon}>
            {statusInfo.text}
          </Tag>
        );
      },
    },
    {
      title: "Progress",
      key: "progress",
      width: 140,
      render: (record) => {
        // D22 — o percentual era 0 em 21 de 21 projetos, e o ramo final dizia
        // "Loading" para projetos que não estavam carregando nada. Percentual
        // desconhecido é `null`, e o que se mostra no lugar é a contagem de
        // árvores, que é um número que existe de verdade.
        const pct = progressData[record.name] ?? record.details?.progress ?? null;
        const arvores = record.details?.trees_built ?? 0;

        if (record.status === "running") {
          return pct === null ? (
            <Progress percent={100} status="active" showInfo={false} />
          ) : (
            <Progress percent={pct} status="active" />
          );
        }
        if (record.status === "completed") {
          return <Progress percent={100} status="success" />;
        }
        if (record.status === "failed") {
          return <Progress percent={100} status="exception" />;
        }
        if (record.status === "interrupted") {
          return (
            <Text type="warning">
              {arvores > 0 ? `${arvores} tree(s) before stopping` : "stopped before producing a tree"}
            </Text>
          );
        }
        return <Text type="secondary">—</Text>;
      },
    },
    {
      title: "Last Modified",
      dataIndex: "last_modified",
      key: "last_modified",
      width: 150,
      sorter: (a, b) => new Date(a.last_modified) - new Date(b.last_modified),
      sortOrder: columnSorter.columnKey === "last_modified" ? columnSorter.order : null,
      render: (date) => formatarDataHora(date),
    },
    {
      title: "Duration",
      dataIndex: "duration",
      key: "duration",
      width: 120,
      sorter: (a, b) => (a.duration ?? -1) - (b.duration ?? -1),
      sortOrder: columnSorter.columnKey === "duration" ? columnSorter.order : null,
      render: (totalSeconds, record) => {
        // Duração desconhecida traz o motivo junto: o traço mudo não distinguia
        // "log sem carimbo de tempo" de "nunca executado" (D22).
        if (totalSeconds === null || totalSeconds === undefined) {
          return (
            <Tooltip title={record.duration_note || "duration undetermined"}>
              <Text type="secondary">—</Text>
            </Tooltip>
          );
        }
        const rotulo = formatarDuracao(totalSeconds);
        // `log` significa reconstruída por leitura; `manifesto`, declarada pelo
        // pipeline. Quem for publicar um tempo precisa saber a diferença.
        return record.duration_source === "manifesto" ? (
          <Tooltip title={`Declared by the manifest (run ${record.run_id?.slice(0, 12) || "?"})`}>
            <Text>{rotulo}</Text>
          </Tooltip>
        ) : (
          <Tooltip title="Reconstructed from the log, not declared by the pipeline">
            <Text type="secondary">{rotulo}</Text>
          </Tooltip>
        );
      },
    },
    {
      title: "Input",
      key: "input",
      width: 130,
      ellipsis: { showTitle: false },
      render: (_, record) => {
        const text = record.details?.input_file || "...";
        return (
          <Tooltip title={text}>
            <span>
              <FileOutlined style={{ marginRight: 8 }} />
              {text}
            </span>
          </Tooltip>
        );
      },
    },
    {
      title: "Current Stage",
      key: "step",
      width: 150,
      ellipsis: { showTitle: false },
      render: (_, record) => {
        const text = record.details?.current_step || "...";
        return (
          <Tooltip title={text}>
            <span>
              <FileOutlined style={{ marginRight: 8 }} />
              {text}
            </span>
          </Tooltip>
        );
      },
    },
    {
      title: "Actions",
      key: "actions",
      width: 190,
      render: (record) => (
        <Space>
          {record.status === "completed" && (
            <Button
              type="primary"
              onClick={() =>
                navigate(`/analysis?project=${encodeURIComponent(record.name)}`)
              }
            >
              Open results
            </Button>
          )}

          <Dropdown
            overlay={
              <Menu>
                <Menu.Item
                  key="details"
                  icon={<FileOutlined />}
                  onClick={() => onProjectSelect(record.name)}
                >
                  Details
                </Menu.Item>
                <Menu.Item
                  key="rerun"
                  icon={<PlayCircleOutlined />}
                  onClick={() => handleRerunProject(record.name)}
                  disabled={
                    record.status === "running" || rerunLoading[record.name]
                  }
                >
                  Re-run Project
                </Menu.Item>
                <Menu.Item
                  key="provenance"
                  icon={<AuditOutlined />}
                  onClick={() =>
                    navigate(
                      `/provenance?project=${encodeURIComponent(record.name)}`,
                    )
                  }
                >
                  Provenance
                </Menu.Item>
                <Menu.Divider />
                <Menu.Item
                  key="delete"
                  icon={<DeleteOutlined />}
                  onClick={() => handleDeleteProject(record.name)}
                  danger
                  disabled={
                    record.status === "running" || deleteLoading[record.name]
                  }
                >
                  Delete Project
                </Menu.Item>
              </Menu>
            }
          >
            <Button icon={<MoreOutlined />} />
          </Dropdown>
        </Space>
      ),
    },
  ];

  return (
    <Table
      columns={columns}
      dataSource={projects}
      rowKey="name"
      pagination={{ pageSize: 10 }}
      onChange={(_pagination, filters, sorter) => {
        // Controlado pelo pai (ProjectGallery): sobrevive ao polling de 30s
        // e à troca entre "Table view"/"Cards view", que remontam este
        // componente e, sem isso, zeravam o filtro/ordenação escolhidos.
        onColumnStateChange?.(filters, sorter);
      }}
    />
  );
};

export default ProjectsTableView;
