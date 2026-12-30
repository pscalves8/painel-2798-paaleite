"""Baixa os dados abertos de convênios do Transferegov e monta convenios.duckdb.

Uso:
    pip install duckdb
    python coleta.py                 # baixa tudo e recria a base
    python coleta.py --sem-baixar    # recria a base com os zips já baixados
"""
import argparse
import os
import shutil
import tempfile
import time
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import duckdb

URL = "https://api-publica.transferegov.gestao.gov.br/downloads/dadosgov/"
PASTA = Path(__file__).resolve().parent / "dados"
ZIPS = PASTA / "zip"
BASE = PASTA / "convenios.duckdb"
ARQUIVOS = ["siconv_proposta", "siconv_convenio", "siconv_desembolso",
            "siconv_programa", "siconv_programa_proposta", "data_carga_siconv"]


def baixar(nome):
    destino = ZIPS / f"{nome}.zip"
    parcial = destino.with_suffix(".parcial")
    for tentativa in range(1, 4):
        try:
            with urllib.request.urlopen(URL + destino.name, timeout=120) as r, open(parcial, "wb") as f:
                shutil.copyfileobj(r, f, 1 << 20)
            if not zipfile.is_zipfile(parcial):
                raise OSError("o arquivo recebido não é um zip válido")
            break
        except OSError as e:
            print(f"{destino.name}, tentativa {tentativa}: {e}", flush=True)
            if tentativa == 3:
                raise
            time.sleep(20 * tentativa)
    parcial.replace(destino)


# Conversões estritas: um valor em formato inesperado interrompe a carga,
# em vez de virar nulo em silêncio.
def num(c):
    return f"CAST(replace({c}, ',', '.') AS DECIMAL(18,2)) AS {c.lower()}"


def data(c):
    return f"CAST(strptime({c}, '%d/%m/%Y') AS DATE) AS {c.lower()}"


def txt(*cs):
    return ", ".join(f"{c} AS {c.lower()}" for c in cs)


# Endereço e conta bancária do proponente ficam de fora: o painel não precisa deles.
TABELAS = {
    "proposta": ("siconv_proposta", [
        txt("ID_PROPOSTA", "NR_PROPOSTA", "UF_PROPONENTE", "MUNIC_PROPONENTE", "COD_MUNIC_IBGE",
            "COD_ORGAO_SUP", "DESC_ORGAO_SUP", "COD_ORGAO", "DESC_ORGAO", "NATUREZA_JURIDICA",
            "MODALIDADE", "IDENTIF_PROPONENTE", "NM_PROPONENTE", "SIT_PROPOSTA", "OBJETO_PROPOSTA"),
        "CAST(ANO_PROP AS INTEGER) AS ano_prop", data("DIA_PROPOSTA"),
        num("VL_GLOBAL_PROP"), num("VL_REPASSE_PROP"), num("VL_CONTRAPARTIDA_PROP")]),
    "convenio": ("siconv_convenio", [
        txt("NR_CONVENIO", "ID_PROPOSTA", "SIT_CONVENIO", "SUBSITUACAO_CONV", "INSTRUMENTO_ATIVO",
            "IND_ASSINADO", "SITUACAO_CONTRATACAO", "NR_PROCESSO"),
        "CAST(ANO AS INTEGER) AS ano_assinatura",
        data("DIA_ASSIN_CONV"), data("DIA_INIC_VIGENC_CONV"), data("DIA_FIM_VIGENC_CONV"),
        data("DIA_LIMITE_PREST_CONTAS"),
        num("VL_GLOBAL_CONV"), num("VL_REPASSE_CONV"), num("VL_CONTRAPARTIDA_CONV"),
        num("VL_EMPENHADO_CONV"), num("VL_DESEMBOLSADO_CONV"), num("VL_SALDO_CONTA")]),
    "desembolso": ("siconv_desembolso", [
        txt("ID_DESEMBOLSO", "NR_CONVENIO", "NR_SIAFI"),
        data("DATA_DESEMBOLSO"), num("VL_DESEMBOLSADO")]),
    "programa": ("siconv_programa", [
        txt("ID_PROGRAMA", "COD_PROGRAMA", "NOME_PROGRAMA", "ACAO_ORCAMENTARIA", "ANO_DISPONIBILIZACAO",
            "DESC_ORGAO_SUP_PROGRAMA", "UF_PROGRAMA", "MODALIDADE_PROGRAMA", "NATUREZA_JURIDICA_PROGRAMA")]),
    "programa_proposta": ("siconv_programa_proposta", [txt("ID_PROGRAMA", "ID_PROPOSTA")]),
    "carga": ("data_carga_siconv", [
        "strptime(DATA_CARGA, '%d/%m/%Y %H:%M:%S') AS data_carga"]),
}

# Uma linha por convênio, com os dados do proponente.
VISAO = """
CREATE VIEW painel AS
SELECT c.*, p.* EXCLUDE (id_proposta)
FROM convenio c LEFT JOIN proposta p USING (id_proposta)
"""


def montar():
    nova = BASE.with_suffix(".nova")
    nova.unlink(missing_ok=True)
    with tempfile.TemporaryDirectory(dir=PASTA) as tmp, duckdb.connect(str(nova)) as con:
        for tabela, (arquivo, colunas) in TABELAS.items():
            csv = Path(tmp) / f"{arquivo}.csv"
            with zipfile.ZipFile(ZIPS / f"{arquivo}.zip") as z, z.open(csv.name) as o, open(csv, "wb") as d:
                shutil.copyfileobj(o, d, 1 << 20)
            con.execute(
                f"CREATE TABLE {tabela} AS SELECT {', '.join(colunas)} FROM read_csv(?, delim=';', "
                "header=true, all_varchar=true, quote='\"', escape='\"', nullstr='', "
                "max_line_size=20000000, parallel=false)", [str(csv)])
            os.remove(csv)
            n = con.execute(f"SELECT count(*) FROM {tabela}").fetchone()[0]
            print(f"{tabela}: {n:,} linhas", flush=True)
        con.execute(VISAO)
        print("Dados do Transferegov carregados em:", con.execute("FROM carga").fetchone()[0])
    nova.replace(BASE)
    print("Base pronta:", BASE)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--sem-baixar", action="store_true")
    a = ap.parse_args()
    ZIPS.mkdir(parents=True, exist_ok=True)
    if not a.sem_baixar:
        with ThreadPoolExecutor(3) as ex:
            list(ex.map(baixar, ARQUIVOS))
    montar()
