const COR = ['#1351B4', '#E66F0E'];
const nf = (v, d = 0) => v.toLocaleString('pt-BR', {minimumFractionDigits: d, maximumFractionDigits: d});
const reais = (v) => v >= 1e9 ? `R$ ${nf(v / 1e9, 1)} bi` : v >= 1e6 ? `R$ ${nf(v / 1e6, 1)} mi` : v >= 1e3 ? `R$ ${nf(v / 1e3)} mil` : `R$ ${nf(v)}`;
const dataBR = (s) => s.slice(0, 10).split('-').reverse().join('/');

dash.calc('resumo', {inputs: ['instrumentos'], title: 'Totais do recorte', description: 'Soma dos instrumentos, sem anulados, com os filtros do painel.', fn: (instrumentos) => {
  const p = dash.params(), t = {firmado: 0, desembolsado: 0, pct: 0, n: 0, n_exec: 0, a_pagar: 0, n_rej: 0, v_rej: 0};
  for (const r of instrumentos) if (r.grupo !== 'Cancelados' && (!p.de || r.pactuacao >= p.de) && (!p.ate || r.pactuacao <= p.ate) && (!p.linha || r.linha === p.linha) && (!p.uf || r.uf === p.uf) && (!p.grupo || r.grupo === p.grupo) && (!p.tipo || r.tipo === p.tipo)) {
    t.firmado += +r.firmado; t.desembolsado += +r.desembolsado; t.n++;
    if (r.grupo === 'Em execução') { t.n_exec++; t.a_pagar += Math.max(0, r.firmado - r.desembolsado); }
    if (r.grupo === 'Contas rejeitadas') { t.n_rej++; t.v_rej += +r.desembolsado; }
  }
  t.pct = t.firmado ? Math.round(100 * t.desembolsado / t.firmado) : 0;
  return [t];
}});
dash.calc('por_linha', {inputs: ['instrumentos'], title: 'PAA Leite e outras ações', description: 'Com os demais filtros do painel, sem anulados.', fn: (instrumentos) => {
  const p = dash.params(), m = {};
  for (const linha of ['PAA Leite', 'Outras ações']) m[linha] = {linha, n: 0, firmado: 0, desembolsado: 0};
  for (const r of instrumentos) if (r.grupo !== 'Cancelados' && (!p.de || r.pactuacao >= p.de) && (!p.ate || r.pactuacao <= p.ate) && (!p.uf || r.uf === p.uf) && (!p.grupo || r.grupo === p.grupo) && (!p.tipo || r.tipo === p.tipo)) {
    const t = m[r.linha]; t.n++; t.firmado += +r.firmado; t.desembolsado += +r.desembolsado;
  }
  return Object.values(m);
}});
dash.calc('geral', {inputs: ['por_linha'], title: 'Parte do PAA Leite', description: 'Peso do PAA Leite no valor firmado, com os demais filtros do painel.', fn: (por_linha) => {
  const firmado = por_linha.reduce((s, r) => s + r.firmado, 0);
  return [{firmado, pct_leite: firmado ? Math.round(100 * por_linha[0].firmado / firmado) : 0}];
}});
dash.calc('por_ano', {inputs: ['instrumentos', 'pagamentos'], title: 'Firmado e pago por ano', description: 'Firmado pelo ano da assinatura; pago pelo ano do desembolso.', fn: (instrumentos, pagamentos) => {
  const p = dash.params(), m = {}, no = new Set();
  for (let a = 2008; a <= Math.max(...instrumentos.map((r) => +r.ano)); a++) m[a] = {ano: a, firmado: 0, pago: 0};
  for (const r of instrumentos) if (r.grupo !== 'Cancelados' && (!p.de || r.pactuacao >= p.de) && (!p.ate || r.pactuacao <= p.ate) && (!p.linha || r.linha === p.linha) && (!p.uf || r.uf === p.uf) && (!p.grupo || r.grupo === p.grupo) && (!p.tipo || r.tipo === p.tipo)) { no.add(r.nr); m[r.ano].firmado += +r.firmado; }
  for (const r of pagamentos) if (no.has(r.nr)) m[r.ano].pago += +r.pago;
  return Object.values(m);
}});
dash.calc('por_uf', {inputs: ['instrumentos'], title: 'Totais por estado', description: 'Com os demais filtros do painel, sem anulados.', fn: (instrumentos) => {
  const p = dash.params(), m = {};
  for (const r of instrumentos) if (r.grupo !== 'Cancelados' && (!p.de || r.pactuacao >= p.de) && (!p.ate || r.pactuacao <= p.ate) && (!p.linha || r.linha === p.linha) && (!p.grupo || r.grupo === p.grupo) && (!p.tipo || r.tipo === p.tipo)) {
    const t = m[r.uf] ??= {uf: r.uf, firmado: 0, desembolsado: 0}; t.firmado += +r.firmado; t.desembolsado += +r.desembolsado;
  }
  return Object.values(m).sort((a, b) => b.firmado - a.firmado);
}});
dash.calc('por_grupo', {inputs: ['instrumentos'], title: 'Totais por situação', description: 'Com os demais filtros do painel, sem anulados.', fn: (instrumentos) => {
  const p = dash.params(), m = {};
  for (const r of instrumentos) if (r.grupo !== 'Cancelados' && (!p.de || r.pactuacao >= p.de) && (!p.ate || r.pactuacao <= p.ate) && (!p.linha || r.linha === p.linha) && (!p.uf || r.uf === p.uf) && (!p.tipo || r.tipo === p.tipo)) {
    const t = m[r.grupo] ??= {grupo: r.grupo, firmado: 0, desembolsado: 0}; t.firmado += +r.firmado; t.desembolsado += +r.desembolsado;
  }
  return Object.values(m).sort((a, b) => b.firmado - a.firmado);
}});
dash.calc('por_tipo', {inputs: ['instrumentos'], title: 'Totais por tipo de proponente', description: 'Com os demais filtros do painel, sem anulados.', fn: (instrumentos) => {
  const p = dash.params(), m = {};
  for (const r of instrumentos) if (r.grupo !== 'Cancelados' && (!p.de || r.pactuacao >= p.de) && (!p.ate || r.pactuacao <= p.ate) && (!p.linha || r.linha === p.linha) && (!p.uf || r.uf === p.uf) && (!p.grupo || r.grupo === p.grupo)) {
    const t = m[r.tipo] ??= {tipo: r.tipo, firmado: 0, desembolsado: 0}; t.firmado += +r.firmado; t.desembolsado += +r.desembolsado;
  }
  return Object.values(m).sort((a, b) => b.firmado - a.firmado);
}});
dash.calc('lista', {inputs: ['instrumentos'], title: 'Instrumentos do recorte', description: 'Um por linha, sem anulados, com os filtros do painel.', fn: (instrumentos) => {
  const p = dash.params();
  return instrumentos.filter((r) => r.grupo !== 'Cancelados' && (!p.de || r.pactuacao >= p.de) && (!p.ate || r.pactuacao <= p.ate) && (!p.linha || r.linha === p.linha) && (!p.uf || r.uf === p.uf) && (!p.grupo || r.grupo === p.grupo) && (!p.tipo || r.tipo === p.tipo))
    .map((r) => ({nr: r.nr, linha: r.linha, proponente: `${r.proponente} (${r.uf})`, pactuacao: r.pactuacao, codigo: r.codigo, situacao: r.situacao, fim: r.fim, firmado: +r.firmado, desembolsado: +r.desembolsado}))
    .sort((a, b) => b.firmado - a.firmado);
}});

