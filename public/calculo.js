/* Regras de cálculo da pizzaria. Sem tela e sem banco: tudo aqui é função pura.
   Dinheiro em centavos inteiros; quantidades em kg, L ou un; datas em 'AAAA-MM-DD'. */
(function (raiz) {
'use strict';
const rc = x => { x = +x || 0; return x < 0 ? -Math.floor(-x + 0.5 + 1e-7) : Math.floor(x + 0.5 + 1e-7); };

/* ---------- datas ---------- */
const p2 = n => String(n).padStart(2, '0');
const dt = d => new Date(d + 'T00:00:00Z');
const iso = x => x.toISOString().slice(0, 10);
const soma = (d, n) => { const x = dt(d); x.setUTCDate(x.getUTCDate() + n); return iso(x); };
const dias = (a, b) => Math.round((dt(b) - dt(a)) / 864e5);
const ultDia = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const mesDe = d => d.slice(0, 7);
const somaMes = (ym, n) => { let [y, m] = ym.split('-').map(Number); m += n; y += Math.floor((m - 1) / 12); m = ((m - 1) % 12 + 12) % 12 + 1; return y + '-' + p2(m); };
/* mesma data n meses depois; dia 31 cai no último dia do mês curto */
const somaMesData = (d, n) => { const ym = somaMes(mesDe(d), n), [y, m] = ym.split('-').map(Number); return ym + '-' + p2(Math.min(+d.slice(8), ultDia(y, m))); };

/* ---------- períodos: q = quinzena (1 a 15 / 16 ao fim), m = mês, a = ano ---------- */
const periodo = (t, d) => ({ t, y: +d.slice(0, 4), m: t === 'a' ? 1 : +d.slice(5, 7), h: t === 'q' && +d.slice(8) > 15 ? 2 : 1 });
function faixa(p) {
  if (p.t === 'a') return [p.y + '-01-01', p.y + '-12-31'];
  const b = p.y + '-' + p2(p.m) + '-';
  if (p.t === 'm') return [b + '01', b + ultDia(p.y, p.m)];
  return p.h === 1 ? [b + '01', b + '15'] : [b + '16', b + ultDia(p.y, p.m)];
}
function anda(p, n) {
  if (p.t === 'a') return { ...p, y: p.y + n };
  if (p.t === 'm') { const [y, m] = somaMes(p.y + '-' + p2(p.m), n).split('-').map(Number); return { ...p, y, m }; }
  const k = p.y * 24 + (p.m - 1) * 2 + (p.h - 1) + n;
  return { t: 'q', y: Math.floor(k / 24), m: Math.floor((k % 24) / 2) + 1, h: k % 2 + 1 };
}
const anoAntes = p => ({ ...p, y: p.y - 1 });
/* Período em andamento: a base de comparação é cortada no mesmo ponto, para não comparar 10 dias com 30. */
function faixaComparavel(p, base, hoje) {
  const [i, f] = faixa(p), [bi, bf] = faixa(base);
  if (hoje >= f || hoje < i) return [bi, bf, false];
  let c;
  if (p.t === 'a') { const y = base.y, m = +hoje.slice(5, 7); c = y + '-' + p2(m) + '-' + p2(Math.min(+hoje.slice(8), ultDia(y, m))); }
  else c = soma(bi, dias(i, hoje));
  return [bi, c < bf ? c : bf, true];
}

/* ---------- plano de contas gerencial ---------- */
const GRUPOS = { vendas: 'Despesas com vendas', pessoal: 'Pessoal', ocupacao: 'Ocupação e consumo', adm: 'Administrativas', outros: 'Manutenção e outras', fin: 'Despesas financeiras' };
/* grupo 'fora' não entra no resultado: compra vira custo só quando é consumida; investimento, retirada e principal são caixa */
const CATS = [
  ['insumos', 'Compra de insumos (estoque)', 'fora'],
  ['entregadores', 'Entregadores', 'vendas'], ['marketing', 'Divulgação', 'vendas'],
  ['salarios', 'Salários e férias', 'pessoal'], ['encargos', 'Encargos (FGTS, INSS)', 'pessoal'], ['prolabore', 'Pró-labore', 'pessoal'], ['beneficios', 'Benefícios (VT, alimentação)', 'pessoal'], ['diaristas', 'Diaristas e freelancers', 'pessoal'],
  ['aluguel', 'Aluguel e condomínio', 'ocupacao'], ['energia', 'Energia elétrica', 'ocupacao'], ['gas', 'Gás e lenha', 'ocupacao'], ['agua', 'Água e esgoto', 'ocupacao'], ['internet', 'Internet e telefone', 'ocupacao'],
  ['contador', 'Contabilidade', 'adm'], ['sistemas', 'Sistemas e assinaturas', 'adm'], ['licencas', 'Licenças e taxas públicas', 'adm'], ['escritorio', 'Material de escritório', 'adm'],
  ['manutencao', 'Manutenção e reparos', 'outros'], ['limpeza', 'Limpeza e higiene', 'outros'], ['outros', 'Outras despesas', 'outros'],
  ['juros', 'Juros e tarifas bancárias', 'fin'],
  ['das', 'Tributos sobre vendas pagos (DAS)', 'fora'], ['equip', 'Equipamentos e obras (investimento)', 'fora'], ['retirada', 'Retirada de lucros', 'fora'], ['emprestimo', 'Empréstimo (principal)', 'fora']
].map(([id, nome, g]) => ({ id, nome, g }));
const CAT = Object.fromEntries(CATS.map(c => [c.id, c]));

/* ---------- fichas técnicas ---------- */
const lista = o => Object.values(o);
/* consumo de insumos de uma ficha, abrindo os preparos (massa, molho) até a matéria-prima */
function abre(S, ficha, mult, out, trilha) {
  (ficha || []).forEach(l => {
    if (l.k === 'p') {
      const pr = S.preparos[l.id];
      if (!pr || !(pr.rend > 0) || (trilha || []).includes(l.id)) return;
      abre(S, pr.ficha, mult * l.q / pr.rend, out, [...(trilha || []), l.id]);
    } else if (S.insumos[l.id]) out[l.id] = (out[l.id] || 0) + l.q * mult;
  });
  return out;
}
const temCiclo = (S, id, ficha) => (ficha || []).some(l => l.k === 'p' && (l.id === id || temCiclo2(S, id, l.id, [])));
function temCiclo2(S, alvo, id, v) { if (v.includes(id)) return false; const p = S.preparos[id]; return !!p && (p.ficha || []).some(l => l.k === 'p' && (l.id === alvo || temCiclo2(S, alvo, l.id, [...v, id]))); }
const tam = (S, id) => S.cfg.tamanhos.find(t => t.id === id);
const canal = (S, id) => S.cfg.canais.find(c => c.id === id);
function consumoItem(S, it, comEmb, out) {
  const n = it.p.length, t = it.t && tam(S, it.t);
  it.p.forEach(id => { const p = S.produtos[id]; if (p) abre(S, p.ficha, it.q / n * (t ? t.fator : 1), out); });
  if (t && comEmb && t.emb && S.insumos[t.emb]) out[t.emb] = (out[t.emb] || 0) + it.q;
  return out;
}
function consumoVenda(S, itens, canalId) {
  const c = canal(S, canalId), out = {};
  (itens || []).forEach(i => consumoItem(S, i, !c || c.emb, out));
  for (const k in out) out[k] = Math.round(out[k] * 1e6) / 1e6;
  return out;
}
const custoDe = (M, bx) => { let v = 0; for (const k in bx) v += bx[k] * (M.est[k] ? M.est[k].cm : 0); return v; };
/* custo atual de um produto (centavos), com embalagem */
const custoProduto = (S, M, p, tamId) => rc(custoDe(M, consumoItem(S, { p: [p.id], t: tamId, q: 1 }, true, {})));
const custoFicha = (S, M, ficha) => custoDe(M, abre(S, ficha, 1, {}));
/* preço de uma pizza, inteira ou de dois sabores */
function precoItem(S, ids, tamId) {
  const v = ids.map(id => { const p = S.produtos[id]; return p ? (p.tipo === 'pizza' ? (p.precos || {})[tamId] || 0 : p.preco || 0) : 0; });
  return S.cfg.meio === 'media' ? rc(v.reduce((a, b) => a + b, 0) / v.length) : Math.max(...v);
}

/* ---------- valores de uma venda ---------- */
const itensV = v => v.itens.length ? v.itens.reduce((a, i) => a + rc(i.pu * i.q), 0) : (v.valor || 0);
function venda(v) {
  const it = itensV(v), desc = Math.min(v.desc || 0, it), bruta = it + (v.ent || 0), total = bruta - desc;
  const com = rc((it - desc) * (v.com || 0) / 100), tx = rc(total * (v.tx || 0) / 100);
  return { itens: it, desc, bruta, total, com, tx, liq: total - com - tx };
}

/* ---------- estoque: custo médio ponderado móvel, em ordem de data ---------- */
function processa(S) {
  const est = {}, cv = {}, perdas = [], ajustes = [], compras = [];
  for (const id in S.insumos) est[id] = { q: 0, cm: S.insumos[id].custo || 0 };
  const ev = [];
  lista(S.movs).forEach(m => ev.push([m.d + ' ' + (m.h || '08:00'), m.tipo === 'contagem' ? 3 : m.tipo === 'perda' ? 2 : 0, m]));
  lista(S.vendas).forEach(v => ev.push([v.d + ' ' + (v.h || '20:00'), 1, v]));
  ev.sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1]);
  for (const [, k, x] of ev) {
    if (k === 1) {
      let c = 0;
      for (const id in x.bx) { const e = est[id]; if (!e) continue; e.q -= x.bx[id]; c += x.bx[id] * e.cm; }
      cv[x.id] = rc(c); continue;
    }
    const e = est[x.ins]; if (!e) continue;
    if (k === 0) { const base = Math.max(e.q, 0); if (x.q > 0) e.cm = (base * e.cm + x.v) / (base + x.q); e.q += x.q; compras.push(x); }
    else if (k === 2) { e.q -= x.q; perdas.push({ d: x.d, v: rc(x.q * e.cm), m: x }); }
    else { const df = x.q - e.q; e.q = x.q; ajustes.push({ d: x.d, v: rc(-df * e.cm), dif: df, m: x }); }
  }
  for (const id in est) if (Math.abs(est[id].q) < 1e-6) est[id].q = 0;
  const vs = lista(S.vendas).sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : (a.h || '') < (b.h || '') ? -1 : 1);
  const recMes = {}, porDia = {};
  vs.forEach(v => { const x = venda(v), m = mesDe(v.d); recMes[m] = (recMes[m] || 0) + x.total; (porDia[v.d] = porDia[v.d] || []).push([v, x]); });
  return { est, cv, perdas, ajustes, compras, vs, recMes, porDia, prim: vs.length ? mesDe(vs[0].d) : null };
}

