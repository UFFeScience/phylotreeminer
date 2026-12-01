/**
 * Referências internas do projeto (decisões, defeitos, seções de documento)
 * que a tela cita só ATRÁS de "Technical details" (P1-7, E-02, R-06, D-01).
 *
 * Um biólogo lê "DEC-149" ou "E12 §9.1" como ruído, e quem precisa delas as
 * acha aqui, num lugar só. O texto principal das telas não as contém;
 * `i18n.test.js` confere isso no código-fonte dos componentes.
 */
export const REFERENCIAS_INTERNAS = {
  provRetroativo:
    "The PROV graph is generated retroactively from the manifest by docs/science/scripts/gerar_prov.py (DEC-149).",
  provSemChamadas:
    "The converter reads tools_invoked from the manifest (DEC-149); when it was sparse or empty at conversion time, no per-call activity can be listed.",
  identidadeLegada:
    "The clade identity was corrected in M1.1–M1.2 (defects D4/D5); older FPMax output uses the legacy 16-bit identity.",
  bootstrapNaoGravado:
    "Per-branch support was first recorded in the manifest by decision DEC-064; runs before it carry no bootstrap values.",
  grupoExternoDoRelogio:
    "Outgroup declaration for the molecular clock: E12 §9.1.",
};
