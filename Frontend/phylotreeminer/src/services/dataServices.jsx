import { API_URL, httpGet, httpPost } from './http';
import { VALID_STATUSES } from '../constants/executionStatus';

/** Mantido por compatibilidade — vários componentes importam `API_BASE_URL`
 * daqui para montar URLs próprias (downloads, links). Fonte única: config.js. */
export const API_BASE_URL = API_URL;

/**
 * Busca a lista de projetos.
 */
export const fetchProjects = async () => {
  // D1: `/projects` é ao mesmo tempo rota do SPA e rota da API; o nginx decide
  // pelo `Accept`. Sem `Vary`, o navegador reaproveita do cache o HTML de uma
  // navegação para o `fetch` do mesmo caminho. A query distingue a chave de
  // cache e o `Accept` explícito garante JSON (o backend ignora o parâmetro).
  const lista = await httpGet('/projects?format=json', {
    headers: { Accept: 'application/json' },
  });
  if (!Array.isArray(lista)) {
    throw new Error('Unexpected response from the server (expected a project list).');
  }
  return lista;
};

/** Estado de execução por projeto: `{ nome: 'completed' | ... }`. */
export const fetchProjectsStatus = () => httpGet('/projects/status');

/**
 * Junta lista e estado: `GET /projects` não traz `status`. Estado ausente ou
 * fora do vocabulário vira "unknown" (D22), nunca um estado concreto inventado.
 */
export const anexarStatus = (projetos, statusPorNome) =>
  projetos.map((p) => ({
    ...p,
    status: VALID_STATUSES.includes(statusPorNome?.[p.name]) ? statusPorNome[p.name] : 'unknown',
  }));

export const fetchProjectsWithStatus = async () => {
  const [projetos, status] = await Promise.all([fetchProjects(), fetchProjectsStatus()]);
  return anexarStatus(projetos, status);
};

/**
 * Busca a lista de dados de entrada (input_data).
 */
export const fetchInputData = () => httpGet('inputs_data');

export const fetchNcbiInfo = (identifier) =>
  httpPost('/api/ncbi/info', { identifier });

export const executeGraphQuery = (query) => httpPost('/api/neo4j/graph', { query });
