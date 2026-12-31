"""Monta a execução física e financeira mensal dos instrumentos (rode depois de exportar_painel.py).

    python execucao.py                 # baixa os arquivos do Transferegov (cerca de 1,3 GB)
    python execucao.py --sem-baixar    # usa o que já foi baixado e filtrado

Cada arquivo é filtrado e apagado logo depois de baixado: ficam só as linhas dos instrumentos do painel.
"""
import csv
import io
import sys
import zipfile
from concurrent.futures import ThreadPoolExecutor

import duckdb

from coleta import BASE, PASTA, ZIPS, baixar

csv.field_size_limit(10**9)
SAIDA = PASTA.parent / "dados_painel"
FILTRADOS = PASTA / "execucao"


def filtrar(nome, coluna, ids):
    baixar(nome)
    zipado = ZIPS / f"{nome}.zip"
    # NUL e bytes inválidos existem na fonte; a troca evita que a leitura pare.
    with zipfile.ZipFile(zipado) as z, z.open(z.namelist()[0]) as b, \
            open(FILTRADOS / f"{nome}.csv", "w", encoding="utf-8", newline="") as s:
        linhas = csv.reader(io.TextIOWrapper(b, "utf-8-sig", errors="replace", newline=""), delimiter=";")
        grava = csv.writer(s)
        cab = next(linhas)
        grava.writerow(cab)
        k, n = cab.index(coluna), 0
        for r in linhas:
            if len(r) == len(cab) and r[k] in ids:
                grava.writerow(r)
                n += 1
    zipado.unlink()
    print(f"{nome}: {n:,} linhas", flush=True)


def coluna(nome, col):
    with open(FILTRADOS / f"{nome}.csv", encoding="utf-8", newline="") as f:
        return {r[col] for r in csv.DictReader(f)}


con = duckdb.connect()
con.execute(f"ATTACH '{BASE}' AS d (READ_ONLY)")
con.execute(f"CREATE TABLE k AS SELECT i.nr, i.linha, c.id_proposta, c.dia_assin_conv AS pactuacao "
            f"FROM read_csv('{SAIDA / 'instrumentos.csv'}', header=true, all_varchar=true) i "
            f"JOIN d.convenio c ON c.nr_convenio = i.nr")

if "--sem-baixar" not in sys.argv:
    FILTRADOS.mkdir(parents=True, exist_ok=True)
    nrs, props = (set(x) for x in zip(*con.execute("SELECT nr, id_proposta FROM k").fetchall()))
    with ThreadPoolExecutor(3) as ex:
        for t in [ex.submit(filtrar, *a) for a in [
                ("siconv_pagamento", "NR_CONVENIO", nrs), ("siconv_dl", "ID_PROPOSTA", props),
                ("siconv_meta_crono_fisico", "NR_CONVENIO", nrs), ("siconv_pagamento_tributo", "NR_CONVENIO", nrs),
                ("siconv_ingresso_contrapartida", "NR_CONVENIO", nrs)]]:
            t.result()
    filtrar("siconv_itens_dl", "ID_DL", coluna("siconv_dl", "ID_DL") | coluna("siconv_pagamento", "ID_DL"))

for t in ["pagamento", "dl", "itens_dl", "meta_crono_fisico", "pagamento_tributo", "ingresso_contrapartida"]:
    con.execute(f"CREATE TABLE {t} AS FROM read_csv('{FILTRADOS / f'siconv_{t}.csv'}', header=true, "
                "all_varchar=true, delim=',', quote='\"', escape='\"', max_line_size=20000000, parallel=false)")

