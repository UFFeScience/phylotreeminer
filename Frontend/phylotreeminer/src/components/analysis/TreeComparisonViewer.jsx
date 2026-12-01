import React from 'react';
import { Card, Row, Col, Typography, Statistic, Alert, Spin, Space, Divider, Progress, Collapse, Tooltip } from 'antd';
import { InfoCircleOutlined } from '@ant-design/icons';
import PhylogeneticTreeViewer from './PhylogeneticTreeViewer';

const { Title, Text } = Typography;
const { Panel } = Collapse;

/**
 * Altura de cada árvore da comparação. Limitada (o modal chegava a ~4200 px
 * com as duas árvores a 70 vh mais as métricas): o que não cabe se alcança com
 * rolagem e zoom dentro do próprio painel, já enquadrado pelo Fit inicial.
 */
const ALTURA_DA_ARVORE = 'clamp(380px, 48vh, 520px)';

/** Razão com três casas ("0.292"); `null` quando o máximo é indefinido ou nulo. */
const razaoTexto = (valor, maximo) =>
  valor == null || !maximo ? 'ratio: not applicable' : `ratio: ${(valor / maximo).toFixed(3)}`;

const TreeComparisonViewer = ({ tree1, tree2, tree1Name, tree2Name, comparisonData, projectName }) => {
  if (!comparisonData) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '300px' }}>
        <Spin size="large" />
        <Text style={{ marginLeft: 16 }}>Calculating tree distances...</Text>
      </div>
    );
  }

  const totalClados = (comparisonData.common_clades ?? 0) + (comparisonData.conflicting_clades ?? 0);

  return (
    <div style={{ padding: '20px' }}>
      <Title level={3}>Phylogenetic Tree Comparison</Title>
      
      {/* P1-2 (M-01): as duas árvores empilhadas, em largura total, com a
          distância normalizada ligada. Lado a lado eram ~590 px de largura por
          400 de altura cada, ilegíveis com 51 táxons. */}
      {/* Cláusulas de veredito do backend (`similarity_interpretation`,
          `rf_interpretation`, `quartet_interpretation`, `consistency`) não são
          exibidas: o mesmo par IQ-TREE x NJ (RF 28/96) saía como "muito parecidas"
          enquanto o artigo o usa como exemplo de discordância. A tela mostra
          fração, razão e definição; o juízo é de quem lê. */}
      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        <Col xs={24} md={12} xl={6}>
          <Card style={{ height: '100%' }}>
            <Statistic
              title={
                <Space size={4}>
                  Robinson-Foulds
                  <Tooltip title="Number of bipartitions present in one tree and not the other. The unrooted maximum is 2(n−3).">
                    <InfoCircleOutlined style={{ color: '#8c8c8c' }} />
                  </Tooltip>
                </Space>
              }
              value={comparisonData.rf_distance}
              suffix={
                comparisonData.rf_max
                  ? <Text type="secondary" style={{ fontSize: 14 }}>{` / ${comparisonData.rf_max}`}</Text>
                  : null
              }
              /* M-05: RF > 0 não é erro — dois métodos de inferência diferentes
                 divergem normalmente. Cor neutra: o número fala por si, e o
                 limiar de "grande" não tem fonte decidida. */
              valueStyle={{ color: '#1F2937' }}
            />
            {/* O normalizado vem do backend. A interface o recalculava, e duas
                fórmulas para a mesma grandeza divergem na primeira mudança. */}
            {comparisonData.rf_normalized != null && (
              <Progress
                percent={Math.round(comparisonData.rf_normalized * 100)}
                size="small"
                showInfo={false}
                strokeColor="#595959"
                style={{ marginBottom: 4 }}
              />
            )}
            <Text type="secondary">{razaoTexto(comparisonData.rf_distance, comparisonData.rf_max)}</Text>
          </Card>
        </Col>

        <Col xs={24} md={12} xl={6}>
          <Card style={{ height: '100%' }}>
            <Statistic
              title={
                <Space size={4}>
                  Quartet
                  <Tooltip title="Taxon quartets with different topology between the two trees. Requires binary trees.">
                    <InfoCircleOutlined style={{ color: '#8c8c8c' }} />
                  </Tooltip>
                </Space>
              }
              /* D24 — o backend devolvia -1 para árvore não binária, e o -1 era
                 dividido pelo máximo em dois lugares. Agora é `null` com motivo:
                 indefinido é um estado, não um número. */
              value={comparisonData.quartet_distance == null ? 'not defined' : comparisonData.quartet_distance}
              suffix={
                comparisonData.quartet_distance != null && comparisonData.quartet_max
                  ? <Text type="secondary" style={{ fontSize: 14 }}>{` / ${comparisonData.quartet_max}`}</Text>
                  : null
              }
              valueStyle={
                comparisonData.quartet_distance == null
                  ? { color: '#595959', fontSize: 20 }
                  : { color: '#1F2937' }
              }
            />
            {comparisonData.quartet_note ? (
              <Alert
                type="info"
                showIcon
                style={{ marginTop: 8 }}
                message="Why it doesn't apply"
                description={<Text style={{ fontSize: 12 }}>{comparisonData.quartet_note}</Text>}
              />
            ) : (
              <Text type="secondary">
                {razaoTexto(comparisonData.quartet_distance, comparisonData.quartet_max)}
              </Text>
            )}
          </Card>
        </Col>

        <Col xs={24} md={12} xl={4}>
          <Card style={{ height: '100%' }}>
            <Statistic
              title="Shared clades"
              value={totalClados > 0 ? `${comparisonData.common_clades} / ${totalClados}` : 'not applicable'}
              valueStyle={{ color: '#1F2937', fontSize: totalClados > 0 ? 24 : 20 }}
            />
            {totalClados > 0 && (
              <Progress
                percent={Number(((comparisonData.common_clades / totalClados) * 100).toFixed(1))}
                size="small"
                strokeColor="#595959"
                format={percent => `${percent}%`}
              />
            )}
          </Card>
        </Col>
        <Col xs={12} xl={4}>
          <Card style={{ height: '100%' }}>
            <Statistic
              title="Conflicting clades"
              value={comparisonData.conflicting_clades}
              valueStyle={{ color: '#1F2937' }}
            />
            <Text type="secondary">Present in only one tree</Text>
          </Card>
        </Col>
        <Col xs={12} xl={4}>
          <Card style={{ height: '100%' }}>
            <Statistic
              title="Total taxa"
              value={comparisonData.taxon_count}
              valueStyle={{ color: '#1F2937' }}
            />
            <Text type="secondary">Sequences analyzed</Text>
          </Card>
        </Col>
      </Row>

      <Row gutter={[24, 24]}>
        <Col span={24}>
          <Card title={`Tree 1: ${tree1Name}`} size="small">
            <div style={{ height: ALTURA_DA_ARVORE }}>
              <PhylogeneticTreeViewer
                data={tree1}
                projectName={projectName}
                treeName={tree1Name}
                normalizeByDefault
              />
            </div>
          </Card>
        </Col>

        <Col span={24}>
          <Card title={`Tree 2: ${tree2Name}`} size="small">
            <div style={{ height: ALTURA_DA_ARVORE }}>
              <PhylogeneticTreeViewer
                data={tree2}
                projectName={projectName}
                treeName={tree2Name}
                normalizeByDefault
              />
            </div>
          </Card>
        </Col>
      </Row>


      <Divider />

      <Title level={4}>Detailed Tree Statistics</Title>
      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        <Col span={12}>
          <Card title={`Tree 1 - ${tree1Name}`}>
            <Space direction="vertical" style={{ width: '100%' }}>
              <Text><strong>Total nodes:</strong> {comparisonData.tree1_stats?.total_nodes}</Text>
              <Text><strong>Leaves:</strong> {comparisonData.tree1_stats?.leaf_nodes}</Text>
              <Text><strong>Internal nodes:</strong> {comparisonData.tree1_stats?.internal_nodes}</Text>
              <Text><strong>Average branch length:</strong> {comparisonData.tree1_stats?.avg_branch_length?.toFixed(6)}</Text>
              <Text><strong>Total tree length:</strong> {comparisonData.tree1_stats?.tree_length?.toFixed(6)}</Text>
            </Space>
          </Card>
        </Col>
        
        <Col span={12}>
          <Card title={`Tree 2 - ${tree2Name}`}>
            <Space direction="vertical" style={{ width: '100%' }}>
              <Text><strong>Total nodes:</strong> {comparisonData.tree2_stats?.total_nodes}</Text>
              <Text><strong>Leaves:</strong> {comparisonData.tree2_stats?.leaf_nodes}</Text>
              <Text><strong>Internal nodes:</strong> {comparisonData.tree2_stats?.internal_nodes}</Text>
              <Text><strong>Average branch length:</strong> {comparisonData.tree2_stats?.avg_branch_length?.toFixed(6)}</Text>
              <Text><strong>Total tree length:</strong> {comparisonData.tree2_stats?.tree_length?.toFixed(6)}</Text>
            </Space>
          </Card>
        </Col>
      </Row>

      <div>

      {comparisonData.conflicting_clades > 0 && (
        <>
          {/* M-02: o texto anterior dizia "significant differences" para
              qualquer RF > 0, inclusive 4 de 96, ao lado de "nearly identical".
              Agora só números: quantos clados aparecem em uma árvore só e o RF
              com o seu máximo. Sem adjetivo e sem limiar. */}
          <Alert
            message="Clades present in only one tree"
            description={
              <Space direction="vertical">
                <Text>
                  {comparisonData.conflicting_clades} of{' '}
                  {comparisonData.common_clades + comparisonData.conflicting_clades} clades appear in only one of the two trees
                  {comparisonData.rf_max
                    ? `; RF = ${comparisonData.rf_distance} of a possible ${comparisonData.rf_max}.`
                    : '.'}
                </Text>
                <Text type="secondary">
                  A clade is counted here when it is present in one tree and absent from the other.
                </Text>
              </Space>
            }
            type="info"
            showIcon
            style={{ marginBottom: 16 }}
          />
        </>
      )}

      {comparisonData.common_clades > 0 && (
        <>
          <Alert
            message="Clades present in both trees"
            description={
              <Text>
                {comparisonData.common_clades} of{' '}
                {comparisonData.common_clades + comparisonData.conflicting_clades} clades are present in both trees.
              </Text>
            }
            type="info"
            showIcon
            style={{ marginBottom: 16 }}
          />
        </>
      )}
      </div>

      <Collapse ghost style={{ marginBottom: 24 }}>
        <Panel header="Metric definitions" key="1">
          <Space direction="vertical" style={{ width: '100%' }}>
            <Alert
              message="Robinson-Foulds Distance"
              description={
                <Text>
                  Measures the number of bipartitions that differ between trees. 
                  Value 0 indicates identical trees. The larger the value, the more different the trees are.
                </Text>
              }
              type="info"
              showIcon
            />
            
            <Alert
              message="Quartet Distance"
              description={
                <Text>
                  Measures the number of taxon quartets with different topologies between trees.
                  It is more sensitive to local topological differences.
                </Text>
              }
              type="info"
              showIcon
            />
            
            <Alert
              message="Shared clades"
              description={
                <Text>
                  Fraction of the clades of the two trees that are present in both.
                </Text>
              }
              type="info"
              showIcon
            />
          </Space>
        </Panel>
      </Collapse>
    </div>
  );
};

export default TreeComparisonViewer;
