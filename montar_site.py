"""Monta em site/ a página pública, com os dados de dados_painel/ dentro dela."""
import csv
import json
import shutil
from pathlib import Path

RAIZ = Path(__file__).resolve().parent
M, D, S = RAIZ / "modelo", RAIZ / "dados_painel", RAIZ / "site"

dados = {}
for nome in ["instrumentos", "pagamentos", "acoes", "carga"]:
    with open(D / f"{nome}.csv", encoding="utf-8", newline="") as f:
        dados[nome] = list(csv.DictReader(f))
    assert dados[nome], f"{nome}.csv está vazio"
usadas = ["nr", "proponente", "uf", "linha", "tipo", "codigo", "ano", "situacao", "grupo", "fim", "firmado", "desembolsado"]
dados["instrumentos"] = [{k: r[k] for k in usadas} for r in dados["instrumentos"]]
# "<" escapado: nenhum texto dos dados consegue fechar a etiqueta <script>.
embutido = json.dumps(dados, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")


def ler(nome):
    return (M / nome).read_text(encoding="utf-8")


pagina = f"""<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Convênios da ação 2798</title>
<meta name="description" content="Convênios da ação orçamentária 2798, de compra de alimentos da agricultura familiar. Análise própria com dados abertos do Transferegov.">
<link rel="icon" href="data:,">
<style>
{ler("estilo.css")}</style>
</head>
<body>
<noscript>Este painel precisa de JavaScript para mostrar os números.</noscript>
{ler("corpo.html")}<script type="application/json" id="dados">{embutido}</script>
<script src="d3.min.js"></script>
<script>
{ler("base.js")}
{ler("painel.js")}</script>
</body>
</html>
"""
shutil.rmtree(S, ignore_errors=True)
(S / "dados").mkdir(parents=True)
(S / "index.html").write_text(pagina, encoding="utf-8")
shutil.copy(M / "d3.min.js", S)
shutil.copy(M / "d3-LICENSE.txt", S)
for nome in ["instrumentos", "pagamentos"]:
    shutil.copy(D / f"{nome}.csv", S / "dados")
print("Site pronto em", S, "com dados de", dados["carga"][0]["dia"])
