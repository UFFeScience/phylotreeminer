/**
 * Abrevia um nome longo com reticências NO MEIO, mantendo o início e o fim
 * visíveis. Em nomes de projeto e de pipeline o sufixo é o que distingue um do
 * outro (`Variola_VARV52_reexec_20261029b` x `..._20261030`), e a reticência
 * no fim justamente o escondia.
 *
 * Nome com até `maximo` caracteres volta idêntico.
 *
 * @param {string|null|undefined} nome
 * @param {number} [maximo=32] - comprimento máximo do resultado, reticência incluída
 * @returns {string}
 */
export function abreviarNome(nome, maximo = 32) {
  const texto = nome == null ? "" : String(nome);
  if (texto.length <= maximo || maximo < 5) return texto;
  const util = maximo - 1; // 1 caractere para a reticência
  // 40% no fim: o sufixo (data, variante) distingue, mas o início (`VARV52`) também.
  const fim = Math.ceil(util * 0.4);
  const inicio = util - fim;
  return `${texto.slice(0, inicio)}…${texto.slice(texto.length - fim)}`;
}