document.querySelectorAll('.cv-c0').forEach((e) => { e.style.background = COR[0]; });
document.querySelectorAll('.cv-c1').forEach((e) => { e.style.background = COR[1]; });
document.querySelectorAll('.cv-c0l').forEach((e) => { e.style.background = COR[0]; e.style.opacity = .3; });
document.querySelectorAll('#limpar').forEach((b) => b.addEventListener('click', () => dash.resetParams()));

const valor = (nome, id, campo, fmt) => dash.draw(nome, (el) => {
  const g = dash.data(id);
  el.textContent = g.status === 'ok' && g.data?.[0] ? fmt(g.data[0][campo]) : '—';
});
const inteiro = (v) => nf(v);
valor('t-firmado', 'geral', 'firmado', reais);
valor('t-pct', 'geral', 'pct_leite', (v) => `${v}%`);
valor('k-firmado', 'resumo', 'firmado', reais);
valor('k-pago', 'resumo', 'desembolsado', reais);
valor('k-n', 'resumo', 'n', inteiro);
valor('k-exec', 'resumo', 'n_exec', inteiro);
valor('k-pend', 'resumo', 'a_pagar', reais);
valor('k-rej', 'resumo', 'n_rej', inteiro);
valor('k-rejv', 'resumo', 'v_rej', reais);
valor('dia', 'carga', 'dia', dataBR);
for (const [letra, campo] of [['p', 'propostas'], ['a', 'assinados']]) for (const acao of ['2798']) dash.draw(letra + acao, (el) => {
  const g = dash.data('acoes'), r = g.status === 'ok' && g.data.find((x) => x.acao === acao);
  el.textContent = r ? r[campo] : '—';
});
dash.draw('recorte', (el) => { const p = dash.params(), min = (x) => x && x.toLowerCase(); el.textContent = [p.uf || 'Brasil inteiro', p.linha === 'PAA Leite' ? p.linha : min(p.linha), min(p.grupo), min(p.tipo), p.de && `pactuados desde ${dataBR(p.de)}`, p.ate && `pactuados até ${dataBR(p.ate)}`].filter(Boolean).join(', '); });
dash.draw('linhas', (el) => {
  const g = dash.data('por_linha'); if (g.status !== 'ok') { el.textContent = '—'; return; }
  const total = g.data.reduce((s, r) => s + r.firmado, 0), atual = dash.params().linha;
  const foco = el.contains(document.activeElement) ? document.activeElement.dataset.v : null;
  const e = (t, x = '') => { const n = document.createElement(t); n.textContent = x; return n; };
  el.replaceChildren(...g.data.map((r) => {
    const b = e('button'), i = e('i'), u = e('u'), parte = total ? Math.round(100 * r.firmado / total) : 0;
    b.type = 'button'; b.className = 'gv-linha'; b.dataset.v = r.linha; b.setAttribute('aria-pressed', String(atual === r.linha));
    u.style.width = `${parte}%`; i.append(u);
    b.append(e('strong', r.linha), e('b', reais(r.firmado)), i, e('small', `${parte}% do valor firmado, em ${nf(r.n)} instrumento${r.n === 1 ? '' : 's'}`), e('small', `${reais(r.desembolsado)} já desembolsados`));
    b.onclick = () => dash.setParams({linha: atual === r.linha ? '' : r.linha});
    return b;
  }));
  if (foco) [...el.children].find((b) => b.dataset.v === foco)?.focus();
});