/* ---------- Simples Nacional, Anexo I (comércio) ----------
   LC 123/2006, art. 18, §§ 1º e 1º-A, e Anexo I (LC 155/2016); Anexo I de 2027 em diante conforme LC 214/2025, Anexo XVIII. */
const FAIXAS = [[18000000, 4, 0], [36000000, 7.3, 594000], [72000000, 9.5, 1386000], [180000000, 10.7, 2250000], [360000000, 14.3, 8730000], [480000000, 19, 37800000]];
function aliquota(rbt, ano) {
  let n = FAIXAS.findIndex(f => rbt <= f[0]); const acima = n < 0; if (acima) n = 5;
  let [, a, pd] = FAIXAS[n]; if (n === 5 && (ano === 2027 || ano === 2028)) a = 18.9;
  return { faixa: n + 1, nominal: a, pd, efetiva: rbt > 0 ? (rbt * a / 100 - pd) / rbt * 100 : a, acima };
}
function rbt12(S, M, ym) {
  const t = S.cfg.trib, s = (n) => { let v = 0; for (let i = 1; i <= n; i++) v += M.recMes[somaMes(ym, -i)] || 0; return v; };
  if (t.inicio) {
    const n = (+ym.slice(0, 4) - +t.inicio.slice(0, 4)) * 12 + (+ym.slice(5) - +t.inicio.slice(5, 7));
    if (n <= 0) return { v: (M.recMes[ym] || 0) * 12, como: 'primeiro mês de atividade × 12' };
    if (n < 12) return { v: rc(s(n) / n * 12), como: 'média dos ' + n + ' meses de atividade × 12' };
  }
  if (t.rbt12 > 0 && (!M.prim || M.prim > somaMes(ym, -12))) return { v: t.rbt12, como: 'valor informado em Configurações' };
  return { v: s(12), como: 'soma dos 12 meses anteriores', curto: !M.prim || M.prim > somaMes(ym, -12) };
}
/* percentual de tributo estimado sobre a receita do mês */
function pctTrib(S, M, ym) {
  const t = S.cfg.trib;
  if (t.modo === 'fixo') return t.pct || 0;
  if (t.modo === 'lancado') return 0;
  return aliquota(rbt12(S, M, ym).v, +ym.slice(0, 4)).efetiva;
}

