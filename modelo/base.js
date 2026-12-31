// Funções que o painel usa para ler dados, calcular, filtrar e desenhar.
const dash = (() => {
  const dados = JSON.parse(document.getElementById('dados').textContent);
  const calculos = {}, desenhos = [], padrao = {uf: '', grupo: '', tipo: '', linha: '', de: '', ate: ''};
  let filtros = {...padrao}, memoria = {}, pronto = false;
  const linhas = (id) => calculos[id] ? (memoria[id] ??= calculos[id].fn(...calculos[id].inputs.map(linhas))) : dados[id];
  const desenhar = () => {
    if (!pronto) return;
    memoria = {};
    for (const [nome, fn] of desenhos) document.querySelectorAll(`[data-draw="${nome}"]`).forEach((el) => {
      try { fn(el); } catch (e) { console.error(nome, e); el.textContent = 'Não foi possível mostrar estes dados.'; }
    });
  };
  let espera, largura = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== largura) { largura = innerWidth; clearTimeout(espera); espera = setTimeout(desenhar, 150); } });
  addEventListener('DOMContentLoaded', () => { pronto = true; desenhar(); });
  return {
    params: () => filtros,
    setParams: (p) => { filtros = {...filtros, ...p}; desenhar(); },
    resetParams: () => { filtros = {...padrao}; desenhar(); },
    calc: (id, def) => { calculos[id] = def; },
    data: (id) => ({status: 'ok', data: linhas(id)}),
    draw: (nome, fn) => { desenhos.push([nome, fn]); },
  };
})();
