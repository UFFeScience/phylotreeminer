/**
 * Série temporal do Deep Analysis (P1-4, S-02): sequências por ano de coleta,
 * com o eixo de tempo contínuo e ticks inteiros.
 *
 * Antes o gráfico era uma linha sobre eixo CATEGÓRICO: 1969, 1976, 1979, 1990…
 * com o mesmo espaçamento, e os ticks de contagem em 0,5. Aqui o eixo é a
 * sequência contínua de anos (do primeiro ao último), e um ano sem sequência é
 * 0 sequências naquele ano: um fato sobre o dado, não um "não aplicável". As
 * sequências SEM data não entram no gráfico (não são 0 em nenhum ano); o
 * aviso de cobertura ao lado diz quantas são.
 *
 * `analisarData` é o `parseDate` que estava dentro de `TemporalInsights`, com
 * duas correções de exibição: devolve `null` para data inválida (antes devolvia
 * um `Invalid Date`, que passava pelo filtro e virava o ano `NaN`) e lê o ISO
 * AAAA-MM-DD direito. O ano é lido em UTC: `new Date("2016")` é a meia-noite
 * UTC, e `getFullYear()` em fuso a oeste de Greenwich (o Brasil) dizia 2015.
 */

const MESES = {
  Jan: "01", Feb: "02", Mar: "03", Apr: "04", May: "05", Jun: "06",
  Jul: "07", Aug: "08", Sep: "09", Oct: "10", Nov: "11", Dec: "12",
};

export function analisarData(texto) {
  if (!texto || texto === "Unknown Date") return null;
  const valida = (d) => (d && !Number.isNaN(d.getTime()) ? d : null);
  try {
    // ISO AAAA-MM-DD: o ramo DD-MM-YYYY abaixo o lia como "DD-MM-AAAA" e
    // devolvia uma data inválida.
    if (/^\d{4}-\d{2}-\d{2}$/.test(texto)) return valida(new Date(texto));
    // Formato DD-MM-YYYY
    if (texto.includes("-")) {
      const partes = texto.split("-");
      if (partes.length === 3) return valida(new Date(`${partes[2]}-${partes[1]}-${partes[0]}`));
    }
    // Formato Jan-2020
    const achado = texto.match(/([a-zA-Z]{3})-(\d{4})/);
    if (achado) return valida(new Date(`${achado[2]}-${MESES[achado[1]]}-01`));

    return valida(new Date(texto));
  } catch {
    return null;
  }
}

/**
 * @param {Array<{year?:string|number, count:number}>|null} timelineData contagem por ano que o backend já agrega
 * @param {Array<object>} sequences linhas de `search-nodes` (usadas se não houver `timelineData`)
 * @returns {{pontos: Array<{ano:string, n:number}>}} em ordem de ano, sem lacunas
 *   (anos intermediários sem sequência valem 0).
 */
export function serieAnual(timelineData, sequences) {
  const porAno = new Map();

  if (timelineData && timelineData.length > 0) {
    for (const item of timelineData) {
      if (item.year === "Unknown Date") continue;
      const ano = parseInt(item.year, 10);
      if (!Number.isFinite(ano)) continue;
      porAno.set(ano, (porAno.get(ano) || 0) + item.count);
    }
  } else {
    for (const seq of sequences || []) {
      const d = analisarData(seq.collectionDate || seq.year);
      if (!d) continue;
      porAno.set(d.getUTCFullYear(), (porAno.get(d.getUTCFullYear()) || 0) + 1);
    }
  }

  if (porAno.size === 0) return { pontos: [] };

  const anos = Array.from(porAno.keys());
  const primeiro = Math.min(...anos);
  const ultimo = Math.max(...anos);
  const pontos = [];
  for (let ano = primeiro; ano <= ultimo; ano += 1) {
    pontos.push({ ano: String(ano), n: porAno.get(ano) || 0 });
  }
  return { pontos };
}

/** Ticks inteiros de 0 ao máximo, em passo inteiro, no máximo `alvo` marcas (padrão 6). */
export function ticksInteiros(maximo, alvo = 6) {
  const topo = Math.max(1, Math.ceil(maximo || 0));
  const passo = Math.max(1, Math.ceil(topo / Math.max(alvo - 1, 1)));
  const ticks = [];
  for (let v = 0; v < topo; v += passo) ticks.push(v);
  ticks.push(topo);
  return ticks;
}