/* Despesa mensal (aluguel, folha) é distribuída pelos dias do mês de competência; sem isso, cairia inteira numa quinzena só.
   O arredondamento é acumulado, para que as partes somem exatamente o valor lançado. */
function parteDoGasto(g, ini, fim) {
  if (!g.mensal) return g.d >= ini && g.d <= fim ? g.v : 0;
  const ym = mesDe(g.d), n = ultDia(+ym.slice(0, 4), +ym.slice(5)), a = ym + '-01', b = ym + '-' + p2(n);
  if (b < ini || a > fim) return 0;
  const x = ini > a ? dias(a, ini) : 0, y = fim < b ? dias(a, fim) + 1 : n;
  return rc(g.v * y / n) - rc(g.v * x / n);
}

/* ---------- resultado de um intervalo ---------- */
function resumo(S, M, ini, fim) {
  const r = { ini, fim, bruta: 0, itens: 0, ent: 0, desc: 0, com: 0, tx: 0, n: 0, semItens: 0, cmvVendas: 0, ajuste: 0, perdas: 0, trib: 0, cat: {}, grupo: {}, canal: {}, pag: {}, prod: {}, pizzas: 0, fora: {} };
  const porMes = {};
  M.vs.forEach(v => {
    if (v.d < ini || v.d > fim) return;
    const x = venda(v), ym = mesDe(v.d);
    r.n += v.itens.length ? 1 : (v.n || 1); r.bruta += x.bruta; r.itens += x.itens; r.ent += v.ent || 0; r.desc += x.desc; r.com += x.com; r.tx += x.tx;
    if (!v.itens.length) r.semItens += x.total;
    r.cmvVendas += M.cv[v.id] || 0; porMes[ym] = (porMes[ym] || 0) + x.total;
    r.canal[v.canal] = (r.canal[v.canal] || 0) + x.total; r.pag[v.pag] = (r.pag[v.pag] || 0) + x.total;
    v.itens.forEach(i => { if (i.t) r.pizzas += i.q; i.p.forEach(id => { const k = r.prod[id] = r.prod[id] || { q: 0, v: 0 }; k.q += i.q / i.p.length; k.v += i.pu * i.q / i.p.length; }); });
  });
  for (const m in porMes) r.trib += rc(porMes[m] * pctTrib(S, M, m) / 100);
  const dentro = x => x.d >= ini && x.d <= fim;
  M.perdas.filter(dentro).forEach(x => r.perdas += x.v);
  M.ajustes.filter(dentro).forEach(x => r.ajuste += x.v);
  lista(S.gastos).forEach(g0 => {
    const v = parteDoGasto(g0, ini, fim); if (!v) return;
    const g = { cat: g0.cat, v }, c = CAT[g.cat] || CAT.outros;
    if (c.id === 'das' && S.cfg.trib.modo === 'lancado') { r.trib += g.v; return; }
    if (c.g === 'fora') { r.fora[c.id] = (r.fora[c.id] || 0) + g.v; return; }
    r.cat[c.id] = (r.cat[c.id] || 0) + g.v; r.grupo[c.g] = (r.grupo[c.g] || 0) + g.v;
  });
  r.receita = r.bruta - r.desc;
  r.liquida = r.receita - r.trib;
  r.cmv = r.cmvVendas + r.ajuste + r.perdas;
  r.lucroBruto = r.liquida - r.cmv;
  r.grupo.vendas = (r.grupo.vendas || 0) + r.com + r.tx;
  r.despOper = ['vendas', 'pessoal', 'ocupacao', 'adm', 'outros'].reduce((a, g) => a + (r.grupo[g] || 0), 0);
  r.operacional = r.lucroBruto - r.despOper;
  r.resultado = r.operacional - (r.grupo.fin || 0);
  r.despesas = r.despOper + (r.grupo.fin || 0);
  r.ticket = r.n ? rc(r.receita / r.n) : 0;
  r.pctCmv = r.receita ? r.cmv / r.receita * 100 : 0;
  r.margem = r.receita ? r.resultado / r.receita * 100 : 0;
  /* ponto de equilíbrio: despesas fixas ÷ margem de contribuição */
  const vari = r.trib + r.cmv + r.com + r.tx + (r.cat.entregadores || 0), mc = r.receita ? (r.receita - vari) / r.receita : 0;
  r.equilibrio = mc > 0 ? rc((r.despesas - r.com - r.tx - (r.cat.entregadores || 0)) / mc) : null;
  return r;
}