const seletor = (nome, campo, todos) => dash.draw(nome, (sel) => {
  const g = dash.data('instrumentos'), v = g.status === 'ok' ? [...new Set(g.data.filter((r) => r.grupo !== 'Cancelados').map((r) => r[campo]))].sort((a, b) => a.localeCompare(b, 'pt-BR')) : [];
  sel.replaceChildren(new Option(todos, ''), ...v.map((x) => new Option(x, x)));
  sel.value = dash.params()[campo] || '';
  sel.onchange = () => dash.setParams({[campo]: sel.value});
});
for (const campo of ['de', 'ate']) dash.draw(`f-${campo}`, (el) => {
  el.value = dash.params()[campo];
  el.onchange = () => dash.setParams({[campo]: el.value});
});
seletor('f-linha', 'linha', 'Todas as linhas');
seletor('f-uf', 'uf', 'Todos os estados');
seletor('f-grupo', 'grupo', 'Todas as situações');
seletor('f-tipo', 'tipo', 'Todos');

const aviso = (el, g) => {
  if (g.status === 'ok' && g.data?.length) return false;
  el.textContent = g.status === 'error' ? 'Não foi possível carregar estes dados.' : g.status === 'ok' ? 'Nenhum instrumento neste recorte.' : '—';
  return true;
};
const barras = (nome, id, campo) => dash.draw(nome, (el) => {
  const g = dash.data(id); if (aviso(el, g)) return;
  const max = Math.max(...g.data.map((r) => r.firmado), 1), atual = dash.params()[campo];
  const foco = el.contains(document.activeElement) ? document.activeElement.dataset.v : null;
  el.replaceChildren(...g.data.map((r) => {
    const b = document.createElement('button'), a = document.createElement('span'), t = document.createElement('span'), s = document.createElement('small');
    b.type = 'button'; b.className = 'cv-lin'; b.dataset.v = r[campo]; b.setAttribute('aria-pressed', String(atual === r[campo]));
    a.textContent = r[campo]; t.className = 'cv-trilho';
    for (const [k, o] of [['firmado', .3], ['desembolsado', 1]]) {
      const i = document.createElement('i'); i.style.cssText = `width:${Math.min(100, 100 * r[k] / max)}%;opacity:${o}`; i.style.background = COR[0]; t.append(i);
    }
    s.textContent = `${reais(r.firmado)}, ${r.firmado ? Math.round(100 * r.desembolsado / r.firmado) : 0}% pago`;
    b.append(a, t, s);
    b.onclick = () => dash.setParams({[campo]: atual === r[campo] ? '' : r[campo]});
    return b;
  }));
  if (foco) [...el.children].find((b) => b.dataset.v === foco)?.focus();
});
barras('ufs', 'por_uf', 'uf');
barras('grupos', 'por_grupo', 'grupo');
barras('tipos', 'por_tipo', 'tipo');

