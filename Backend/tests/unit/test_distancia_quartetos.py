"""Distância de quartetos (D27) — valores conhecidos e casos-limite.

Caracterização do defeito, medida sobre o código anterior (dendropy 4.6.1):

    binária sintética n=10, raiz bifurcada, idênticas  -> (210, None)   # = C(10,4)
    binária sintética n=10, raiz bifurcada, diferentes -> (210, None)
    binária sintética n=30, raiz bifurcada, idênticas  -> (0, None)
    binária sintética n=30, raiz bifurcada, diferentes -> (0, None)
    qualquer árvore com trifurcação basal              -> (None, "…politomia…")

`treecompare.quartet_distance` e `Tree.quartet` não existem no dendropy
4.6.1; o `AttributeError` virava "quarteto discordante" (n ≤ 25) ou era
engolido junto com um `ValueError` de amostra negativa (n > 25).

Definição testada (`docs/science/03-metricas.md §3.1`): número de quartetos
cuja topologia induzida difere, resolvido × estrela conta como diferente,
estrela × estrela como igual.
"""
import pytest
from dendropy import TaxonNamespace, Tree

from src.services import tree_compare_service as svc


def _par(newick1, newick2):
    ns = TaxonNamespace()
    return (Tree.get(data=newick1, schema="newick", taxon_namespace=ns, rooting="force-unrooted"),
            Tree.get(data=newick2, schema="newick", taxon_namespace=ns, rooting="force-unrooted"))


def _q(newick1, newick2):
    return svc.calculate_quartet_distance(*_par(newick1, newick2))


# Caterpilar binária de 10 folhas, nas duas formas de raiz que o pipeline grava.
CATERPILAR_10_RAIZ2 = "((((((((t0,t1),t2),t3),t4),t5),t6),t7),(t8,t9));"
CATERPILAR_10_RAIZ3 = "(((((((t0,t1),t2),t3),t4),t5),t6),t7,(t8,t9));"


@pytest.mark.parametrize("newick", [CATERPILAR_10_RAIZ2, CATERPILAR_10_RAIZ3])
def test_golden_arvore_contra_si_mesma_e_zero(newick):
    """Antes: 210 (raiz bifurcada) ou None (trifurcação basal)."""
    assert _q(newick, newick) == (0, None)


def test_golden_mesma_topologia_nao_enraizada_com_raizes_diferentes_e_zero():
    """A trifurcação basal não é politomia: é a mesma árvore não enraizada."""
    assert _q(CATERPILAR_10_RAIZ2, CATERPILAR_10_RAIZ3) == (0, None)


def test_golden_n4_topologias_opostas():
    assert _q("((a,b),(c,d));", "((a,c),(b,d));") == (1, None)


def test_golden_n5_maxima_todos_os_quartetos_diferem():
    """ab|cd, ab|ce, ab|de, ac|de, bc|de  contra  ac|bd, ae|bc, ae|bd, ae|cd, bd|ce."""
    assert _q("((a,b),c,(d,e));", "((a,e),c,(b,d));") == (5, None)


def test_estrela_contra_binaria_conta_todos():
    assert _q("(a,b,c,d,e);", "((a,b),c,(d,e));") == (5, None)


def test_estrela_contra_estrela_e_zero():
    assert _q("(a,b,c,d,e);", "(e,d,c,b,a);") == (0, None)


def test_politomia_interna_conta_so_os_quartetos_que_ela_nao_resolve():
    """((a,b,c),(d,e)) só resolve os quartetos que contêm d e e (abde, acde,
    bcde), e os resolve como ((a,b),c,(d,e)); abcd e abce são estrela nela e
    resolvidos na outra — r2 = 2."""
    t1, t2 = _par("((a,b,c),(d,e));", "((a,b),c,(d,e));")
    c = svc.classificar_quartetos(t1, t2)
    assert c == {"s": 3, "d": 0, "r1": 0, "r2": 2, "u": 0}
    assert svc.calculate_quartet_distance(t1, t2) == (2, None)


def test_categorias_somam_c_n_4_e_distancia_e_simetrica():
    a = "((((t0,t3),(t5,t1)),t2),(t4,(t6,t7)),(t8,t9));"
    t1, t2 = _par(CATERPILAR_10_RAIZ3, a)
    c = svc.classificar_quartetos(t1, t2)
    assert sum(c.values()) == svc.quartet_maximo(10) == 210
    assert svc.calculate_quartet_distance(t1, t2) == svc.calculate_quartet_distance(t2, t1)
    assert 0 < svc.calculate_quartet_distance(t1, t2)[0] < 210


def test_deterministico():
    """Nada de amostragem: duas chamadas, o mesmo número."""
    a = "((((t0,t3),(t5,t1)),t2),(t4,(t6,t7)),(t8,t9));"
    t1, t2 = _par(CATERPILAR_10_RAIZ3, a)
    assert svc.calculate_quartet_distance(t1, t2) == svc.calculate_quartet_distance(t1, t2)


def test_comprimento_de_ramo_nao_muda_a_topologia():
    assert _q("((a:1,b:1):5,(c:1,d:1):0);", "((a,b),(c,d));") == (0, None)


def test_menos_de_4_folhas_e_indefinida():
    valor, motivo = _q("(a,b,c);", "(a,b,c);")
    assert valor is None and "fewer than 4" in motivo


def test_conjuntos_de_folhas_diferentes_e_indefinida():
    ns = TaxonNamespace()
    t1 = Tree.get(data="((a,b),(c,d));", schema="newick", taxon_namespace=ns)
    t2 = Tree.get(data="((a,b),(c,e));", schema="newick", taxon_namespace=ns)
    valor, motivo = svc.calculate_quartet_distance(t1, t2)
    assert valor is None and "set of leaves" in motivo


def test_acima_do_orcamento_e_none_com_requisito_e_nao_estimativa(monkeypatch):
    """O orçamento é em quartetos; acima dele a resposta é `None` com o
    requisito, nunca uma estimativa amostral no lugar da distância."""
    monkeypatch.setattr(svc, "QUARTETOS_EXATOS_MAX", 209)
    valor, motivo = _q(CATERPILAR_10_RAIZ3, CATERPILAR_10_RAIZ3)
    assert valor is None
    assert "C(10,4) = 210" in motivo
    monkeypatch.setattr(svc, "QUARTETOS_EXATOS_MAX", 210)
    assert _q(CATERPILAR_10_RAIZ3, CATERPILAR_10_RAIZ3) == (0, None)


def test_n_acima_do_antigo_corte_de_25_discrimina():
    """Antes: n = 30 dava 0 para qualquer par."""
    folhas = [f"t{i}" for i in range(30)]
    caterpilar = folhas[0]
    for f in folhas[1:-1]:
        caterpilar = f"({caterpilar},{f})"
    a = f"({caterpilar},{folhas[-1]});"
    b = a.replace("t0,", "tX,").replace("t29", "t0").replace("tX", "t29")
    assert _q(a, a) == (0, None)
    assert _q(a, b)[0] > 0