/* ---------- caixa: o que entra na conta e o que sai dela ---------- */
function caixa(S, M, ini, fim) {
  const dia = {}, o = d => dia[d] = dia[d] || { e: 0, s: 0 }; let e = 0, s = 0;
  M.vs.forEach(v => { const d = soma(v.d, v.pz || 0); if (d < ini || d > fim) return; const x = venda(v).liq; e += x; o(d).e += x; });
  const cat = {};
  lista(S.gastos).forEach(g => { if (!g.pago || g.pago < ini || g.pago > fim) return; s += g.v; o(g.pago).s += g.v; cat[g.cat] = (cat[g.cat] || 0) + g.v; });
  return { e, s, dia, cat };
}
function saldoEm(S, M, d) { const c = S.cfg.caixa; if (!c || !c.d || d < c.d) return null; const x = caixa(S, M, c.d, d); return c.v + x.e - x.s; }
const aReceber = (S, M, de, ate) => M.vs.reduce((a, v) => { const d = soma(v.d, v.pz || 0); return v.d <= de && d > de && d <= ate ? a + venda(v).liq : a; }, 0);

/* parcela em centavos sem perder a sobra: as primeiras partes levam o centavo */
const parcelas = (v, n) => Array.from({ length: n }, (_, i) => Math.floor(v / n) + (i < v % n ? 1 : 0));

