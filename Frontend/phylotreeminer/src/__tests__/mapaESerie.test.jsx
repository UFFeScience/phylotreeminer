import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, cleanup, screen, act } from "@testing-library/react";

// Leaflet e geocodificação: só o que o teste precisa ver
const fitBounds = vi.fn();
vi.mock("react-leaflet", () => ({
  MapContainer: ({ children }) => <div data-testid="mapa">{children}</div>,
  TileLayer: () => null,
  Circle: ({ children, pathOptions, radius }) => (
    <div data-testid="circulo" data-cor={pathOptions.fillColor} data-raio={radius}>
      {children}
    </div>
  ),
  Popup: ({ children }) => <div>{children}</div>,
  Tooltip: ({ children }) => <span>{children}</span>,
  useMap: () => ({ fitBounds }),
}));

const COORDENADAS = {
  Canada: [56.1, -106.3],
  Cambodia: [12.6, 104.9],
  Micronesia: [7.4, 150.5],
  Brazil: [-14.2, -51.9],
  Singapore: [1.35, 103.8],
  Uganda: [1.4, 32.3],
};
vi.mock("../components/analysis/Tree/useGeocoding", () => ({
  getCoordinatesForCountryWithFallback: vi.fn(async (pais) => COORDENADAS[pais]),
  isValidCoordinates: (c) => Array.isArray(c) && c.length === 2,
  useCountryCoordinates: () => ({}),
  default: () => null,
}));

// Gráfico: G2 não roda em jsdom; o teste lê a configuração
const configsDoGrafico = [];
vi.mock("@ant-design/charts", () => ({
  Column: (props) => {
    configsDoGrafico.push(props);
    return <div data-testid="grafico" />;
  },
}));

import GeographicDistribution from "../components/analysis/Tree/GeographicDistribution";
import TemporalInsights from "../components/analysis/Tree/TemporalInsights";

window.matchMedia =
  window.matchMedia ||
  (() => ({
    matches: false,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
  }));

const seq = (country, i) => ({ accessionId: `ACC${country}${i}`, country, year: "Unknown Date" });
const SEQUENCIAS = [
  ...[1].map((i) => seq("Canada", i)),
  ...[1, 2].map((i) => seq("Cambodia", i)),
  ...[1].map((i) => seq("Micronesia", i)),
  ...[1, 2, 3, 4, 5].map((i) => seq("Brazil", i)),
  ...[1, 2, 3].map((i) => seq("Singapore", i)),
  ...[1].map((i) => seq("Uganda", i)),
  seq("Unknown", 1),
];

describe("GeographicDistribution — fitBounds, cor por país e legenda de raio (S-01, P1-4)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    fitBounds.mockClear();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  const carregar = async () => {
    render(<GeographicDistribution sequences={SEQUENCIAS} />);
    // A geocodificação espera 1,1 s entre países.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(12000);
    });
  };

  it("enquadra o mapa de modo a conter TODOS os países, não só os 4 que cabiam no zoom fixo", async () => {
    await carregar();
    expect(fitBounds).toHaveBeenCalled();
    const [[sul, oeste], [norte, leste]] = fitBounds.mock.calls.at(-1)[0];
    for (const [lat, lon] of Object.values(COORDENADAS)) {
      expect(lat).toBeGreaterThanOrEqual(sul);
      expect(lat).toBeLessThanOrEqual(norte);
      expect(lon).toBeGreaterThanOrEqual(oeste);
      expect(lon).toBeLessThanOrEqual(leste);
    }
  });

  it("cada país tem uma cor diferente nos círculos", async () => {
    await carregar();
    const cores = screen.getAllByTestId("circulo").map((c) => c.getAttribute("data-cor"));
    expect(cores).toHaveLength(6);
    expect(new Set(cores).size).toBe(6);
  });

  it("a legenda diz o que o tamanho do círculo significa, com os números dos dados", async () => {
    await carregar();
    const legenda = screen.getByLabelText("Circle size legend");
    // Brasil (5 sequências) é o maior: 400 km. 1 sequência: 10 + 390*sqrt(1/5) = 184 km.
    expect(legenda.textContent).toContain("1 sequence = 184 km radius");
    expect(legenda.textContent).toContain("5 sequences = 400 km radius");
    expect(legenda.textContent).toMatch(/zoom/i);
  });
});

describe("TemporalInsights — colunas por ano, ticks inteiros e estado vazio (S-02, P1-4)", () => {
  afterEach(() => {
    cleanup();
    configsDoGrafico.length = 0;
  });

  it("desenha colunas por ano, com os anos sem sequência valendo 0, eixo y começando em 0 e ticks inteiros", () => {
    render(
      <TemporalInsights
        sequences={[{ year: "1969" }, { year: "1969" }, { year: "1976" }]}
        timelineData={[
          { year: "1969", count: 2 },
          { year: "1976", count: 1 },
        ]}
      />,
    );
    expect(screen.getByTestId("grafico")).toBeInTheDocument();
    const cfg = configsDoGrafico.at(-1);
    expect(cfg.xField).toBe("ano");
    expect(cfg.yField).toBe("n");
    expect(cfg.data).toHaveLength(8); // 1969..1976, sem lacuna
    expect(cfg.data.find((d) => d.ano === "1972")).toEqual({ ano: "1972", n: 0 });
    expect(cfg.scale.y.domainMin).toBe(0);
    const ticks = cfg.scale.y.tickMethod();
    expect(ticks.every(Number.isInteger)).toBe(true);
    expect(ticks.at(-1)).toBeGreaterThanOrEqual(2);
  });

  it("sem nenhuma data (o caso do VARV-52, 0/51) mostra o estado vazio em vez de um cartão em branco", () => {
    const sequencias = Array.from({ length: 51 }, (_, i) => ({ accessionId: `A${i}`, year: "Unknown Date" }));
    render(<TemporalInsights sequences={sequencias} timelineData={[]} />);
    expect(screen.queryByTestId("grafico")).not.toBeInTheDocument();
    expect(
      screen.getByText("None of the 51 sequences has a collection date, so there is no time distribution to draw."),
    ).toBeInTheDocument();
  });

  it("com datas parciais, diz quantas sequências ficaram de fora", () => {
    render(
      <TemporalInsights
        sequences={[{ year: "2015" }, { year: "2016" }, { year: "Unknown Date" }, { year: "Unknown Date" }]}
        timelineData={[]}
      />,
    );
    expect(screen.getByText(/2 of 4 sequences\s+have no collection date and are not in the chart/)).toBeInTheDocument();
    expect(configsDoGrafico.at(-1).data).toEqual([
      { ano: "2015", n: 1 },
      { ano: "2016", n: 1 },
    ]);
  });
});
