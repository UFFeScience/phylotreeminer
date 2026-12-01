/**
 * Geometria e cor do mapa de distribuição (P1-4, S-01): funções puras, sem
 * Leaflet.
 *
 * Só apresentação. De onde vêm o país de cada sequência e as coordenadas dele
 * (a agregação geográfica e a geocodificação) NÃO muda aqui; este módulo só
 * decide COMO enquadrar o que já foi agregado, COM QUE COR e COM QUE RAIO.
 */

export const RAIO_MINIMO_M = 10000; // 10 km
export const RAIO_MAXIMO_M = 400000; // 400 km

/** Raio do círculo (m) de um país com `count` sequências, dado o maior `maxCount`. */
export function calcularRaio(count, maxCount) {
  if (!(maxCount > 0)) return RAIO_MINIMO_M;
  const escala = Math.sqrt(count / maxCount);
  return RAIO_MINIMO_M + (RAIO_MAXIMO_M - RAIO_MINIMO_M) * escala;
}

const M_POR_GRAU = 111320;

/**
 * Retângulo `[[sul, oeste], [norte, leste]]` que contém todos os círculos
 * (centro e raio), para `map.fitBounds`. `null` sem país com coordenada
 * válida. Antes o mapa abria com centro e zoom fixos (`[20, 0]`, 3) e países
 * como Canadá, Camboja e Micronésia ficavam fora da vista (S-01).
 *
 * @param {Array<{coordinates:[number,number], radius?:number}>} paises
 */
export function limitesDosPaises(paises) {
  let sul = Infinity;
  let norte = -Infinity;
  let oeste = Infinity;
  let leste = -Infinity;
  for (const p of paises || []) {
    const [lat, lon] = p?.coordinates || [];
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const raio = Number.isFinite(p.radius) ? p.radius : RAIO_MINIMO_M;
    const dLat = raio / M_POR_GRAU;
    // Perto dos polos o grau de longitude encolhe; limita para não explodir.
    const dLon = raio / (M_POR_GRAU * Math.max(Math.cos((lat * Math.PI) / 180), 0.1));
    sul = Math.min(sul, lat - dLat);
    norte = Math.max(norte, lat + dLat);
    oeste = Math.min(oeste, lon - dLon);
    leste = Math.max(leste, lon + dLon);
  }
  if (!Number.isFinite(sul)) return null;
  return [
    [Math.max(sul, -90), Math.max(oeste, -180)],
    [Math.min(norte, 90), Math.min(leste, 180)],
  ];
}

/** Cores distinguíveis (Okabe-Ito sem o preto, mais três), uma por país. */
export const PALETA_DOS_PAISES = [
  "#0072B2",
  "#D55E00",
  "#009E73",
  "#CC79A7",
  "#E69F00",
  "#56B4E9",
  "#B8860B",
  "#6A3D9A",
  "#B2182B",
  "#1B7837",
  "#4D4D4D",
];

/**
 * Uma cor por país, sem repetir: os países em ordem alfabética recebem as
 * cores da paleta em sequência, e passada a paleta a cor sai do ângulo áureo
 * (cada país continua com um matiz próprio). Dependia de um hash módulo 15, e
 * três países roxos eram indistinguíveis (S-01). Determinística para o mesmo
 * conjunto de países, qualquer que seja a ordem em que cheguem.
 *
 * @param {string[]} paises
 * @returns {Map<string,string>}
 */
export function corDosPaises(paises) {
  const unicos = Array.from(new Set(paises || [])).sort((a, b) => a.localeCompare(b));
  const cores = new Map();
  unicos.forEach((pais, i) => {
    if (i < PALETA_DOS_PAISES.length) {
      cores.set(pais, PALETA_DOS_PAISES[i]);
    } else {
      const matiz = Math.round(((i - PALETA_DOS_PAISES.length) * 137.508) % 360);
      cores.set(pais, `hsl(${matiz}, 62%, 38%)`);
    }
  });
  return cores;
}

/**
 * Referências da legenda de raio: o menor e o maior número de sequências por
 * país nos dados (e o do meio, se houver), com o raio em km que cada um tem
 * no mapa.
 *
 * @param {Array<{count:number}>} paises
 * @returns {Array<{count:number, raioKm:number}>} do menor para o maior; vazio sem dados
 */
export function legendaDeRaio(paises) {
  const contagens = Array.from(new Set((paises || []).map((p) => p.count))).sort((a, b) => a - b);
  if (contagens.length === 0) return [];
  const maior = contagens[contagens.length - 1];
  const escolhidos =
    contagens.length <= 2
      ? contagens
      : [contagens[0], contagens[Math.floor((contagens.length - 1) / 2)], maior];
  return escolhidos.map((count) => ({
    count,
    raioKm: Math.round(calcularRaio(count, maior) / 1000),
  }));
}