/* consumo médio diário por insumo nos últimos n dias e cobertura do estoque */
function cobertura(S, M, hoje, n) {
  const ini = soma(hoje, -n + 1), u = {};
  const dd = M.prim ? Math.min(n, Math.max(1, dias(M.vs[0].d, hoje) + 1)) : n;
  M.vs.forEach(v => { if (v.d >= ini && v.d <= hoje) for (const k in v.bx) u[k] = (u[k] || 0) + v.bx[k]; });
  const out = {}; for (const id in S.insumos) { const c = (u[id] || 0) / dd, q = M.est[id].q; out[id] = { dia: c, dias: c > 0 ? Math.max(0, q) / c : null }; }
  return out;
}

const Calc = { rc, soma, dias, mesDe, somaMes, somaMesData, ultDia, periodo, faixa, anda, anoAntes, faixaComparavel, GRUPOS, CATS, CAT, lista, abre, temCiclo, consumoVenda, custoProduto, custoFicha, precoItem, venda, processa, aliquota, rbt12, pctTrib, resumo, parteDoGasto, caixa, saldoEm, aReceber, parcelas, cobertura, FAIXAS };
if (typeof module !== 'undefined' && module.exports) module.exports = Calc; else raiz.Calc = Calc;
})(typeof window !== 'undefined' ? window : globalThis);
