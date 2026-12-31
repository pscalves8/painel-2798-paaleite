const $ = (id) => document.getElementById(id);
const base = JSON.parse($('dados').textContent);
const COR = ['#1351B4', '#E66F0E'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const nf = (v, d = 0) => v.toLocaleString('pt-BR', {minimumFractionDigits: d, maximumFractionDigits: d});
const reais = (v) => `R$ ${nf(v, 2)}`;
const curto = (v) => v >= 1e6 ? `R$ ${nf(v / 1e6, 1).replace(',0', '')} mi` : v >= 1e3 ? `R$ ${nf(v / 1e3)} mil` : `R$ ${nf(v)}`;
const qtd = (v) => v.toLocaleString('pt-BR', {maximumFractionDigits: 2});
const dataBR = (s) => s ? s.split('-').reverse().join('/') : '—';
const mesBR = (m) => m ? `${m.slice(5)}/${m.slice(0, 4)}` : 'Sem data';
const el = (t, x, c) => { const n = document.createElement(t); if (x != null) n.textContent = x; if (c) n.className = c; return n; };
const porNr = Object.fromEntries(base.instrumentos.map((r) => [r.nr, r]));
const PASSO = 300;
const limite = {fisica: PASSO, financeira: PASSO};
const atual = {resumo: null, fisica: null, financeira: null};
let detalhe = null, pedido = 0;

const opcoes = (id, todos, lista) => {
  const antes = $(id).value;
  $(id).replaceChildren(new Option(todos, ''), ...lista.map(([v, t]) => new Option(t, v)));
  $(id).value = lista.some(([v]) => v === antes) ? antes : '';
};
const unicos = (l) => [...new Set(l)].sort((a, b) => a.localeCompare(b, 'pt-BR'));
const noPeriodo = (mes) => (!$('ano').value || mes.slice(0, 4) === $('ano').value) && (!$('mes').value || mes.slice(5) === $('mes').value);

const linhas = (tb, dados, vazio, cols) => {
  tb.replaceChildren(...(dados.length ? dados : [null]).map((r) => {
    const tr = el('tr');
    if (!r) { const td = el('td', vazio); td.colSpan = cols.length; tr.append(td); return tr; }
    tr.append(...r.map((v, i) => el('td', cols[i].f ? cols[i].f(v) : v, cols[i].c)));
    return tr;
  }));
};
const N = (f) => ({f, c: 'cv-n'}), D = {c: 'ex-desc'};
const COLS = {
  resumo: [{f: mesBR}, N(qtd), N(qtd), N(reais), N(reais), N(reais), N(reais), N(reais)],
  fisica: [{f: mesBR}, D, N(qtd), {}, N(reais)],
  financeira: [{f: mesBR}, {}, D, N(reais)],
  metas: [{}, D, N(qtd), {}, N(reais), {f: dataBR}, {f: dataBR}],
};
const rodape = (id, textos) => {
  const tr = el('tr'); tr.append(...textos.map((t, i) => el('td', t, COLS[id][i].c === 'cv-n' ? 'cv-n' : '')));
  $(id).querySelector('tfoot').replaceChildren(...(atual[id].length ? [tr] : []));
};
const soma = (l, i) => l.reduce((s, r) => s + r[i], 0);

const escolhidos = () => {
  const l = $('linha').value, u = $('uf').value, de = $('de').value, ate = $('ate').value;
  return base.instrumentos.filter((r) => (!l || r.linha === l) && (!u || r.uf === u) && (!de || r.pactuacao >= de) && (!ate || r.pactuacao <= ate));
};

const grafico = (dados) => {
  const alvo = $('g'); alvo.replaceChildren();
  if (!dados.length) { alvo.textContent = 'Nenhum movimento neste recorte.'; return; }
  const pontos = [], [a0, m0] = dados[0][0].split('-').map(Number), fim = dados.at(-1)[0], m = Object.fromEntries(dados.map((r) => [r[0], r]));
  for (let a = a0, k = m0; ; k === 12 ? (a++, k = 1) : k++) {
    const id = `${a}-${String(k).padStart(2, '0')}`; pontos.push({id, r: m[id]?.[4] ?? 0, p: m[id]?.[6] ?? 0});
    if (id >= fim) break;
  }
  const L = alvo.clientWidth, A = 280, mg = {t: 10, r: 8, b: 24};
  const max = d3.max(pontos, (d) => Math.max(d.r, d.p)) || 1, y = d3.scaleLinear([0, max], [A - mg.b, mg.t]).nice(5);
  const svg = d3.select(alvo).append('svg').attr('width', L).attr('height', A).attr('role', 'img').attr('aria-label', 'Barras do repasse da União e do pagamento a fornecedores em cada mês. Os valores estão na tabela Resumo por mês.');
  const marcas = svg.selectAll('.eixo').data(y.ticks(5)).join('text').attr('y', (d) => y(d)).attr('dy', '.32em').text((d) => d ? curto(d) : '0');
  const esq = d3.max(marcas.nodes(), (n) => n.getComputedTextLength()) + 10;
  marcas.attr('x', esq - 8).attr('text-anchor', 'end');
  svg.selectAll('line').data(y.ticks(5)).join('line').attr('x1', esq).attr('x2', L - mg.r).attr('y1', (d) => y(d)).attr('y2', (d) => y(d)).style('stroke', '#e6e6e6');
  const x = d3.scaleBand(pontos.map((d) => d.id), [esq, L - mg.r]).paddingInner(.2), w = Math.max(.6, x.bandwidth() / 2 - (x.step() > 8 ? 1 : 0));
  const col = svg.selectAll('g').data(pontos).join('g');
  ['r', 'p'].forEach((k, i) => col.append('rect').attr('x', (d) => x(d.id) + i * x.bandwidth() / 2).attr('width', w).attr('y', (d) => y(d[k])).attr('height', (d) => A - mg.b - y(d[k])).style('fill', COR[i]));
  const curtos = pontos.length <= 24, passo = Math.ceil((curtos ? 58 : 40) / (x.step() * (curtos ? 1 : 12)));
  const rot = curtos ? pontos.filter((_, i) => i % passo === 0) : pontos.filter((d) => d.id.endsWith('-01') && (+d.id.slice(0, 4)) % passo === 0);
  svg.selectAll('.rot').data(rot).join('text').attr('y', A - 6).attr('x', (d) => Math.min(L - 24, x(d.id) + (curtos ? x.bandwidth() / 2 : 0))).attr('text-anchor', curtos ? 'middle' : 'start').text((d) => curtos ? mesBR(d.id) : d.id.slice(0, 4));
  const dica = d3.select(alvo).append('div').attr('class', 'cv-dica').attr('hidden', true);
  svg.on('pointermove pointerdown', (e) => {
    const px = d3.pointer(e)[0], i = Math.max(0, Math.min(pontos.length - 1, Math.floor((px - esq) / x.step()))), d = pontos[i];
    dica.attr('hidden', null).selectAll('div').data([mesBR(d.id), `Repasse: ${reais(d.r)}`, `Pagamentos: ${reais(d.p)}`]).join('div').text((t) => t);
    const lt = dica.node().offsetWidth; dica.style('top', '4px').style('left', `${Math.max(0, Math.min(L - lt, x(d.id) - lt / 2))}px`);
  }).on('pointerleave', () => dica.attr('hidden', true));
};

const desenharResumo = (lista) => {
  const nrs = new Set($('nr').value ? [$('nr').value] : lista.map((r) => r.nr)), m = {};
  for (const r of base.resumo) if (nrs.has(r[0]) && noPeriodo(r[1])) {
    const t = m[r[1]] ??= [r[1], 0, 0, 0, 0, 0, 0, 0];
    for (let i = 2; i < 9; i++) t[i - 1] += r[i];
  }
  const d = atual.resumo = Object.values(m).sort((a, b) => (a[0] || '9') < (b[0] || '9') ? -1 : 1);
  linhas($('resumo').querySelector('tbody'), d, 'Nenhum movimento neste recorte.', COLS.resumo);
  rodape('resumo', ['Total', ...[1, 2].map((i) => qtd(soma(d, i))), ...[3, 4, 5, 6, 7].map((i) => reais(soma(d, i)))]);
  $('g-sub').textContent = $('nr').value ? `Instrumento ${$('nr').value}.` : `Soma de ${nf(lista.length)} instrumento${lista.length === 1 ? '' : 's'}.`;
  // O gráfico começa na primeira assinatura: datas anteriores são erro de digitação na fonte e ficam só nas tabelas.
  const inicio = lista.filter((r) => nrs.has(r.nr)).map((r) => r.pactuacao.slice(0, 7)).sort()[0];
  atual.grafico = d.filter((r) => r[0] && r[0] >= inicio);
  grafico(atual.grafico);
};

const desenharDetalhe = () => {
  const r = porNr[$('nr').value], ok = r && detalhe;
  for (const id of ['ficha', 'metas', 'fisica', 'financeira']) $(id).hidden = !ok;
  $('convite').hidden = Boolean(r);
  if (!ok) return;
  const dl = el('dl', null, 'ex-ficha');
  for (const [k, v] of [['Linha', r.linha], ['Data de pactuação', dataBR(r.pactuacao)], ['Fim da vigência', dataBR(r.fim)], ['Situação', r.situacao], ['Repasse firmado', reais(+r.firmado)], ['Já desembolsado pela União', reais(+r.desembolsado)]]) {
    const d = el('div'); d.append(el('dt', k), el('dd', v)); dl.append(d);
  }
  $('ficha').replaceChildren(el('h2', `Instrumento ${r.nr}`), el('p', `${r.proponente} (${r.uf})`), dl);
  if (r.objeto) { const o = el('details'); o.append(el('summary', 'Objeto do instrumento'), el('p', r.objeto)); $('ficha').append(o); }
  if (!detalhe.f.length) $('ficha').append(el('p', 'O Transferegov não traz documentos fiscais nem pagamentos detalhados deste instrumento. Aparecem só as metas previstas e, quando houver, os repasses da União.', 'ex-alerta'));
  linhas($('metas').querySelector('tbody'), detalhe.m, 'Nenhuma meta registrada.', COLS.metas);
  opcoes('movimento', 'Todos os movimentos', unicos(detalhe.g.map((x) => x[1])).map((x) => [x, x]));
  desenharTabelas();
};
const desenharTabelas = () => {
  const mv = $('movimento').value;
  atual.fisica = detalhe.f.filter((x) => noPeriodo(x[0]));
  atual.financeira = detalhe.g.filter((x) => noPeriodo(x[0]) && (!mv || x[1] === mv));
  for (const id of ['fisica', 'financeira']) {
    const d = atual[id], b = document.querySelector(`[data-mais=${id}]`);
    linhas($(id).querySelector('tbody'), d.slice(0, limite[id]), 'Nenhum registro neste período.', COLS[id]);
    b.hidden = d.length <= limite[id]; b.textContent = `Mostrar mais (${nf(Math.min(limite[id], d.length))} de ${nf(d.length)})`;
  }
  rodape('fisica', ['Total', '', '', '', reais(soma(atual.fisica, 4))]);
  const ent = atual.financeira.filter((x) => !x[1].startsWith('Pagamento')), sai = atual.financeira.filter((x) => x[1].startsWith('Pagamento'));
  rodape('financeira', ['Total', '', ent.length && sai.length ? `Entradas: ${reais(soma(ent, 3))}` : '', sai.length ? `${ent.length ? 'Pagamentos: ' : ''}${reais(soma(sai, 3))}` : reais(soma(ent, 3))]);
};

const carregar = async () => {
  const nr = $('nr').value, meu = ++pedido;
  detalhe = null; limite.fisica = limite.financeira = PASSO; desenharDetalhe();
  history.replaceState(null, '', nr ? `#${nr}` : location.pathname + location.search);
  if (!nr) return;
  try {
    const r = await fetch(`dados/execucao/${encodeURIComponent(nr)}.json`);
    if (!r.ok) throw new Error(r.status);
    const d = await r.json();
    if (meu !== pedido) return;
    detalhe = d; desenharDetalhe();
  } catch (e) {
    if (meu !== pedido) return;
    $('ficha').hidden = false; $('ficha').replaceChildren(el('p', 'Não foi possível carregar este instrumento. Recarregue a página para tentar de novo.', 'ex-alerta'));
  }
};
const atualizar = () => {
  const antes = $('nr').value, lista = escolhidos();
  opcoes('nr', lista.length ? `Todos (${nf(lista.length)})` : 'Nenhum instrumento neste recorte', lista.map((r) => [r.nr, `${r.nr}, ${r.uf}, ${dataBR(r.pactuacao)}, ${r.proponente}`]));
  desenharResumo(lista);
  if ($('nr').value !== antes) carregar(); else if (detalhe) desenharTabelas();
};

// CSV com ponto e vírgula e vírgula decimal, que o Excel em português abre direto.
const baixar = (id) => {
  const cel = (v) => { const s = typeof v === 'number' ? String(Math.round(v * 100) / 100).replace('.', ',') : /^[=+@-]/.test(v) ? `'${v}` : v ?? ''; return `"${s.replace(/"/g, '""')}"`; };
  const cab = [...$(id).querySelectorAll('thead th')].map((t) => t.textContent), nr = $('nr').value;
  const txt = [(nr ? ['Instrumento', ...cab] : cab), ...atual[id].map((r) => { const l = [mesBR(r[0]), ...r.slice(1)]; return nr ? [nr, ...l] : l; })].map((l) => l.map(cel).join(';')).join('\r\n');
  const a = el('a'); a.href = URL.createObjectURL(new Blob(['\ufeff', txt], {type: 'text/csv'})); a.download = `execucao_${id}_${nr || 'todos'}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};

const iniciar = () => {
  $('dia').textContent = dataBR(base.dia);
  document.querySelectorAll('.cv-c0').forEach((e) => { e.style.background = COR[0]; });
  document.querySelectorAll('.cv-c1').forEach((e) => { e.style.background = COR[1]; });
  opcoes('linha', 'Todas as linhas', unicos(base.instrumentos.map((r) => r.linha)).map((x) => [x, x]));
  opcoes('uf', 'Todos os estados', unicos(base.instrumentos.map((r) => r.uf)).map((x) => [x, x]));
  opcoes('ano', 'Todos', unicos(base.resumo.filter((r) => r[1]).map((r) => r[1].slice(0, 4))).reverse().map((x) => [x, x]));
  opcoes('mes', 'Todos', MESES.map((m, i) => [String(i + 1).padStart(2, '0'), m]));
  for (const id of ['linha', 'uf', 'de', 'ate', 'ano', 'mes']) $(id).addEventListener('change', atualizar);
  $('nr').addEventListener('change', () => { desenharResumo(escolhidos()); carregar(); });
  $('movimento').addEventListener('change', desenharTabelas);
  $('limpar').addEventListener('click', () => { for (const id of ['linha', 'uf', 'de', 'ate', 'ano', 'mes', 'nr']) $(id).value = ''; atualizar(); carregar(); });
  document.querySelectorAll('[data-mais]').forEach((b) => b.addEventListener('click', () => { limite[b.dataset.mais] += 1000; desenharTabelas(); }));
  document.querySelectorAll('[data-baixa]').forEach((b) => b.addEventListener('click', () => baixar(b.dataset.baixa)));
  const doEndereco = () => { const h = decodeURIComponent(location.hash.slice(1)); if (porNr[h] && h !== $('nr').value) { for (const id of ['linha', 'uf', 'de', 'ate']) $(id).value = ''; atualizar(); $('nr').value = h; desenharResumo(escolhidos()); carregar(); } };
  addEventListener('hashchange', doEndereco);
  let espera, larg = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== larg) { larg = innerWidth; clearTimeout(espera); espera = setTimeout(() => grafico(atual.grafico), 150); } });
  atualizar(); doEndereco();
};
iniciar();
