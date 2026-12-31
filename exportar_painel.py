"""Gera em dados_painel/ os CSVs do painel da ação 2798 (rode depois de coleta.py)."""
from pathlib import Path
import duckdb

ACOES = ["2798"]
RAIZ = Path(__file__).resolve().parent
con = duckdb.connect(str(RAIZ / "dados" / "convenios.duckdb"), read_only=True)

# O código da ação no Transferegov tem 8 posições e combina dois blocos de 4
# (ex.: 20692798 = programa 2069 + ação 2798). A ação pode estar em qualquer um deles.
con.execute("""
CREATE TEMP TABLE p AS
SELECT DISTINCT a.acao, g.id_programa, g.acao_orcamentaria AS codigo, g.nome_programa AS programa
FROM programa g JOIN (SELECT unnest(?::VARCHAR[]) AS acao) a
  ON left(g.acao_orcamentaria, 4) = a.acao OR right(g.acao_orcamentaria, 4) = a.acao""", [ACOES])
con.execute("CREATE TEMP TABLE v AS SELECT DISTINCT p.*, id_proposta FROM p JOIN programa_proposta USING (id_programa)")
con.execute("""
CREATE TEMP TABLE i AS
SELECT nr_convenio AS nr, nm_proponente AS proponente, munic_proponente AS municipio, uf_proponente AS uf,
  CASE WHEN natureza_juridica LIKE '%Estadual%' THEN 'Governos estaduais'
       WHEN natureza_juridica LIKE '%Municipal%' THEN 'Prefeituras' ELSE 'Entidades e empresas públicas' END AS tipo,
  -- A base não tem campo próprio para o PAA Leite: vale o nome do programa ou o objeto do convênio.
  CASE WHEN regexp_matches(concat_ws(' ', programa, objeto_proposta), '(?i)leite|l[aá]cte') THEN 'PAA Leite' ELSE 'Outras ações' END AS linha,
  acao, codigo, programa, ano_assinatura AS ano, sit_convenio AS situacao,
  CASE WHEN sit_convenio IN ('Convênio Anulado', 'Convênio Rescindido', 'Cancelado') THEN 'Cancelados'
       WHEN sit_convenio = 'Prestação de Contas Rejeitada' THEN 'Contas rejeitadas'
       WHEN sit_convenio IN ('Prestação de Contas Concluída', 'Prestação de Contas Aprovada',
            'Prestação de Contas Aprovada com Ressalvas') THEN 'Contas concluídas'
       WHEN sit_convenio LIKE '%Prestação de Contas%' OR sit_convenio = 'Inadimplente' THEN 'Contas em aberto'
       ELSE 'Em execução' END AS grupo,
  dia_assin_conv AS pactuacao, dia_fim_vigenc_conv AS fim, coalesce(vl_repasse_conv, 0) AS firmado, coalesce(vl_desembolsado_conv, 0) AS desembolsado,
  objeto_proposta AS objeto
FROM painel JOIN v USING (id_proposta) WHERE ind_assinado = 'SIM'""")
n, d = con.execute("SELECT count(*), count(DISTINCT nr) FROM i").fetchone()
assert n == d, "instrumento ligado a mais de um programa: os valores seriam somados em dobro"
# Se a base vier incompleta, para aqui e o site continua com os dados anteriores.
SAIDA = RAIZ / "dados_painel"
antes = SAIDA / "instrumentos.csv"
if antes.exists():
    m = con.execute("SELECT count(*) FROM read_csv(?, header=true, all_varchar=true)", [str(antes)]).fetchone()[0]
    assert n >= 0.95 * m, f"a base nova tem {n} instrumentos e a anterior tinha {m}: confira antes de publicar"
S = {
 "instrumentos": "FROM i ORDER BY firmado DESC, nr",
 "pagamentos": """SELECT nr_convenio nr, year(data_desembolso) ano, sum(vl_desembolsado) pago
    FROM desembolso JOIN i ON nr = nr_convenio GROUP BY ALL ORDER BY ALL""",
 "acoes": """SELECT a.acao, count(DISTINCT v.id_proposta) propostas, count(DISTINCT i.nr) assinados
    FROM (SELECT DISTINCT acao FROM p) a LEFT JOIN v USING (acao)
    LEFT JOIN convenio c USING (id_proposta) LEFT JOIN i ON i.nr = c.nr_convenio GROUP BY 1 ORDER BY 1""",
 "carga": "SELECT strftime(data_carga, '%Y-%m-%d') AS dia FROM carga",
}
for nome, sql in S.items():
    f = SAIDA / f"{nome}.csv"
    print(nome, con.execute(f"COPY ({sql}) TO '{f}' (HEADER, DELIMITER ',')").fetchone()[0], "linhas")
print(con.execute("SELECT grupo, count(*), sum(firmado), sum(desembolsado) FROM i GROUP BY 1 ORDER BY 2 DESC").fetchall())
print(con.execute("SELECT tipo, count(*), sum(firmado) FROM i WHERE grupo<>'Cancelados' GROUP BY 1").fetchall())
