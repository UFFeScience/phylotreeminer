"""Oráculo independente da distância de quartetos (D27).

O dendropy 4.6.1 não tem distância de quartetos e o tqDist não está no
ambiente; o oráculo é construído aqui, por outro caminho e outra biblioteca:
o `ete3` lê a Newick e, para cada um dos `C(n,4)` subconjuntos de 4 folhas,
**poda** a árvore até elas e lê a topologia induzida diretamente. O serviço
usa dendropy e a condição dos quatro pontos. Nenhuma linha do serviço
participa deste lado. A versão completa, com as árvores reais de VARV-6 e
Zika-21, está em `docs/science/scripts/oraculo_quartetos_ete3.py`.
"""
import itertools
import random

import pytest
from dendropy import TaxonNamespace, Tree

from src.services import tree_compare_service as svc

ete3 = pytest.importorskip("ete3")

pytestmark = pytest.mark.oracle


def _topologias(newick):
    t = ete3.Tree(newick, format=1)
    nomes = sorted(t.get_leaf_names())
    topo = {}
    for q in itertools.combinations(nomes, 4):
        podada = t.copy("newick")
        podada.prune(list(q))
        par = next((frozenset(no.get_leaf_names()) for no in podada.traverse()
                    if len(no.get_leaf_names()) == 2), None)
        topo[q] = None if par is None else frozenset({par, frozenset(q) - par})
    return topo


def _oraculo(newick1, newick2):
    t1, t2 = _topologias(newick1), _topologias(newick2)
    return sum(1 for q in t1 if t1[q] != t2[q])


def _servico(newick1, newick2):
    ns = TaxonNamespace()
    a = Tree.get(data=newick1, schema="newick", taxon_namespace=ns, rooting="force-unrooted")
    b = Tree.get(data=newick2, schema="newick", taxon_namespace=ns, rooting="force-unrooted")
    return svc.calculate_quartet_distance(a, b)


def _binaria(n, rng, grau_raiz):
    nos = [f"t{i}" for i in range(n)]
    while len(nos) > grau_raiz:
        a, b = rng.sample(nos, 2)
        nos.remove(a)
        nos.remove(b)
        nos.append(f"({a},{b})")
    return "(" + ",".join(nos) + ");"


def _com_politomia(n, rng):
    t = ete3.Tree(_binaria(n, rng, 3))
    for no in list(t.traverse()):
        if not no.is_leaf() and not no.is_root() and rng.random() < 0.34:
            no.delete()
    return t.write(format=9)


def _casos():
    rng = random.Random(20260923)
    for n in (6, 8, 10):
        for grau in (2, 3):  # raiz bifurcada e trifurcação basal
            a, b = _binaria(n, rng, grau), _binaria(n, rng, grau)
            yield pytest.param(a, a, id=f"n{n}-raiz{grau}-identicas")
            yield pytest.param(a, b, id=f"n{n}-raiz{grau}-diferentes")
        yield pytest.param(_com_politomia(n, rng), _com_politomia(n, rng),
                           id=f"n{n}-politomias")
        yield pytest.param(_com_politomia(n, rng), _binaria(n, rng, 3),
                           id=f"n{n}-politomia-x-binaria")


@pytest.mark.parametrize("newick1,newick2", list(_casos()))
def test_servico_concorda_com_o_oraculo_ete3(newick1, newick2):
    valor, motivo = _servico(newick1, newick2)
    assert motivo is None
    assert valor == _oraculo(newick1, newick2)