con.execute("""
CREATE MACRO num(x) AS CAST(replace(x, ',', '.') AS DECIMAL(18,4));
CREATE MACRO dia(x) AS TRY_CAST(try_strptime(x, '%d/%m/%Y') AS DATE);
CREATE MACRO chave(x) AS trim(regexp_replace(upper(strip_accents(x)), '\\s+', ' ', 'g'));
-- Tira CPF, CNPJ, número de processo e outros números longos.
CREATE MACRO limpo(x) AS nullif(trim(regexp_replace(regexp_replace(regexp_replace(x,
    '(?i)\\b(cpf|cnpj)\\b[^0-9]{0,6}', '', 'g'), '[0-9][0-9./-]{8,}[0-9]', '', 'g'), '\\s+', ' ', 'g'), ' .,;:-/'), '');
CREATE MACRO unidade(x) AS CASE
    WHEN x IN ('L','LT','LTS','LTR','LITRO','LITROS') THEN 'litro'
    WHEN x IN ('KG','KGS','K','QUILO','QUILOS','KILO','KILOS') THEN 'kg'
    WHEN x IN ('UN','UND','UNID','UNIDADE','UNIDADES','U','UNI') THEN 'unidade'
    WHEN x IN ('MÇ','MC','MACO','MAÇO') THEN 'maço'
    WHEN x IN ('DZ','DUZ','DUZIA','DÚZIA') THEN 'dúzia'
    WHEN x IN ('SER','SERV','SERVIÇO','SERVICO','SV') THEN 'serviço'
    WHEN x IN ('MÊS','MES') THEN 'mês' WHEN x IN ('DIA','DIAS') THEN 'dia'
    WHEN x IS NULL OR regexp_matches(x, '^[0-9., ]*$') THEN 'não informada' ELSE lower(x) END;
""")

# A descrição é o nome do item. O texto livre só entra quando o nome falta ou não diz nada
# (vazio, só números, uma ou duas letras).
con.execute("""
CREATE TABLE pago_dl AS SELECT id_dl, min(dia(data_pag)) AS dia_pago FROM pagamento GROUP BY 1;
CREATE TABLE it AS
SELECT k.nr, x.id_dl, num(qtd_item_dl) AS q, num(valor_total_item_dl) AS v,
  unidade(upper(rtrim(trim(unidade_item_dl), '.'))) AS unidade,
  limpo(CASE WHEN regexp_matches(nome_item_dl, '(?i)^nf[^a-z0-9]*[0-9]+ *-.+-')
             -- "Nf 00015 - Vagem - Nome do produtor": fica só o produto.
             THEN regexp_extract(nome_item_dl, '(?i)^nf[^a-z0-9]*[0-9]+ *- *([^-]+)', 1)
             WHEN length(regexp_replace(coalesce(nome_item_dl, ''), '[^[:alpha:]]', '', 'g')) > 2
             THEN nome_item_dl ELSE descricao_item_dl END) AS descricao,
  -- Emissão ausente ou anterior à assinatura é erro de digitação: vale a data do pagamento.
  CASE WHEN dia(data_de_emissao) BETWEEN k.pactuacao AND current_date THEN dia(data_de_emissao)
       ELSE dia_pago END AS dia
FROM itens_dl x JOIN dl USING (id_dl) JOIN k USING (id_proposta) LEFT JOIN pago_dl USING (id_dl)
WHERE dl.status = 'Ativo';
-- Nome de pessoa física que recebeu pagamento não vai para o site.
CREATE TABLE pessoa AS SELECT DISTINCT chave(nome_fornecedor) AS nome FROM pagamento
WHERE identif_fornecedor IS NOT NULL AND length(regexp_replace(identif_fornecedor, '[^0-9*]', '', 'g')) = 11
  AND length(trim(nome_fornecedor)) >= 10 AND contains(trim(nome_fornecedor), ' ');
CREATE TABLE troca AS SELECT DISTINCT d.descricao FROM (SELECT descricao, chave(descricao) AS c FROM it GROUP BY 1) d
JOIN pessoa p ON contains(d.c, p.nome);
-- Também quando a descrição é só o começo do nome de alguém ("86 Fulana de Tal").
INSERT INTO troca SELECT DISTINCT d.descricao FROM (
  SELECT descricao, trim(regexp_replace(chave(descricao), '[^A-Z ]', '', 'g')) AS c FROM it GROUP BY 1) d
JOIN pessoa p ON p.nome >= d.c || ' ' AND p.nome < d.c || '!' WHERE contains(d.c, ' ');
UPDATE it SET descricao = 'Item com nome do fornecedor no lugar da descrição'
WHERE descricao IN (SELECT descricao FROM troca);
UPDATE it SET descricao = coalesce(left(descricao, 300), 'Item sem descrição');
CREATE TABLE nome AS SELECT nr, chave(descricao) AS c, min(descricao) AS descricao FROM it GROUP BY 1, 2;
""")

