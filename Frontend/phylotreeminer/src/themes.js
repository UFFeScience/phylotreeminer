export const colors = {
  background: '#F3F8FF',
  white: '#FFFFFF',

  textDark: '#1F2937',
  textMedium: '#6B7280',
  border: '#E5E7EB',

  primary: '#3B82F6',

  success: '#10B981',
  info: '#2563EB',    // Para "Em Execução"
  error: '#EF4444',
  warning: '#FBBF24',

  data: {
    blue: '#60A5FA',
    purple: '#818CF8',
    green: '#4ADE80',
    yellow: '#FACC15',
    orange: '#FB923C',
  }
};

export const spacing = {
  small: '8px',
  medium: '16px',
  large: '24px',
};

// Contraste das telas de captura (P0-7, R-04, G-08).
//
// Os rótulos "robust on both" (2,2:1), "discordant" (1,82:1), "robust ×N"
// (3,37:1) e "(ufboot)" (3,36:1) ficavam abaixo do mínimo AA de 4,5:1 para
// texto pequeno, medido com axe-core 4.10.2. Cada par abaixo (texto sobre
// fundo) tem >= 4,5:1; `contraste.test.js` segura isso. São só cores de
// APRESENTAÇÃO: quem decide em que leitura uma linha cai continua sendo
// `classificarCruzamento` (cruzamentoDeRobustez.js), que não foi tocada.
// As chaves repetem as de `BADGES_CRUZAMENTO` mais os dois contadores de
// padrões FPMax.
export const paresDeCor = {
  discordante: { texto: '#7A4A00', fundo: '#FFFBE6', borda: '#FFD666' },
  // Rótulo de aviso (prévia parcial etc.): o mesmo âmbar legível.
  aviso: { texto: '#7A4A00', fundo: '#FFFBE6', borda: '#FFD666' },
  concordante: { texto: '#1E6B0A', fundo: '#F6FFED', borda: '#B7EB8F' },
  unanime_bootstrap_baixo: { texto: '#0B4FA8', fundo: '#E6F4FF', borda: '#91CAFF' },
  robusto: { texto: '#1E6B0A', fundo: '#F6FFED', borda: '#B7EB8F' },
  sensivel: { texto: '#A8071A', fundo: '#FFF1F0', borda: '#FFA39E' },
};

/** `style` de um <Tag> a partir de um par de `paresDeCor` (sem a prop `color`). */
export const estiloDeTag = (chave) => {
  const par = paresDeCor[chave];
  return par
    ? { color: par.texto, background: par.fundo, borderColor: par.borda }
    : undefined;
};

/** Texto secundário (antes #8c8c8c, 3,36:1) e valor de destaque âmbar. */
export const corDoTextoSecundario = '#595959';
export const corDeDestaqueAmbar = '#8A5D10';

/**
 * Tema do painel Deep Analysis: só escurece o texto secundário e o azul de
 * links e botões primários (4,1:1 -> 6,2:1). Escopo de um `ConfigProvider`
 * local, não da aplicação inteira.
 */
export const temaDeContraste = {
  token: {
    colorTextDescription: corDoTextoSecundario,
    colorLink: '#0958D9',
    colorPrimary: '#0958D9',
  },
};
