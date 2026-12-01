/**
 * Descrição da prévia de um arquivo grande (P0-5, Ms-01, P-07).
 *
 * `GET /file` devolve só o começo de arquivos acima do teto e marca
 * `{"truncated": true, "total_bytes": N, "preview_bytes": M}`. Esta função só
 * transforma esses números em texto; não decide nada sobre o conteúdo.
 *
 * @param {{totalBytes?: number, previewBytes?: number}|null|undefined} info
 * @returns {string} ex.: "the first 8.39 MB of 11.12 MB (75%)"; sem os números,
 *   uma frase genérica.
 */
export function descreverPrevia(info) {
  const total = Number(info?.totalBytes);
  const previa = Number(info?.previewBytes);
  if (!Number.isFinite(total) || !Number.isFinite(previa) || total <= 0 || previa <= 0) {
    return "only the beginning of the file";
  }
  const mb = (bytes) => (bytes / 1e6).toFixed(2);
  const pct = Math.min(100, Math.round((previa / total) * 100));
  return `the first ${mb(previa)} MB of ${mb(total)} MB (${pct}%)`;
}
