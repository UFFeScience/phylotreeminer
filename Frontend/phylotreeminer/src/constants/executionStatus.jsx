import {
  CheckCircleOutlined,
  SyncOutlined,
  StopOutlined,
  CloseCircleOutlined,
  MinusCircleOutlined,
  QuestionCircleOutlined,
} from "@ant-design/icons";

/**
 * Estados de execução — a mesma enumeração fechada que o backend devolve.
 *
 * Correção de D22. Antes havia quatro estados, e `idle` era ao mesmo tempo
 * "nunca executado" e "o parse do log não decidiu". A interface o mostrava
 * como **"Waiting"**, de modo que um projeto que rodou 8 h 43 min e morreu no
 * meio ficava indistinguível de um que nunca começou. Dois deles precisavam
 * existir separados, e faltava um terceiro para as execuções interrompidas.
 *
 * Este módulo é a fonte única: a galeria e a tabela liam mapas próprios, e
 * duas listas de estados divergindo é o mesmo defeito de D5 noutro assunto.
 * Ver `Backend/src/services/execution_state.py`, que define `ESTADOS`.
 */
export const STATUS_MAP = {
  running: {
    color: "blue",
    icon: <SyncOutlined spin />,
    text: "Running",
  },
  completed: {
    color: "green",
    icon: <CheckCircleOutlined />,
    text: "Completed",
  },
  failed: {
    color: "red",
    icon: <CloseCircleOutlined />,
    text: "Failed",
  },
  interrupted: {
    color: "orange",
    icon: <StopOutlined />,
    text: "Interrupted",
  },
  never_run: {
    color: "default",
    icon: <MinusCircleOutlined />,
    text: "Never run",
  },
  unknown: {
    color: "gold",
    icon: <QuestionCircleOutlined />,
    text: "Undetermined",
  },
};

export const VALID_STATUSES = Object.keys(STATUS_MAP);

/** Long description, for the label's `title` — a state with no explanation becomes superstition. */
export const STATUS_HINT = {
  running: "There is a live process for this project right now.",
  completed: "The run finished and declared completion.",
  failed: "The run ended with an error recorded in the log.",
  interrupted:
    "The run started, never declared completion, and there's no live process. " +
    "Not the same as never having run.",
  never_run: "No trace of execution: no manifest, no log.",
  unknown:
    "There's a trace of execution, and it doesn't allow deciding the state. " +
    "Undetermined is a state; it isn't zero.",
};

/**
 * `hh:mm:ss` a partir de segundos. `null` devolve o motivo, nunca `00:00:00`.
 *
 * A regra 5 do projeto: "não aplicável" nunca é um número. Uma duração
 * desconhecida exibida como zero é uma afirmação falsa sobre a execução.
 */
export function formatarDuracao(segundos) {
  if (segundos === null || segundos === undefined) return "—";
  // Arredonda ao segundo mais próximo, como a proveniência (`started_at_utc` e
  // `finished_at_utc` do manifesto): 11077,8 s é 03:04:38. Com fração, o
  // `% 60` antigo devolveria "37.8" no campo dos segundos.
  const total = Math.round(segundos);
  const pad = (n) => String(n).padStart(2, "0");
  return [
    pad(Math.floor(total / 3600)),
    pad(Math.floor((total % 3600) / 60)),
    pad(total % 60),
  ].join(":");
}
