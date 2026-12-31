"""Monta em site/ as páginas públicas, com os dados de dados_painel/."""
import csv
import json
import shutil
from pathlib import Path

RAIZ = Path(__file__).resolve().parent
M, D, S = RAIZ / "modelo", RAIZ / "dados_painel", RAIZ / "site"


def tabela(nome):
    with open(D / f"{nome}.csv", encoding="utf-8", newline="") as f:
        linhas = list(csv.DictReader(f))
    assert linhas, f"{nome}.csv está vazio"
    return linhas


def ler(nome):
    return (M / nome).read_text(encoding="utf-8")


def compacto(x):
    return json.dumps(x, ensure_ascii=False, separators=(",", ":"))


def pagina(arquivo, titulo, descricao, corpo, dados, *scripts):
    # "<" escapado: nenhum texto dos dados consegue fechar a etiqueta <script>.
    embutido = compacto(dados).replace("<", "\\u003c")
    codigo = "\n".join(ler(s) for s in scripts)
    (S / arquivo).write_text(f"""<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{titulo}</title>
<meta name="description" content="{descricao} Análise própria com dados abertos do Transferegov.">
<link rel="icon" href="data:,">
<style>
{ler("estilo.css")}</style>
</head>
<body>
<noscript>Este painel precisa de JavaScript para mostrar os números.</noscript>
{ler(corpo)}<script type="application/json" id="dados">{embutido}</script>
<script src="d3.min.js"></script>
<script>
{codigo}</script>
</body>
</html>
""", encoding="utf-8")


def csv_excel(nome, linhas):
    """Ponto e vírgula, vírgula decimal e marca de UTF-8: abre direto no Excel em português."""
    numeros = {"valor", "quantidade", "firmado", "desembolsado", "pago"}
    with open(S / "dados" / f"{nome}.csv", "w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f, delimiter=";")
        w.writerow(linhas[0])
        for r in linhas:
            w.writerow([v.replace(".", ",") if k in numeros else "'" + v if v[:1] in "=+@-" and v else v
                        for k, v in r.items()])


instrumentos, carga = tabela("instrumentos"), tabela("carga")
pagamentos, fisica, financeira, metas = (tabela(n) for n in ["pagamentos", "execucao_fisica", "execucao_financeira", "metas"])

shutil.rmtree(S, ignore_errors=True)
(S / "dados" / "execucao").mkdir(parents=True)

usadas = ["nr", "proponente", "uf", "linha", "tipo", "codigo", "pactuacao", "ano", "situacao", "grupo", "fim", "firmado", "desembolsado"]
pagina("index.html", "Convênios da ação 2798",
       "Convênios da ação orçamentária 2798, de compra de alimentos da agricultura familiar.", "corpo.html",
       {"instrumentos": [{k: r[k] for k in usadas} for r in instrumentos], "pagamentos": pagamentos,
        "acoes": tabela("acoes"), "carga": carga}, "base.js", "painel.js")

# Execução: um resumo mensal na página e um arquivo de detalhe por instrumento.
ativos = [r for r in instrumentos if r["grupo"] != "Cancelados"]
detalhe = {r["nr"]: {"f": [], "g": [], "m": []} for r in ativos}
resumo = {}


def acumula(r, i, v):
    resumo.setdefault((r["nr"], r["mes"]), [0.0] * 7)[i] += v


COLUNA = {"Repasse da União": 3, "Contrapartida depositada": 4, "Pagamento a fornecedor": 5, "Pagamento de tributos": 6}
for r in fisica:
    if r["nr"] in detalhe:
        q, v = float(r["quantidade"] or 0), float(r["valor"] or 0)
        detalhe[r["nr"]]["f"].append([r["mes"], r["descricao"], q, r["unidade"], v])
        acumula(r, 2, v)
        if r["unidade"] in ("litro", "kg"):
            acumula(r, 0 if r["unidade"] == "litro" else 1, q)
for r in financeira:
    if r["nr"] in detalhe:
        v = float(r["valor"])
        detalhe[r["nr"]]["g"].append([r["mes"], r["movimento"], r["descricao"], v])
        acumula(r, COLUNA[r["movimento"]], v)
for r in metas:
    if r["nr"] in detalhe:
        detalhe[r["nr"]]["m"].append([r["meta"], r["descricao"], float(r["quantidade"] or 0), r["unidade"],
                                      float(r["valor"] or 0), r["inicio"], r["fim"]])
for nr, d in detalhe.items():
    (S / "dados" / "execucao" / f"{nr}.json").write_text(compacto(d), encoding="utf-8")
campos = ["nr", "proponente", "uf", "linha", "pactuacao", "fim", "situacao", "firmado", "desembolsado", "objeto"]
pagina("execucao.html", "Execução mensal, ação 2798",
       "Execução física e financeira, mês a mês, dos convênios da ação orçamentária 2798.", "execucao.html",
       {"dia": carga[0]["dia"], "instrumentos": [{k: r[k] for k in campos} for r in ativos],
        "resumo": [[*k, *(round(x, 2) for x in v)] for k, v in sorted(resumo.items())]}, "execucao.js")

for nome, linhas in [("instrumentos", instrumentos), ("pagamentos", pagamentos), ("execucao_fisica", fisica),
                     ("execucao_financeira", financeira), ("metas", metas)]:
    csv_excel(nome, linhas)
for f in ["d3.min.js", "d3-LICENSE.txt"]:
    shutil.copy(M / f, S)
print("Site pronto em", S, "com dados de", carga[0]["dia"])
