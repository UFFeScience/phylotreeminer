/**
 * Consulta efetiva do grafo (P1-5, Gr-04): o que o navegador de fato manda ao
 * Neo4j, e se ele a reescreveu.
 *
 * `injetarFiltroDeUid` é o antigo `injectUidFilter` do componente, movido
 * SEM mudar o resultado (`graphQuery.test.js` fixa as saídas que o código
 * antigo produzia). Continua sendo o "isolamento fantasma" de que a auditoria
 * fala: é UX, não segurança — uma reescrita por regex no navegador não
 * impede ninguém de consultar o que quiser. NÃO é removida enquanto o filtro
 * por `$user_id` não existir no servidor (A12 §5, DEC-004); o que muda é que a
 * tela deixa de reescrever em silêncio.
 */

/** Rótulos que têm a propriedade `uid` (nos outros, `x.uid` seria consulta inválida). */
const ROTULOS_COM_UID = ["Tree", "Subtree"];

/**
 * @param {string} consultaOriginal
 * @param {string|null} uid
 * @returns {{consulta: string, aplicado: boolean, motivo: string}} `aplicado`
 *   é verdadeiro só se o texto enviado difere do digitado por causa do filtro.
 *   `motivo`: `aplicado`, `sem-uid`, `sem-match`, `rotulo-sem-uid`, `ja-filtrada`.
 */
export function injetarFiltroDeUid(consultaOriginal, uid) {
  if (!consultaOriginal || !uid) {
    return { consulta: consultaOriginal, aplicado: false, motivo: "sem-uid" };
  }

  let consulta = consultaOriginal.trim();

  // Captura a variável (grupo 1) e o rótulo (grupo 2) do primeiro MATCH.
  const achado = consulta.match(/MATCH\s*\(\s*([a-zA-Z0-9_]+)(?:\s*:\s*([a-zA-Z0-9_]+))?.*?\)/i);
  if (!achado) return { consulta, aplicado: false, motivo: "sem-match" };

  const variavel = achado[1];
  const rotulo = achado[2];

  // Com rótulo que não tem `uid` (ex.: Metadata) não se injeta nada.
  if (rotulo && !ROTULOS_COM_UID.includes(rotulo)) {
    return { consulta, aplicado: false, motivo: "rotulo-sem-uid" };
  }

  if (consulta.includes(`${variavel}.uid`)) {
    return { consulta, aplicado: false, motivo: "ja-filtrada" };
  }

  const filtro = `${variavel}.uid = '${uid}'`;
  if (/(\bWHERE\b)/i.test(consulta)) {
    consulta = consulta.replace(/(\bWHERE\b)/i, `WHERE ${filtro} AND`);
  } else if (/(\bRETURN\b|\bWITH\b)/i.test(consulta)) {
    consulta = consulta.replace(/(\bRETURN\b|\bWITH\b)/i, `WHERE ${filtro} \n$1`);
  } else {
    consulta = `${consulta} WHERE ${filtro}`;
  }
  return { consulta, aplicado: true, motivo: "aplicado" };
}
