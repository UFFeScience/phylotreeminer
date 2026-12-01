import React, {
  useState,
  useEffect,
  useCallback,
  useRef,
  useMemo,
} from "react";
import {
  Select,
  List,
  Typography,
  Breadcrumb,
  Alert,
  ConfigProvider,
  Space,
  Modal,
  Spin,
  Card,
  Empty,
  Button,
  Tag,
  Checkbox,
  message,
} from "antd";
import CompareIcon from "@mui/icons-material/Compare";
import {
  FolderOutlined,
  FileOutlined,
  HomeOutlined,
  BarChartOutlined,
} from "@ant-design/icons";
import MSAViewer from "../../components/analysis/MSAViewer";
import PhylogeneticTreeViewer from "../../components/analysis/PhylogeneticTreeViewer";
import TableView from "../../components/common/TableView";
import LogViewer from "../../components/common/LogViewer";
import TreeComparisonViewer from "../analysis/TreeComparisonViewer";
import CQLExecutor from "../CQLExecutor";
import DeepAnalysis from "../analysis/DeepAnalysis";
import MetadataViewer from "./utils/MetadataViewer";
import PaginatedJsonViewer from "./utils/PaginatedJsonViewer";
import { descreverPrevia } from "./utils/previaTruncada";
import { temaDeContraste } from "../../themes";
import { httpGet, httpPost } from "../../services/http";

const { Option } = Select;

/**
 * `comando` (P1-1, P-03): pedido vindo dos cartões de ação do detalhe do
 * projeto. `{ tipo: "trees" | "deep" | "compare", n }`; `n` cresce a cada
 * clique, para repetir o mesmo pedido.
 */
