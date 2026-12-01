"""D29-b: `get_hash_to_subtree` não cria entrada para a chave `None`."""
from src.services.pattern_analysis_service import get_hash_to_subtree


def _sub(chave, nome):
    return {
        "List_terminals_hash": chave,
        "Terminals": [1, 2],
        "data_terminals": [
            {"newick": "A", "terminal_hash": 1},
            {"newick": "B", "terminal_hash": 2},
        ],
        "nome": nome,
    }


def test_chave_none_nao_vira_entrada_e_as_bipartições_ficam():
    metadata = {
        "arvore_a": {"Inner1": _sub(None, "raiz"), "Inner2": _sub(111, "x")},
        "arvore_b": {"Inner1": _sub(None, "raiz"), "Inner3": _sub(111, "x")},
    }
    mapa = get_hash_to_subtree(metadata)
    assert None not in mapa
    assert list(mapa) == [111]
    # o um-para-muitos continua: o mesmo clado nas duas árvores
    assert set(mapa[111]["trees"]) == {"arvore_a", "arvore_b"}


def test_metadata_so_com_none_devolve_mapa_vazio():
    assert get_hash_to_subtree({"t": {"Inner1": _sub(None, "raiz")}}) == {}
