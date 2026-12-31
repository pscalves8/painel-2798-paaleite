# Painel de convênios da ação 2798

Painel dos convênios ligados à ação orçamentária 2798 (Aquisição e Distribuição de Alimentos da Agricultura Familiar para Promoção da Segurança Alimentar e Nutricional), com dados abertos do [Transferegov](https://api-publica.transferegov.gestao.gov.br/downloads).

É uma análise própria. Não é um site oficial do governo federal.

## Colocar no ar

1. Em **Settings > Pages**, no campo **Source**, escolha **GitHub Actions**.
2. Em **Actions > Publicar painel**, clique em **Run workflow**.
3. O endereço aparece ao final da execução e também em **Settings > Pages**.

## Atualização

A rotina roda toda segunda-feira, por volta das 6h17 em Brasília. Ela baixa os arquivos do Transferegov, refaz os cálculos, guarda os dados em `dados_painel/` e republica a página. Para atualizar na hora, use **Run workflow**.

Se o download falhar ou a base vier incompleta, a execução aparece com erro em **Actions** e o site continua com os dados anteriores.

Para mudar o dia ou a hora, edite a linha `cron` em `.github/workflows/publicar.yml` (horário UTC, três horas à frente de Brasília).

## Rodar no computador

```bash
pip install -r requirements.txt
python coleta.py            # baixa os dados (cerca de 250 MB)
python exportar_painel.py   # calcula os CSVs do painel
python execucao.py          # baixa e resume a execução mensal (cerca de 1,3 GB)
python montar_site.py       # gera a pasta site/
```

Depois, rode `python -m http.server -d site` e abra `http://localhost:8000`.

## O que os números incluem

- Só convênios e instrumentos semelhantes registrados no Transferegov. Pagamentos do PAA por termo de adesão e repasses à Conab ficam de fora, então os valores não são a despesa total da ação.
- O PAA Leite é separado pelo texto: entram nele os instrumentos que citam leite no nome do programa ou no objeto. Os demais ficam em "Outras ações".
- Alguns programas juntam duas ações no mesmo código (`20GD2798` e `27988948`). O valor deles entra inteiro.
- A data de pactuação é a data de assinatura do instrumento.
- O Transferegov não publica execução física mensal. A página **Execução mensal** usa as quantidades dos itens dos documentos fiscais, no mês de emissão. O mesmo leite pode aparecer no pagamento ao produtor e no pagamento ao laticínio, então a soma dos litros não é o total entregue.
- CPF e nome de pessoa física que vendeu ao programa são retirados das descrições.
- Os valores não são corrigidos pela inflação.

O gráfico usa a biblioteca [D3](https://d3js.org), com licença em `modelo/d3-LICENSE.txt`.
