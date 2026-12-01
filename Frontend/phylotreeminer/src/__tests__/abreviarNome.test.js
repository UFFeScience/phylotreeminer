import { describe, it, expect } from "vitest";
import { abreviarNome } from "../utils/abreviarNome";

describe("abreviarNome", () => {
  it("nome curto não muda", () => {
    expect(abreviarNome("Zika_21seq")).toBe("Zika_21seq");
    expect(abreviarNome("a".repeat(32), 32)).toBe("a".repeat(32));
  });

  it("nome longo mantém início e fim, com a reticência no meio", () => {
    const nome = "Variola_VARV52_reexec_20261029b";
    const r = abreviarNome(nome, 20);
    expect(r).toHaveLength(20);
    expect(r.startsWith("Variola_V")).toBe(true);
    expect(r.endsWith("261029b")).toBe(true);
    expect(r).toContain("…");
    expect(r.indexOf("…")).toBeGreaterThan(0);
    expect(r.indexOf("…")).toBeLessThan(r.length - 1);
  });

  it("dois nomes que só diferem no sufixo continuam distintos", () => {
    const a = abreviarNome("Variola_VARV52_reexec_20261029a", 20);
    const b = abreviarNome("Variola_VARV52_reexec_20261029b", 20);
    expect(a).not.toBe(b);
  });

  it("entrada nula ou vazia devolve texto vazio", () => {
    expect(abreviarNome(null)).toBe("");
    expect(abreviarNome(undefined)).toBe("");
    expect(abreviarNome("")).toBe("");
  });
});