S = {
    "execucao_fisica": """SELECT it.nr, strftime(dia, '%Y-%m') AS mes, nome.descricao, unidade,
            CAST(sum(q) AS DECIMAL(18,2)) AS quantidade, CAST(sum(v) AS DECIMAL(18,2)) AS valor
        FROM it JOIN nome ON nome.nr = it.nr AND nome.c = chave(it.descricao)
        WHERE dia IS NOT NULL AND (coalesce(q, 0) <> 0 OR coalesce(v, 0) <> 0) GROUP BY ALL ORDER BY 1, 2, 3, 4""",
    # O pagamento é dividido entre os itens do documento, na proporção do valor de cada um.
    "execucao_financeira": """
        WITH parte AS (SELECT id_dl, nr, chave(descricao) AS c, sum(v) AS v FROM it WHERE v > 0 GROUP BY ALL),
        soma AS (SELECT id_dl, sum(v) AS t FROM parte GROUP BY 1),
        mov AS (
          SELECT p.nr_convenio AS nr, dia(data_pag) AS d, 'Pagamento a fornecedor' AS movimento,
            coalesce(n.descricao, 'Documento sem itens detalhados') AS descricao,
            CAST(num(vl_pago) AS DOUBLE) * coalesce(CAST(parte.v AS DOUBLE) / CAST(t AS DOUBLE), 1) AS v
          FROM pagamento p LEFT JOIN soma USING (id_dl) LEFT JOIN parte USING (id_dl)
          LEFT JOIN nome n ON n.nr = parte.nr AND n.c = parte.c
          UNION ALL SELECT nr_convenio, dia(data_tributo), 'Pagamento de tributos', 'Tributos', num(vl_pag_tributos) FROM pagamento_tributo
          UNION ALL SELECT nr_convenio, dia(dt_ingresso_contrapartida), 'Contrapartida depositada', 'Depósito do proponente', num(vl_ingresso_contrapartida) FROM ingresso_contrapartida
          UNION ALL SELECT nr_convenio, data_desembolso, 'Repasse da União', 'Desembolso federal', vl_desembolsado FROM d.desembolso JOIN k ON k.nr = nr_convenio)
        SELECT nr, strftime(d, '%Y-%m') AS mes, movimento, descricao, CAST(round(sum(v), 2) AS DECIMAL(18,2)) AS valor
        FROM mov GROUP BY ALL HAVING round(sum(v), 2) <> 0 ORDER BY 1, 2 NULLS LAST, 3, 4""",
    "metas": """SELECT nr_convenio AS nr, CAST(nr_meta AS INTEGER) AS meta, left(limpo(desc_meta), 600) AS descricao,
            num(qtd_meta)::DECIMAL(18,2) AS quantidade, unidade(upper(rtrim(trim(und_fornecimento_meta), '.'))) AS unidade,
            num(vl_meta)::DECIMAL(18,2) AS valor, strftime(dia(data_inicio_meta), '%Y-%m-%d') AS inicio,
            strftime(dia(data_fim_meta), '%Y-%m-%d') AS fim
        FROM meta_crono_fisico ORDER BY 1, 2, 3, id_meta""",
}
for nome, sql in S.items():
    f = SAIDA / f"{nome}.csv"
    novas = con.execute(f"SELECT count(*) FROM ({sql})").fetchone()[0]
    if f.exists():
        antes = con.execute("SELECT count(*) FROM read_csv(?, header=true, all_varchar=true)", [str(f)]).fetchone()[0]
        assert novas >= 0.95 * antes, f"{nome}: {novas} linhas, contra {antes} antes. Confira antes de publicar"
    con.execute(f"COPY ({sql}) TO '{f}' (HEADER, DELIMITER ',')")
    print(nome, novas, "linhas", f"{f.stat().st_size / 1e6:.1f} MB")

# Conferência: o que saiu nos CSVs tem de somar o mesmo que a fonte.
a, b = con.execute(f"""SELECT (SELECT sum(num(vl_pago)) FROM pagamento),
    (SELECT sum(valor::DECIMAL(18,2)) FROM read_csv('{SAIDA / 'execucao_financeira.csv'}', header=true, all_varchar=true)
     WHERE movimento = 'Pagamento a fornecedor')""").fetchone()
assert abs(float(a) - float(b)) < 1000, f"pagamentos: fonte {a}, painel {b}"
print("pagamentos na fonte", a, "e no painel", b)
print("descrições trocadas por conterem nome de fornecedor:", con.execute("SELECT count(*) FROM troca").fetchone()[0])
print("itens sem data aproveitável:", con.execute("SELECT count(*), sum(v) FROM it WHERE dia IS NULL").fetchone())