dash.draw('anos', (el) => {
  const g = dash.data('por_ano'); if (aviso(el, g)) return;
  el.replaceChildren();
  const L = el.clientWidth, A = 280, m = {t: 10, r: 14, b: 24, l: 8}, max = d3.max(g.data, (r) => Math.max(r.firmado, r.pago)) || 1;
  const svg = d3.select(el).append('svg').attr('width', L).attr('height', A).attr('role', 'img').attr('aria-label', 'Barras do valor firmado e do valor pago em cada ano, de 2008 em diante');
  const y = d3.scaleLinear([0, max], [A - m.b, m.t]).nice(5);
  const marcas = svg.selectAll('.eixo').data(y.ticks(5)).join('text').attr('y', (d) => y(d)).attr('dy', '.32em').text((d) => d ? reais(d).replace(',0 ', ' ') : '0');
  m.l = d3.max(marcas.nodes(), (n) => n.getComputedTextLength()) + 10;
  marcas.attr('x', m.l - 8).attr('text-anchor', 'end');
  svg.selectAll('line').data(y.ticks(5)).join('line').attr('x1', m.l).attr('x2', L - m.r).attr('y1', (d) => y(d)).attr('y2', (d) => y(d)).style('stroke', 'var(--cds-chart-grid)');
  const x = d3.scaleBand(g.data.map((r) => r.ano), [m.l, L - m.r]).paddingInner(.25).paddingOuter(.1), w = Math.max(1, (x.bandwidth() - 2) / 2), pula = Math.ceil(38 / x.step());
  const dica = d3.select(el).append('div').attr('class', 'cv-dica').attr('hidden', true);
  const mostra = (r) => {
    dica.attr('hidden', null).selectAll('div').data([String(r.ano), `Firmado: ${reais(r.firmado)}`, `Pago: ${reais(r.pago)}`]).join('div').text((t) => t);
    const lt = dica.node().offsetWidth; dica.style('top', '4px').style('left', `${Math.max(0, Math.min(L - lt, x(r.ano) + x.bandwidth() / 2 - lt / 2))}px`);
  };
  const col = svg.selectAll('g').data(g.data).join('g');
  ['firmado', 'pago'].forEach((k, i) => col.append('rect').attr('x', (r) => x(r.ano) + i * (w + 2)).attr('width', w).attr('y', (r) => y(r[k])).attr('height', (r) => A - m.b - y(r[k])).attr('rx', Math.min(2, w / 2)).style('fill', COR[i]));
  col.filter((r, i) => (g.data.length - 1 - i) % pula === 0).append('text').attr('x', (r) => x(r.ano) + x.bandwidth() / 2).attr('y', A - 6).attr('text-anchor', 'middle').text((r) => r.ano);
  col.append('rect').attr('x', (r) => x(r.ano) - x.step() * .1).attr('width', x.step()).attr('y', 0).attr('height', A).style('fill', 'transparent')
    .on('pointerenter pointerdown', (e, r) => mostra(r)).on('pointerleave', () => dica.attr('hidden', true));
});

const tabela = (nome, id, chave, cols) => dash.draw(nome, (tb) => {
  const g = dash.data(id), linhas = g.status === 'ok' ? g.data : [];
  if (!linhas.length) {
    const tr = document.createElement('tr'), td = document.createElement('td'); td.colSpan = cols.length;
    td.textContent = g.status === 'error' ? 'Não foi possível carregar estes dados.' : g.status === 'ok' ? 'Nenhum instrumento neste recorte.' : '—';
    tr.append(td); tb.replaceChildren(tr); return;
  }
  tb.replaceChildren(...linhas.map((r) => {
    const tr = document.createElement('tr'); tr.dataset.key = r[chave];
    tr.append(...cols.map(([k, f]) => { const td = document.createElement('td'), t = f ? f(r[k]) : r[k]; if (k === 'nr') { const a = document.createElement('a'); a.href = `execucao.html#${r.nr}`; a.textContent = t; td.append(a); } else td.textContent = t; if (f && f !== dataBR) td.className = 'cv-n'; return td; }));
    return tr;
  }));
});
tabela('t-lista', 'lista', 'nr', [['nr'], ['proponente'], ['linha'], ['pactuacao', dataBR], ['codigo'], ['situacao'], ['fim', dataBR], ['firmado', reais], ['desembolsado', reais]]);
