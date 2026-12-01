/**
 * Data e hora no formato ISO 8601, iguais em toda tela e em toda máquina
 * (G-04, P0-9).
 *
 * Antes havia três formatos: `pt-BR` ("01/09/2026, 17:07:50"), `en-US`
 * ("10/16/2026, 4:54:53 PM") e o do navegador. "01/09/2026" é 1º de setembro
 * ou 9 de janeiro? E uma captura de tela variava com o idioma e o fuso de quem
 * a tirava.
 *
 * Regra: um instante com zona explícita (`Z`, `+02:00`, ou número de época)
 * sai convertido para UTC e rotulado "UTC". Um texto SEM zona (o backend
 * grava a hora local do servidor, sem offset) sai como está, sem rótulo: não
 * se afirma uma zona que o dado não declara.
 */

const COM_ZONA = /(?:[zZ]|[+-]\d{2}:?\d{2})$/;
const SEM_ZONA = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::(\d{2}))?(?:\.\d+)?$/;

const dois = (n) => String(n).padStart(2, '0');

function emPartes(valor) {
  if (valor === null || valor === undefined || valor === '') return null;
  if (typeof valor === 'string' && !COM_ZONA.test(valor.trim())) {
    const m = valor.trim().match(SEM_ZONA);
    if (m) return { data: m[1], hm: m[2], s: m[3] ?? '00', zona: '' };
  }
  const d = valor instanceof Date ? valor : new Date(valor);
  if (Number.isNaN(d.getTime())) return null;
  return {
    data: `${d.getUTCFullYear()}-${dois(d.getUTCMonth() + 1)}-${dois(d.getUTCDate())}`,
    hm: `${dois(d.getUTCHours())}:${dois(d.getUTCMinutes())}`,
    s: dois(d.getUTCSeconds()),
    zona: ' UTC',
  };
}

/** "2026-10-16 16:54 UTC" (ou sem " UTC" se o dado não traz zona); "—" se inválido. */
export function formatarDataHora(valor) {
  const p = emPartes(valor);
  return p ? `${p.data} ${p.hm}${p.zona}` : '—';
}

/** "16:54:53 UTC" (ou sem " UTC" se o dado não traz zona); "—" se inválido. */
export function formatarHora(valor) {
  const p = emPartes(valor);
  return p ? `${p.hm}:${p.s}${p.zona}` : '—';
}
