import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, cleanup, act, screen } from "@testing-library/react";
import { notification } from "antd";
import { NotificationProvider, useNotification } from "../contexts/NotificationContext";

// jsdom não implementa matchMedia.
window.matchMedia =
  window.matchMedia ||
  (() => ({
    matches: false,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
  }));

let api;
const Sonda = () => {
  api = useNotification();
  return <div data-testid="n">{api.notifications.length}</div>;
};
const montar = () => render(<NotificationProvider><Sonda /></NotificationProvider>);

describe("NotificationContext — ids únicos, sem duplicata e sem vazamento (G-02, F-6, P1-5)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(notification, "warning").mockImplementation(() => {});
    vi.spyOn(notification, "info").mockImplementation(() => {});
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("duas notificações no mesmo milissegundo ganham ids diferentes (Date.now() colidia)", () => {
    vi.setSystemTime(new Date("2026-10-25T10:00:00Z"));
    montar();
    let a, b;
    act(() => {
      a = api.addNotification({ type: "info", message: "um", duration: 0 });
      b = api.addNotification({ type: "info", message: "dois", duration: 0 });
    });
    expect(a).not.toBe(b);
    expect(screen.getByTestId("n")).toHaveTextContent("2");
  });

  it("uma notificação comum vai só ao antd: não entra na lista fixa (não vaza nem duplica)", () => {
    montar();
    act(() => {
      api.addNotification({ type: "warning", message: "Graph database not connected" });
    });
    expect(notification.warning).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("n")).toHaveTextContent("0");
    expect(api.notifications).toEqual([]);
  });

  it("o mesmo aviso repetido usa a mesma key do antd: atualiza, não empilha outro igual", () => {
    montar();
    act(() => {
      api.addNotification({ type: "warning", message: "Graph database not connected" });
      api.addNotification({ type: "warning", message: "Graph database not connected" });
      api.addNotification({ type: "warning", message: "Outro aviso" });
    });
    const chaves = notification.warning.mock.calls.map(([c]) => c.key);
    expect(chaves[0]).toBe(chaves[1]);
    expect(chaves[2]).not.toBe(chaves[0]);
  });

  it("uma persistente (duration: 0) vai só à lista, não também ao antd", () => {
    montar();
    act(() => {
      api.addNotification({ type: "info", message: "Starting", duration: 0 });
    });
    expect(notification.info).not.toHaveBeenCalled();
    expect(screen.getByTestId("n")).toHaveTextContent("1");
  });

  it("a persistente que chega ao fim sai sozinha, e a que continua em andamento não", () => {
    montar();
    let fim, andando;
    act(() => {
      fim = api.addNotification({ type: "info", message: "a", duration: 0 });
      andando = api.addNotification({ type: "info", message: "b", duration: 0 });
    });
    act(() => {
      api.updateNotification(fim, { type: "success", message: "a feito" });
      api.updateNotification(andando, { progress: 40 });
    });
    expect(screen.getByTestId("n")).toHaveTextContent("2");
    act(() => {
      vi.advanceTimersByTime(8000);
    });
    expect(screen.getByTestId("n")).toHaveTextContent("1");
    expect(api.notifications[0].id).toBe(andando);
  });

  it("progresso de 100% também encerra; e fechar antes cancela o temporizador", () => {
    montar();
    let id;
    act(() => {
      id = api.addNotification({ type: "info", message: "x", showProgress: true, progress: 0 });
    });
    act(() => api.updateNotification(id, { progress: 100 }));
    act(() => api.removeNotification(id));
    expect(screen.getByTestId("n")).toHaveTextContent("0");
    // O temporizador pendente não pode tentar remover de novo nem lançar.
    expect(() => act(() => vi.advanceTimersByTime(10000))).not.toThrow();
  });

  it("sem o provedor, o hook cai no antd e devolve um id", () => {
    let fora;
    const Fora = () => {
      fora = useNotification();
      return null;
    };
    render(<Fora />);
    const id = fora.addNotification({ type: "info", message: "oi" });
    expect(typeof id).toBe("string");
    expect(notification.info).toHaveBeenCalledTimes(1);
  });
});
