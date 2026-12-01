import { lerGrupoExterno } from "../analysis/datacaoDeDivergencia";

/**
 * Payload de `POST /projects/{projeto}/run` a partir do estado do assistente
 * de configuração (`pipelineConfigurator.jsx`).
 *
 * Extraído do componente sem mudar comportamento, para que o que vai para o
 * backend seja testável (E12.12: `run_molecular_clock` precisa chegar em
 * `tree_config`). Teste em `src/__tests__/montarPayloadDoPipeline.test.js`.
 *
 * @param {{config?: object, dataset?: object}} pipelineData
 * @returns {object}
 */
export function montarPayloadDoPipeline(pipelineData) {
  const { config = {}, dataset = {} } = pipelineData || {};
  const {
    general = {},
    trees = {},
    subtrees = {},
    subtree_mining = {},
  } = config;

  const projectName = general.project_name || "default_project";
  const outputPath = `./projects/#/out`;

  const ignoreMode = trees.ignore_mode || [];

  const finalFormat = {
    log_file: true,
    project_name: projectName,
    output_log: outputPath,

    tree_config: {
      mode: trees.mode,
      ignore_mode: ignoreMode,
      // `handleNext` (pipelineConfigurator.jsx) grava o campo do formulário
      // `algorithm_reconstruct` como `trees.construct_method` — ler
      // `trees.algorithm_reconstruct` aqui sempre dava `undefined` no modo
      // manual (achado incidental do lote de E12.9, corrigido agora).
      construct_tree_method:
        trees.mode === "manual" ? trees.construct_method : "nj",
      // Com `aligners` declarados (modo avançado), `align_method` é o primeiro
      // deles: é o que a CLI lê como alinhador "principal" do experimento.
      align_method:
        trees.mode === "manual"
          ? trees.alignment_method
          : Array.isArray(trees.aligners) && trees.aligners.length > 0
            ? trees.aligners[0]
            : "mafft",
      num_threads: trees.num_threads || 1,
      input_path: `./data/${dataset.name || "unknown_dataset.fasta"}`,
      output_path: `${outputPath}/Trees`,
      output_format: trees.output_format || "nexus",
      // E12.12: datação leve (LSD2) como pós-processamento. Sempre booleano
      // explícito, para o backend não precisar adivinhar a ausência.
      run_molecular_clock: trees.run_molecular_clock === true,
    },

    subtree_config: {
      construct_tree_method: subtrees.method || "parsimony",
      input_path: `${outputPath}/Trees`,
      output_path: `${outputPath}/Subtrees`,
      input_format: subtrees.input_format || "nexus",
      output_format: subtrees.output_format || "nexus",
      resume_infos: subtrees.resume_infos || false,
      save_metadata: subtrees.save_metadata || false,
      subtree_miner: subtrees.subtree_miner || false,
    },
  };

  // E12.12: grupo externo da datação (obrigatório para o controlador datar,
  // opcional aqui — pode ser declarado depois no disparo manual). Só vai com o
  // relógio ligado e com pelo menos um acesso; ausente, o backend responde com
  // o motivo ("grupo externo não declarado") em vez de receber lista vazia.
  // Chaves que a CLI lê de `tree_config` (treeBuilderController.py,
  // `aligners` e `_reproducibility_kwargs`): só vão quando definidas, para a
  // CLI aplicar o próprio padrão quando o portal não decidiu nada.
  if (Array.isArray(trees.aligners) && trees.aligners.length > 0) {
    finalFormat.tree_config.aligners = trees.aligners;
  }
  for (const chave of ["random_seed", "raxml_threads"]) {
    if (trees[chave] !== undefined && trees[chave] !== null) {
      finalFormat.tree_config[chave] = trees[chave];
    }
  }

  // Padrão da CLI é `fail`: a chave só vai quando o usuário escolheu `continue`.
  if (trees.on_method_failure === "continue") {
    finalFormat.tree_config.on_method_failure = "continue";
  }

  if (finalFormat.tree_config.run_molecular_clock) {
    const grupoExterno = normalizarGrupoExterno(trees.molecular_clock_outgroup);
    if (grupoExterno.length > 0) {
      finalFormat.tree_config.molecular_clock_outgroup = grupoExterno;
    }
  }

  if (finalFormat.subtree_config.subtree_miner === true) {
    finalFormat.subtree_config.subtree_miner_configs = {
      mode: subtree_mining.mode ?? "OFST",
      save_fpmax: subtree_mining.save_fpmax ?? false,
      output_path: `${outputPath}`,

      support_fpmax: subtree_mining.support_fpmax ?? "auto",
    };
  }

  return finalFormat;
}

/**
 * Lista de acessos a partir do que o assistente guardou: a lista já lida em
 * `handleNext` ou o texto cru do campo (um por linha ou por vírgula).
 *
 * @param {string[]|string|undefined} valor
 * @returns {string[]}
 */
function normalizarGrupoExterno(valor) {
  return lerGrupoExterno(Array.isArray(valor) ? valor.join("\n") : valor);
}

/**
 * Reescreve os caminhos do payload como `preparar_configuracao_run`
 * (`Backend/src/services/execution_service.py`) faz, mas relativos ao diretório
 * `BioComp_UFF/` — o mesmo que o `config_backup.json` do pipeline grava, com
 * caminhos absolutos do servidor. Não muta o payload.
 *
 * @param {object} payload resultado de `montarPayloadDoPipeline`
 * @param {string} [projectName]
 * @returns {object}
 */
export function paraLinhaDeComando(payload, projectName) {
  const nome = projectName || payload.project_name;
  const saida = `./projects/${nome}/out`;
  const copia = JSON.parse(JSON.stringify(payload));
  const pasta = String(copia.tree_config.input_path).split("/").pop();
  copia.output_log = saida;
  copia.tree_config.input_path = `./data/${pasta}`;
  copia.tree_config.output_path = saida;
  copia.subtree_config.input_path = `${saida}/Trees`;
  copia.subtree_config.output_path = saida;
  if (copia.subtree_config.subtree_miner_configs) {
    copia.subtree_config.subtree_miner_configs.output_path = saida;
  }
  return copia;
}

/**
 * JSON baixado na revisão: o objeto do envio, já com os caminhos de
 * `paraLinhaDeComando`, para `python workflow.py -p <arquivo>` (a partir de
 * `BioComp_UFF/`) ler sem edição.
 *
 * @param {object} payload resultado de `montarPayloadDoPipeline`
 * @returns {string}
 */
export function serializarConfiguracao(payload) {
  return JSON.stringify(paraLinhaDeComando(payload), null, 2);
}