const ProjectExplorer = ({ initialProjectName = null, comando = null }) => {
  const [projects, setProjects] = useState([]);
  const [selectedProject, setSelectedProject] = useState(initialProjectName);
  const [currentPath, setCurrentPath] = useState(initialProjectName || "");

  const [directoryContent, setDirectoryContent] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  const [isModalVisible, setIsModalVisible] = useState(false);
  const [modalItem, setModalItem] = useState(null);
  const [modalContent, setModalContent] = useState(null);
  const [modalContentType, setModalContentType] = useState(null);
  const [isModalLoading, setIsModalLoading] = useState(false);
  const [modalTruncationInfo, setModalTruncationInfo] = useState(null);

  const [loadingItemPath, setLoadingItemPath] = useState(null);
  const [loadingItems, setLoadingItems] = useState(new Set());

  const [selectedItems, setSelectedItems] = useState([]);
  const [comparisonMode, setComparisonMode] = useState(false);

  const [dadosOWID, setDadosOWID] = useState(null);
  const [isComparisonAllowed, setIsComparisonAllowed] = useState(false);
  const [isComparisonLoading, setIsComparisonLoading] = useState(false);

  const [showInfoAlert, setShowInfoAlert] = useState(true);

  const directoryContentRef = useRef([]);

  useEffect(() => {
    const fetchProjects = async () => {
      if (initialProjectName) return;

      setIsLoading(true);
      try {
        const data = await httpGet("/projects");
        setProjects(data);
      } catch (err) {
        setError(err.message);
      } finally {
        setIsLoading(false);
      }
    };
    fetchProjects();
  }, [initialProjectName]);

  const fetchDirectoryContent = useCallback(async (path) => {
    if (directoryContentRef.current.path === path) return;

    setIsLoading(true);
    setError(null);
    try {
      const data = await httpGet(`/browse?path=${encodeURIComponent(path)}`);
      directoryContentRef.current = { path, data };
      setDirectoryContent(data);
    } catch (err) {
      setError(err.message);
      setDirectoryContent([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const fetchOWIDMetadata = useCallback(async (metadata) => {
    if (!metadata || Object.keys(metadata).length === 0) return;

    setIsLoading(true);
    setError(null);
    try {
      let payload = metadata;

      if (typeof metadata === "string") {
        try {
          payload = JSON.parse(metadata);
        } catch (parseError) {
          console.error("Error parsing metadata.:", parseError);
          throw new Error("Invalid metadata format.");
        }
      }

      const data = await httpPost("/api/owid/metadata/", payload);
      setDadosOWID(data);
    } catch (err) {
      setError(err.message);
      setDadosOWID({});
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const isInTreesFolder =
      currentPath.includes("/Trees") || currentPath.endsWith("Trees");
    setIsComparisonAllowed(isInTreesFolder);

    if (selectedProject) {
      fetchDirectoryContent(currentPath);
    } else {
      setDirectoryContent([]);
    }
  }, [currentPath, selectedProject, fetchDirectoryContent]);

  // Cartões de ação do detalhe do projeto: levam direto à pasta de árvores,
  // ao Deep Analysis ou ao modo de comparação, sem o usuário saber o caminho.
  useEffect(() => {
    if (!comando || !selectedProject) return;
    if (comando.tipo === "deep") {
      abrirDeepAnalysis();
      return;
    }
    if (comando.tipo === "trees" || comando.tipo === "compare") {
      setCurrentPath(`${selectedProject}/out/Trees`);
      setComparisonMode(comando.tipo === "compare");
      setSelectedItems([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [comando]);

  const handleProjectSelect = (projectName) => {
    setSelectedProject(projectName);
    setCurrentPath(projectName || "");
  };

  const handleBreadcrumbClick = (pathToGo) => {
    setCurrentPath(pathToGo);
  };

  const handleCloseModal = () => {
    setIsModalVisible(false);
    setModalItem(null);

    if (loadingItemPath) {
      message.destroy(loadingItemPath);
      setLoadingItemPath(null);
    }
    loadingItems.forEach((path) => message.destroy(path));
    setLoadingItems(new Set());
  };

  const isItemLoading = (itemPath) => {
    return loadingItems.has(itemPath);
  };

  const handleItemClick = async (item) => {
    if (comparisonMode) {
      if (item.type === "directory" || !isTreeFile(item)) return;

      const isSelected = selectedItems.some(
        (selected) => selected.path === item.path,
      );

      if (isSelected) {
        setSelectedItems(
          selectedItems.filter((selected) => selected.path !== item.path),
        );
      } else {
        if (selectedItems.length < 2) {
          setSelectedItems([...selectedItems, item]);
        } else {
          setSelectedItems([selectedItems[1], item]);
        }
      }
      return;
    }


    if (item.type === "directory") {
      setCurrentPath(item.path);
      return;
    }

    if (item.name.endsWith(".json")) {
      setModalItem(item);
      setIsModalVisible(true);
      setModalContent({ path: item.path });
      setModalContentType("json_paginated");
      
      setLoadingItemPath(null);
      setLoadingItems((prev) => {
        const newSet = new Set(prev);
        newSet.delete(item.path);
        return newSet;
      });
      return;
    }

    setLoadingItemPath(item.path);
    setLoadingItems((prev) => new Set(prev).add(item.path));

    message.loading({
      content: `Loading ${item.name}...`,
      key: item.path,
      duration: 0,
    });

    setModalItem(item);
    setIsModalVisible(true);
    setIsModalLoading(true);
    setModalContent(null);
    setModalContentType(null);
    setModalTruncationInfo(null);

    try {
      // `raw: true`: o corpo pode ser imagem (blob) ou texto que precisa ser
      // inspecionado cru quando o JSON vem truncado — `httpGet` já lança
      // `ApiError` com o `detail` do backend se a resposta não for `ok`.
      const response = await httpGet(
        `/file?path=${encodeURIComponent(item.path)}`,
        { raw: true },
      );

      if (response.headers.get("content-type")?.startsWith("image/")) {
        const blob = await response.blob();
        setModalContent(URL.createObjectURL(blob));
        setModalContentType("image");
      } else {
        const textContent = await response.text();

        try {
          const data = JSON.parse(textContent);

          if (data && data.truncated) {
            setModalTruncationInfo({
              totalBytes: data.total_bytes,
              previewBytes: data.preview_bytes,
            });
          }

          if (data && data.content !== undefined) {
            setModalContent(data.content);
            setModalContentType(data.type || "json");
          } else {
            setModalContent(data);
            setModalContentType("json");
          }
        } catch (parseError) {
          console.error("--- CRITICAL NETWORK/BACKEND ERROR ---");
          console.error("The file was not fully delivered by the server.");
          console.error(
            `Received payload size: ${textContent.length} characters.`,
          );
          console.error(
            "Last 100 characters of the file (see where it was cut):",
            textContent.slice(-100),
          );
          throw new Error(
            "Incomplete JSON. The server stopped sending the file.",
          );
        }
      }

      message.success({
        content: `${item.name} loaded successfully!`,
        key: item.path,
        duration: 2,
      });
    } catch (error) {
      console.error("Failed to load the file content:", error);
      setModalContent(null);
      setModalContentType("error");

      message.error({
        content: error.message
          ? `Failed to load ${item.name}: ${error.message}`
          : `Failed to load ${item.name}`,
        key: item.path,
        duration: 5,
      });
    } finally {
      setIsModalLoading(false);
      setLoadingItemPath(null);
      setLoadingItems((prev) => {
        const newSet = new Set(prev);
        newSet.delete(item.path);
        return newSet;
      });
    }
  };

  const toggleComparisonMode = () => {
    setComparisonMode(!comparisonMode);
    setSelectedItems([]);
  };

  const abrirDeepAnalysis = () => {
    setIsModalVisible(true);
    setModalContentType("patternAnalysis");
    setIsModalLoading(false);
  };

  const handleCompareSelected = async () => {
    if (selectedItems.length !== 2) return;

    setModalItem(null);
    setIsModalVisible(true);
    setIsComparisonLoading(true);
    setModalContent(null);
    setModalContentType("comparison");

    try {
      const [tree1Data, tree2Data] = await Promise.all([
        httpGet(`/file?path=${encodeURIComponent(selectedItems[0].path)}`),
        httpGet(`/file?path=${encodeURIComponent(selectedItems[1].path)}`),
      ]);

      const initialContent = {
        tree1: tree1Data.content,
        tree2: tree2Data.content,
        tree1Name: selectedItems[0].name,
        tree2Name: selectedItems[1].name,
        comparisonData: null,
      };

      setModalContent(initialContent);

      const comparisonResult = await httpPost("/api/tree/compare", {
        tree1: tree1Data.content,
        tree2: tree2Data.content,
      });

      setModalContent((prev) => ({
        ...prev,
        comparisonData: comparisonResult,
      }));
    } catch (error) {
      console.error("Failed to compare trees:", error);
      setModalContent(null);
      setModalContentType("error");
    } finally {
      setIsComparisonLoading(false);
      setIsModalLoading(false);
    }
  };

  const isTreeFile = (item) => {
    return (
      item.type === "file" &&
      (item.name.endsWith(".nwk") ||
        item.name.endsWith(".nexus") ||
        item.name.endsWith(".tree"))
    );
  };

  const generateBreadcrumbItems = () => {
    if (!currentPath) return null;

    const relativePath = currentPath.replace(
      new RegExp(`^${selectedProject}/?`),
      "",
    );
    const pathParts = relativePath.split("/").filter(Boolean);

    let accumulatedPath = selectedProject;

    const items = pathParts.map((part, index) => {
      accumulatedPath = `${accumulatedPath}/${part}`;
      const isLast = index === pathParts.length - 1;
      const pathToNavigate = accumulatedPath;
      return (
        <Breadcrumb.Item key={pathToNavigate}>
          {isLast ? (
            <span>{part}</span>
          ) : (
            <a onClick={() => handleBreadcrumbClick(pathToNavigate)}>{part}</a>
          )}
        </Breadcrumb.Item>
      );
    });

    return [
      <Breadcrumb.Item key="project_root">
        <a onClick={() => handleBreadcrumbClick(selectedProject)}>
          {selectedProject}
        </a>
      </Breadcrumb.Item>,
      ...items,
    ];
  };

  const breadcrumbItems = useMemo(
    () => generateBreadcrumbItems(),
    [currentPath, selectedProject],
  );

  const renderModalContent = () => {
    const viewerContainerStyle = {
      height: "75vh",
      width: "100%",
      overflow: "auto",
      maxWidth: "100%",
    };

    switch (modalContentType) {
      case "comparison":
        return (
          <div style={viewerContainerStyle}>
            <TreeComparisonViewer
              tree1={modalContent?.tree1}
              tree2={modalContent?.tree2}
              tree1Name={modalContent?.tree1Name}
              tree2Name={modalContent?.tree2Name}
              comparisonData={modalContent?.comparisonData}
              projectName={selectedProject}
              isLoading={isComparisonLoading}
            />
          </div>
        );
      case "patternAnalysis":
        return (
          <ConfigProvider theme={temaDeContraste}>
            {/* Padrões FPMax e bootstrap × suporte metodológico ligados
                (mesma pergunta de M3, duas granularidades), mais o índice
                fixo das seções (P1-1). */}
            <div style={viewerContainerStyle}>
              <DeepAnalysis
                projectName={selectedProject}
                owidMetadata={dadosOWID}
                loading={isLoading}
              />
            </div>
          </ConfigProvider>
        );
      case "newick":
      case "nexus":
        return (
          <div style={viewerContainerStyle}>
            {showInfoAlert && (
              <Alert
                message="Interactive Features"
                description={
                  <div>
                    <p>
                      <strong>• Clickable Taxa/Terminals:</strong> Click on any
                      taxon/terminal to view detailed information about the
                      sequence.
                    </p>
                    <p>
                      <strong>• Filters and Highlights:</strong> Apply filters
                      to the view and highlight groups of common information for
                      comparative analysis.
                    </p>
                  </div>
                }
                type="info"
                showIcon
                closable
                onClose={() => setShowInfoAlert(false)}
                style={{ marginBottom: 16 }}
              />
            )}
            <PhylogeneticTreeViewer
              data={modalContent}
              projectName={selectedProject}
              treeName={modalItem?.name}
            />
          </div>
        );
      case "fasta":
      case "clustal":
        return (
          <div style={viewerContainerStyle}>
            <MSAViewer data={modalContent} truncation={modalTruncationInfo} />
          </div>
        );
      case "table":
        return <TableView content={modalContent} fileName={modalItem?.name} />;
      case "text":
        return <LogViewer content={modalContent} fileName={modalItem?.name} />;
      case "json_paginated": {
        return (
          <PaginatedJsonViewer
            filePath={modalContent?.path}
            fileName={modalItem?.name}
          />
        );
      }
      case "image":
        return (
          <img
            src={modalContent}
            alt={modalItem?.name}
            style={{ maxWidth: "100%", maxHeight: "75vh" }}
          />
        );
      case "cql":
        return (
          <div style={viewerContainerStyle}>
            <CQLExecutor
              fileContent={modalContent}
              fileName={modalItem?.name}
              projectName={selectedProject}
              onClose={handleCloseModal}
              truncated={!!modalTruncationInfo}
              totalBytes={modalTruncationInfo?.totalBytes}
              previewBytes={modalTruncationInfo?.previewBytes}
            />
          </div>
        );
      case "error":
        return <Empty description="Could not load file contents." />;
      default:
        return (
          <div
            style={{
              maxHeight: "75vh",
              overflowY: "auto",
              borderRadius: "6px",
              padding: "16px",
            }}
          >
            <pre
              style={{
                margin: 0,
                fontFamily:
                  "'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, Courier, monospace",
                fontSize: "13px",
                lineHeight: "1.6",
                whiteSpace: "pre-wrap",
                wordWrap: "break-word",
              }}
            >
              {modalContent}
            </pre>
          </div>
        );
    }
  };

  const renderItem = useCallback(
    (item) => {
      const isSelected = selectedItems.some(
        (selected) => selected.path === item.path,
      );
      const isTree = isTreeFile(item);
      const isLoading = isItemLoading(item.path);
      return (
        <List.Item
          onClick={() => !isLoading && handleItemClick(item)}
          style={{
            cursor: isLoading ? "not-allowed" : "pointer",
            padding: "8px",
            backgroundColor: isSelected
              ? "#e6f7ff"
              : isTree && comparisonMode
                ? "#f6ffed"
                : "transparent",
            border: isSelected
              ? "2px solid #1890ff"
              : isTree && comparisonMode
                ? "1px solid #b7eb8f"
                : "1px solid #f0f0f0",
            marginBottom: "4px",
            borderRadius: "6px",
          }}
        >
          <List.Item.Meta
            avatar={
              isLoading ? (
                <Spin size="small" />
              ) : item.type === "directory" ? (
                <FolderOutlined />
              ) : isTree && comparisonMode ? (
                // Alternativa visível à seleção só por clique: a caixa reflete
                // `selectedItems`; o clique nela sobe até a linha, que alterna.
                <Checkbox
                  checked={isSelected}
                  onChange={() => {}}
                  aria-label={`Select ${item.name} for comparison`}
                />
              ) : (
                <FileOutlined />
              )
            }
            title={
              <Space>
                <Typography.Text
                  ellipsis
                  style={{ opacity: isLoading ? 0.7 : 1 }}
                >
                  {item.name}
                  {isLoading && " (Loading...)"}
                </Typography.Text>
                {isSelected && <Tag color="blue">Selected</Tag>}
                {isLoading && <Tag color="processing">Loading</Tag>}
              </Space>
            }
            description={isLoading ? "Loading content, please wait..." : null}
          />
        </List.Item>
      );
    },
    [selectedItems, comparisonMode],
  );

  return (
    <Card style={{ width: "100%", overflow: "auto" }}>
      <Space direction="vertical" style={{ width: "100%" }} size="large">
        {!initialProjectName && (
          <Select
            showSearch
            placeholder="Select a Project"
            style={{ width: "100%" }}
            value={selectedProject}
            onChange={handleProjectSelect}
            allowClear
          >
            {projects.map((proj) => (
              <Option key={proj.name} value={proj.name}>
                {proj.name}
              </Option>
            ))}
          </Select>
        )}

        {selectedProject && (
          <>
            <Card size="small" style={{ background: "#fafafa" }}>
              <Space
                direction="horizontal"
                style={{
                  width: "100%",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: "8px",
                }}
              >
                <Breadcrumb separator=">">
                  <Breadcrumb.Item
                    href="#"
                    onClick={() => handleProjectSelect(initialProjectName)}
                  >
                    <HomeOutlined />
                    <span style={{ marginLeft: "8px" }}>Projects</span>
                  </Breadcrumb.Item>
                  {breadcrumbItems}
                </Breadcrumb>

                {isComparisonAllowed && (
                  <Space
                    direction="horizontal"
                    style={{ width: "100%" }}
                    size="large"
                  >
                    <Button
                      icon={<CompareIcon />}
                      type={comparisonMode ? "primary" : "default"}
                      onClick={toggleComparisonMode}
                    >
                      {comparisonMode
                        ? "Exit Comparison Mode"
                        : "Compare Trees"}
                    </Button>
                    <Button
                      icon={<BarChartOutlined />}
                      type="primary"
                      onClick={abrirDeepAnalysis}
                    >
                      Deep Analysis
                    </Button>
                  </Space>
                )}
              </Space>
            </Card>

            {comparisonMode && (
              <Alert
                message="Active Comparison Mode"
                description="Click two trees to compare them."
                type="info"
                showIcon
                action={
                  <Button
                    type="primary"
                    size="small"
                    disabled={selectedItems.length !== 2}
                    onClick={handleCompareSelected}
                  >
                    Compare selected
                  </Button>
                }
              />
            )}

            {error && (
              <Alert message="Error" description={error} type="error" showIcon />
            )}

            <List
              loading={isLoading}
              itemLayout="horizontal"
              dataSource={directoryContent}
              renderItem={renderItem}
              locale={{ emptyText: "This folder is empty." }}
              style={{ maxHeight: "50vh", overflow: "auto", width: "100%" }}
            />
          </>
        )}
      </Space>

      <Modal
        title={
          modalContentType === "comparison"
            ? `Comparison: ${selectedItems[0]?.name} vs ${selectedItems[1]?.name}`
            : modalItem
              ? `Viewing: ${modalItem.name}`
              : ""
        }
        centered
        open={isModalVisible}
        onCancel={handleCloseModal}
        footer={null}
        width="90vw"
        style={{ maxWidth: "90vw" }}
      >
        {/* P-07: o CQL e o alinhamento tratam a própria prévia (`CQLExecutor`,
            `MSAViewer`, que também marca o QC como parcial); qualquer outro
            tipo truncado (árvore, texto) abria a prévia como se fosse o
            arquivo inteiro. */}
        {modalTruncationInfo && !["cql", "fasta", "clustal"].includes(modalContentType) && (
          <Alert
            type="warning"
            showIcon
            message="This file is only partially loaded"
            description={`The server sent ${descreverPrevia(
              modalTruncationInfo,
            )}. What is shown below, and any count or statistic computed from it, covers this part only.`}
            style={{ marginBottom: 16 }}
          />
        )}
        {renderModalContent()}
      </Modal>
    </Card>
  );
};
export default ProjectExplorer;