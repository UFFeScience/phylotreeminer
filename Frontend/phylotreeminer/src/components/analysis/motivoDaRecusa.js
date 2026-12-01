/**
 * Apresentação do motivo de recusa da datação (texto livre, em português,
 * escrito pelo pipeline no manifesto). O texto NÃO é traduzido: só se
 * arredondam os números de ponto flutuante longos e, quando o motivo traz um
 * item por árvore, quebra-se em lista.
 */

// Decimal com 5 ou mais casas (`0.07003527698090467`) ou notação científica
// (`-3.4587765957446835e-05`). Contagens (`n=17`), anos (`1944.93`) e
// acessos (`NC_008030.1`) não casam.
const NUMERO_LONGO = /-?\d+\.\d{5,}(?:[eE][+-]?\d+)?|-?\d+(?:\.\d+)?[eE][+-]?\d+/g;

/**
 * Troca cada número de ponto flutuante longo por 3 algarismos significativos.
 *
 * @param {string|null|undefined} texto
 * @returns {string}
 */
export function arredondarNumerosLongos(texto) {
  if (texto == null) return '';
  return String(texto).replace(NUMERO_LONGO, (bruto) => {
    const valor = Number(bruto);
    if (!Number.isFinite(valor)) return bruto;
    // `toPrecision` escolhe sozinho entre decimal ("-0.0000346") e científica.
    return valor.toPrecision(3).replace(/e([+-])0+(\d)/, 'e$1$2');
  });
}

// Início de um item por árvore: "; <arquivo>.nexus: ".
const SEPARADOR_DE_ITEM = /;\s+(?=[^\s;:]+\.(?:nexus|nwk|newick|tree|treefile):\s)/;

/**
 * Quebra o motivo em cabeçalho e itens por árvore.
 *
 * @param {string|null|undefined} motivo - texto bruto do manifesto
 * @returns {{cabecalho: string, itens: string[]}} sem itens por árvore,
 *   `cabecalho` é o texto inteiro (formatado) e `itens` fica vazio.
 */
export function estruturarMotivoDaRecusa(motivo) {
  const texto = arredondarNumerosLongos(motivo);
  if (!texto) return { cabecalho: '', itens: [] };
  const partes = texto.split(SEPARADOR_DE_ITEM);
  if (partes.length < 2) {
    // Um só item por árvore ("... — a.nexus: razão") ainda vira lista.
    const um = texto.match(/^(.*?)\s+—\s+([^\s;:]+\.(?:nexus|nwk|newick|tree|treefile):\s.*)$/);
    return um ? { cabecalho: um[1], itens: [um[2]] } : { cabecalho: texto, itens: [] };
  }
  // O primeiro pedaço traz o cabeçalho colado ao primeiro item, por " — ".
  const primeiro = partes[0].match(/^(.*?)\s+—\s+(.*)$/);
  const cabecalho = primeiro ? primeiro[1] : '';
  const itens = [primeiro ? primeiro[2] : partes[0], ...partes.slice(1)];
  return { cabecalho, itens };
}
