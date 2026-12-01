import { describe, it, expect } from "vitest";
import { formatarDuracao } from "../constants/executionStatus";

describe("formatarDuracao", () => {
  it("arredonda ao segundo mais próximo, como a proveniência", () => {
    // manifesto da VARV-52: 11077,8 s -> 03:04:38
    expect(formatarDuracao(11077.8)).toBe("03:04:38");
    expect(formatarDuracao(11077)).toBe("03:04:37");
    expect(formatarDuracao(59.4)).toBe("00:00:59");
  });

  it("sem valor devolve o traço, nunca zero", () => {
    expect(formatarDuracao(null)).toBe("—");
    expect(formatarDuracao(undefined)).toBe("—");
  });
});
