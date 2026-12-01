/**
 * Conteúdo GC de uma sequência alinhada, em fração: (G+C) / (A+C+G+T).
 *
 * Lacunas, N e demais códigos IUPAC ficam fora do denominador, e a caixa não
 * importa. Dividir pelo comprimento do alinhamento (com lacunas) mostrava
 * 12,58% para o Zika onde o valor real é 50,81%. Sem base determinada o GC é
 * indefinido: devolve `null`, nunca 0.
 *
 * @param {string} seq
 * @returns {number|null} fração entre 0 e 1, ou null
 */
export function conteudoGC(seq) {
  if (!seq) return null;
  const bases = String(seq).toUpperCase().match(/[ACGT]/g);
  if (!bases) return null;
  const gc = bases.filter((b) => b === "G" || b === "C").length;
  return gc / bases.length;
}

/** Média dos GC definidos (ignora `null`); `null` se nenhum for definido. */
export function mediaGC(sequencias) {
  const valores = sequencias
    .map((s) => conteudoGC(s.sequence))
    .filter((v) => v !== null);
  if (valores.length === 0) return null;
  return valores.reduce((a, b) => a + b, 0) / valores.length;
}
