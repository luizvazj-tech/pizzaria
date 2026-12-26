/* Cardápio-modelo e dados fictícios de demonstração. Os preços e custos são ilustrativos. */
(function (raiz) {
'use strict';
const C = typeof require !== 'undefined' && typeof module !== 'undefined' ? require('./calculo.js') : raiz.Calc;
const cfgPadrao = () => ({
  v: 2, nome: '', meio: 'maior', metaCmv: 32, caixa: { d: '', v: 0 }, trib: { modo: 'simples', rbt12: 0, inicio: '', pct: 6 },
  bairros: [], descMax: 10, entregadores: [],
  fis: { prov: 'simulado', amb: 'homologacao', cnpj: '', ie: '', uf: 'PR', cidade: '', serie: 1, prox: 1, nat: 'VENDA AO CONSUMIDOR', perfis: [{ id: 'proprio', nome: 'Pizzas e preparo próprio' }, { id: 'revenda', nome: 'Bebidas e revenda' }], resp: '', respEm: '' },
  tamanhos: [{ id: 'P', nome: 'Broto', fator: 0.5, emb: 'cxP' }, { id: 'M', nome: 'Média', fator: 0.75, emb: 'cxM' }, { id: 'G', nome: 'Grande', fator: 1, emb: 'cxG' }],
  canais: [{ id: 'salao', nome: 'Salão', com: 0, emb: false }, { id: 'balcao', nome: 'Balcão / retirada', com: 0, emb: true }, { id: 'delivery', nome: 'Delivery próprio', com: 0, emb: true }, { id: 'ifood', nome: 'iFood', com: 23, emb: true, plat: true, ac: 0 }, { id: 'food99', nome: '99Food', com: 0, emb: true, plat: true, ac: 0 }],
  pags: [{ id: 'pix', nome: 'Pix', taxa: 0, prazo: 0 }, { id: 'din', nome: 'Dinheiro', taxa: 0, prazo: 0 }, { id: 'deb', nome: 'Débito', taxa: 1.5, prazo: 1 }, { id: 'cred', nome: 'Crédito', taxa: 3.2, prazo: 30 }, { id: 'vale', nome: 'Vale-refeição', taxa: 5, prazo: 30 }, { id: 'online', nome: 'Pago no aplicativo', taxa: 3.2, prazo: 30 }]
});
/* completa configurações gravadas por versões anteriores, sem mexer no que já foi preenchido */
function completa(c) {
  const b = cfgPadrao(), r = { ...b, ...c, fis: { ...b.fis, ...c.fis }, trib: { ...b.trib, ...c.trib } };
  if (!c.v) { r.canais = r.canais.slice(); b.canais.filter(x => x.plat && !r.canais.some(y => y.id === x.id)).forEach(x => r.canais.push(x)); r.v = 2; } return r;
}
const INS = [ /* id, nome, unidade, custo em centavos por unidade, estoque mínimo */
  ['farinha', 'Farinha de trigo 00', 'kg', 620, 20], ['fermento', 'Fermento biológico seco', 'kg', 4200, 0.5], ['azeite', 'Azeite de oliva', 'L', 4600, 2], ['oleo', 'Óleo de soja', 'L', 850, 3], ['sal', 'Sal', 'kg', 300, 2], ['acucar', 'Açúcar', 'kg', 480, 2],
  ['tomate', 'Tomate pelado', 'kg', 1450, 10], ['mussarela', 'Mussarela', 'kg', 3650, 15], ['calabresa', 'Calabresa fatiada', 'kg', 2700, 5], ['frango', 'Frango desfiado', 'kg', 2600, 5], ['catupiry', 'Requeijão cremoso', 'kg', 3100, 4], ['presunto', 'Presunto', 'kg', 2500, 4], ['ovo', 'Ovo', 'un', 75, 30], ['cebola', 'Cebola', 'kg', 550, 4], ['azeitona', 'Azeitona', 'kg', 2900, 2], ['manjericao', 'Manjericão', 'kg', 6500, 0.2], ['parmesao', 'Parmesão', 'kg', 7800, 2], ['gorgonzola', 'Gorgonzola', 'kg', 6900, 1.5], ['pepperoni', 'Pepperoni', 'kg', 7200, 2], ['chocolate', 'Chocolate ao leite', 'kg', 4300, 2], ['morango', 'Morango', 'kg', 2200, 1],
  ['cxP', 'Caixa broto', 'un', 140, 30], ['cxM', 'Caixa média', 'un', 185, 40], ['cxG', 'Caixa grande', 'un', 230, 60], ['refri2', 'Refrigerante 2 L', 'un', 890, 12], ['lata', 'Refrigerante lata', 'un', 320, 24], ['agua', 'Água mineral 500 ml', 'un', 130, 12], ['cerveja', 'Cerveja long neck', 'un', 520, 24]];
const i = (id, q) => ({ k: 'i', id, q }), pr = (id, q) => ({ k: 'p', id, q });
const PREP = [['massa', 'Massa de pizza', 'kg', 8.3, [i('farinha', 5), i('fermento', 0.03), i('azeite', 0.2), i('sal', 0.12), i('acucar', 0.05)]], ['molho', 'Molho de tomate', 'kg', 4.6, [i('tomate', 5), i('azeite', 0.1), i('cebola', 0.3), i('sal', 0.03), i('manjericao', 0.03)]]];
const base = [pr('massa', 0.42), pr('molho', 0.12)];
const PROD = [
  ['mussarela_p', 'Mussarela', 'Tradicionais', [3490, 4690, 5690], [i('mussarela', 0.35), i('azeitona', 0.03)]], ['calabresa_p', 'Calabresa', 'Tradicionais', [3490, 4690, 5790], [i('mussarela', 0.2), i('calabresa', 0.22), i('cebola', 0.06), i('azeitona', 0.03)]],
  ['margherita', 'Margherita', 'Tradicionais', [3690, 4990, 5990], [i('mussarela', 0.3), i('tomate', 0.1), i('manjericao', 0.01), i('parmesao', 0.02)]], ['portuguesa', 'Portuguesa', 'Tradicionais', [3890, 5190, 6290], [i('mussarela', 0.25), i('presunto', 0.15), i('ovo', 2), i('cebola', 0.05), i('azeitona', 0.03)]],
  ['frangocat', 'Frango com requeijão', 'Tradicionais', [3890, 5290, 6390], [i('mussarela', 0.15), i('frango', 0.25), i('catupiry', 0.15)]], ['quatro', 'Quatro queijos', 'Especiais', [4390, 5890, 6990], [i('mussarela', 0.25), i('catupiry', 0.1), i('gorgonzola', 0.08), i('parmesao', 0.05)]],
  ['pepperoni_p', 'Pepperoni', 'Especiais', [4590, 5990, 7290], [i('mussarela', 0.28), i('pepperoni', 0.13)]], ['chocomor', 'Chocolate com morango', 'Doces', [3990, 5290, 6490], [i('chocolate', 0.22), i('morango', 0.2)]]];
const ITENS = [['refri2_v', 'Refrigerante 2 L', 'Bebidas', 1500, [i('refri2', 1)]], ['lata_v', 'Refrigerante lata', 'Bebidas', 700, [i('lata', 1)]], ['agua_v', 'Água mineral', 'Bebidas', 500, [i('agua', 1)]], ['cerveja_v', 'Cerveja long neck', 'Bebidas', 1200, [i('cerveja', 1)]], ['borda', 'Borda recheada', 'Adicionais', 1000, [i('catupiry', 0.12)]]];
const vazio = () => ({ cfg: cfgPadrao(), insumos: {}, preparos: {}, produtos: {}, vendas: {}, movs: {}, gastos: {}, pedidos: {}, clientes: {}, notas: {}, vinculos: {}, vcfg: {} });
function modelo() {
  const S = vazio();
  INS.forEach(([id, nome, un, custo, min]) => S.insumos[id] = { id, nome, un, custo, min });
  PREP.forEach(([id, nome, un, rend, ficha]) => S.preparos[id] = { id, nome, un, rend, ficha });
  PROD.forEach(([id, nome, cat, p, f]) => S.produtos[id] = { id, nome, cat, tipo: 'pizza', precos: { P: p[0], M: p[1], G: p[2] }, ficha: [...(cat === 'Doces' ? [pr('massa', 0.42)] : base), ...f] });
  ITENS.forEach(([id, nome, cat, preco, ficha]) => S.produtos[id] = { id, nome, cat, tipo: 'item', preco, ficha });
  return S;
}
function demo(hoje) {
  const S = modelo(); let sd = 20260101; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const pick = (a, w) => { let t = rnd() * w.reduce((x, y) => x + y, 0); for (let k = 0; k < a.length; k++) if ((t -= w[k]) < 0) return a[k]; return a[a.length - 1]; };
  let n = 0; const uid = p => p + (++n).toString(36);
  S.cfg.nome = 'Pizzaria Exemplo'; S.cfg.canais.find(c => c.id === 'food99').com = 15;
  const y0 = +hoje.slice(0, 4) - 1, ini = y0 + '-01-01'; S.cfg.caixa = { d: ini, v: 1500000 }; S.cfg.trib.rbt12 = 56000000;
  const pz = PROD.map(p => p[0]), pw = [16, 20, 13, 12, 17, 8, 9, 5], preco = d => d < y0 + '-07-01' ? 0.94 : 1, infl = d => 0.92 + 0.1 * C.dias(ini, d) / 730;
  const gasto = (d, cat, desc, v, venc, forn) => { const vc = venc || d, g = { id: uid('g'), d, venc: vc, pago: vc <= C.soma(hoje, -1) ? vc : '', v: C.rc(v), cat, desc, forn: forn || '' }; S.gastos[g.id] = g; return g; };
  const compra = (d, id, q, tipo) => { const c = S.insumos[id].custo * infl(d) * (0.97 + rnd() * 0.06), v = C.rc(q * c), m = { id: uid('m'), d, h: '09:00', tipo: tipo || 'compra', ins: id, q, v }; S.movs[m.id] = m; if (!tipo) { const g = gasto(d, 'insumos', S.insumos[id].nome, v, C.soma(d, 14), 'Distribuidora Exemplo'); g.mov = m.id; m.g = g.id; } };
  const sem = {}; INS.forEach(([id, , un, , min]) => compra(ini, id, un === 'un' ? min * 4 : min * 3, 'inicial'));
  const semana = {}, saldo = {}; INS.forEach(([id, , un, , min]) => saldo[id] = un === 'un' ? min * 4 : min * 3);
  for (let d = ini, k = 0; d <= hoje; d = C.soma(d, 1), k++) {
    const dow = new Date(d + 'T00:00:00Z').getUTCDay(), mes = +d.slice(5, 7); if (dow === 1) continue;
    if (dow === 2 || dow === 5) INS.forEach(([id, , un, , min]) => { const alvo = Math.max(min * 1.6, (semana[id] || 0) * 1.25); if (saldo[id] < alvo * 0.7) { let q = alvo - saldo[id] + min * 0.4; q = un === 'un' ? Math.ceil(q / 6) * 6 : Math.ceil(q * 2) / 2; compra(d, id, q); saldo[id] += q; } semana[id] = (semana[id] || 0) * 0.5; });
    const qt = Math.round((dow === 0 ? 23 : dow > 4 ? 30 : 15) * (1 + 0.14 * k / 730) * (mes === 12 || mes === 7 ? 1.12 : mes === 2 ? 0.9 : 1) * (0.8 + rnd() * 0.4));
    for (let j = 0; j < qt; j++) {
      const ca = pick(['salao', 'balcao', 'delivery', 'ifood', 'food99'], [26, 16, 33, 19, 6]), itens = [], add = (p, t, q) => { itens.push({ p, t, q, pu: C.rc(C.precoItem(S, p, t) * preco(d) / 10) * 10 }); };
      const t = pick(['P', 'M', 'G'], [14, 26, 60]), a = pick(pz, pw), b = pick(pz, pw); add(rnd() < 0.38 && a !== b ? [a, b] : [a], t, rnd() < 0.18 ? 2 : 1);
      if (rnd() < 0.22) add(['borda'], '', 1); if (rnd() < 0.55) add([ca === 'salao' ? pick(['lata_v', 'cerveja_v', 'agua_v'], [5, 5, 2]) : 'refri2_v'], '', ca === 'salao' ? 2 : 1);
      const pg = ca === 'ifood' || ca === 'food99' ? 'online' : pick(['pix', 'din', 'deb', 'cred', 'vale'], [36, 10, 18, 31, 5]), P = S.cfg.pags.find(x => x.id === pg), id = uid('v');
      const v = S.vendas[id] = { id, d, h: (18 + Math.floor(j / qt * 5)) + ':' + String(Math.floor(rnd() * 60)).padStart(2, '0'), canal: ca, pag: pg, itens, desc: rnd() < 0.05 ? 500 : 0, ent: ca === 'delivery' ? 700 : 0, com: S.cfg.canais.find(x => x.id === ca).com, tx: P.taxa, pz: P.prazo };
      v.bx = C.consumoVenda(S, itens, ca); for (const q in v.bx) { saldo[q] -= v.bx[q]; semana[q] = (semana[q] || 0) + v.bx[q]; }
    }
    if (rnd() < 0.12) { const id = pick(['mussarela', 'tomate', 'manjericao', 'morango'], [4, 3, 2, 2]), q = id === 'manjericao' ? 0.05 : 0.4; const m = { id: uid('m'), d, h: '23:00', tipo: 'perda', ins: id, q, mot: pick(['Venceu ou estragou', 'Erro de preparo', 'Queda'], [5, 3, 2]) }; S.movs[m.id] = m; saldo[id] -= q; }
  }
  for (let ym = ini.slice(0, 7); ym <= hoje.slice(0, 7); ym = C.somaMes(ym, 1)) {
    const D = x => ym + '-' + String(x).padStart(2, '0'), f = infl(D(1)), nx = x => C.somaMesData(D(x), 1);
    const L = [[28, 'salarios', 'Folha de pagamento', 690000 * f, nx(5)], [28, 'encargos', 'FGTS e INSS', 82000 * f, nx(20)], [28, 'prolabore', 'Pró-labore', 300000, nx(5)], [28, 'beneficios', 'Vale-transporte', 72000 * f, D(28)], [10, 'aluguel', 'Aluguel do ponto', 290000 * f, D(10)], [12, 'energia', 'Conta de energia', (118000 + rnd() * 30000) * f, D(18)], [8, 'gas', 'Gás de cozinha', (86000 + rnd() * 20000) * f, D(8)], [15, 'agua', 'Conta de água', 31000 * f, D(15)], [5, 'internet', 'Internet e telefone', 18990, D(12)], [5, 'contador', 'Honorários contábeis', 78000 * f, D(10)], [3, 'sistemas', 'Sistema de pedidos', 14900, D(5)], [20, 'marketing', 'Anúncios', 45000 + rnd() * 40000, D(20)], [26, 'entregadores', 'Diárias dos entregadores', 190000 * f, D(27)], [17, 'limpeza', 'Material de limpeza', 26000 + rnd() * 8000, D(17)], [22, 'juros', 'Tarifas bancárias', 7900, D(22)]];
    if (rnd() < 0.35) L.push([14, 'manutencao', 'Manutenção do forno', 38000 + rnd() * 60000, D(19)]);
    L.forEach(([dia, c, t, v, vc]) => { const g = gasto(D(dia), c, t, v, vc); g.mensal = ['pessoal', 'ocupacao', 'adm'].includes(C.CAT[c].g) || c === 'entregadores'; });
  }
  const eq = gasto(y0 + '-09-10', 'equip', 'Batedeira industrial', 640000); eq.forn = 'Loja Exemplo';
  S.cfg.bairros = [{ id: 'b1', nome: 'Centro', taxa: 600 }, { id: 'b2', nome: 'Jardim Exemplo', taxa: 800 }]; S.cfg.entregadores = [{ id: 'e1', nome: 'Entregador 1' }, { id: 'e2', nome: 'Entregador 2' }];
  [['novo', 'entrega', 4, 'Cliente A', 'b1', [['quatro', 'G']], 'cred'], ['novo', 'retirada', 9, 'Cliente B', '', [['calabresa_p', 'M'], ['lata_v', '']], 'pix'], ['preparo', 'entrega', 18, 'Cliente C', 'b2', [['portuguesa', 'G'], ['refri2_v', '']], 'din'], ['pronto', 'mesa', 26, '', '', [['margherita', 'G'], ['cerveja_v', '']], 'deb'], ['rota', 'entrega', 41, 'Cliente D', 'b1', [['frangocat', 'G'], ['pepperoni_p', 'G']], 'pix'], ['novo', 'parceiro', 2, 'Cliente E', '', [['mussarela_p', 'G'], ['refri2_v', '']], 'online', 'ifood', '4821'], ['preparo', 'parceiro', 14, 'Cliente F', '', [['calabresa_p', 'G']], 'online', 'food99', '9037']].forEach(([st, tipo, min, nomeC, b, its, pag, plat, cod], k) => {
    const q = new Date(Date.now() - min * 6e4), h = q.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }), br = S.cfg.bairros.find(x => x.id === b), o = { id: 'ex' + k, num: k + 1, d: hoje, h, tipo, canal: { entrega: 'delivery', retirada: 'balcao', mesa: 'salao' }[tipo] || plat, cod: cod || '', pag, itens: its.map(([p, t]) => ({ p: [p], t, q: 1, pu: C.precoItem(S, [p], t) })), desc: 0, ent: br ? br.taxa : 0, troco: pag === 'din' ? 10000 : 0, obs: k === 2 ? 'Tocar o interfone 12' : '', mesa: tipo === 'mesa' ? '7' : '', doc: '', cli: { nome: nomeC, tel: nomeC && !plat ? '4190000000' + k : '', rua: br ? 'Rua Exemplo' : '', n: br ? String(100 + k) : '', comp: '', bairro: br ? br.nome : '', cidade: '', cep: '', ref: '' }, st, hist: [['novo', q.toISOString(), '']] };
    if (k === 0) o.itens[0].o = 'Sem azeitona'; if (st === 'rota') { o.eid = 'e1'; o.enome = 'Entregador 1'; } S.pedidos[o.id] = o; if (nomeC && !plat) S.clientes['c' + o.cli.tel] = { id: 'c' + o.cli.tel, ...o.cli };
  });
  const M = C.processa(S);
  for (const ym in M.recMes) { const vc = C.somaMesData(ym + '-20', 1); if (ym < hoje.slice(0, 7)) gasto(ym + '-28', 'das', 'DAS competência ' + ym.slice(5) + '/' + ym.slice(0, 4), M.recMes[ym] * C.pctTrib(S, M, ym) / 100, vc); }
  return S;
}
const Exemplo = { completa, vazio, modelo, demo, cfgPadrao };
if (typeof module !== 'undefined' && module.exports) module.exports = Exemplo; else raiz.Exemplo = Exemplo;
})(typeof window !== 'undefined' ? window : globalThis);
