/* Regras do pedido, usadas pela tela e pelo servidor. Funções puras: recebem os dados e devolvem o que gravar. */
(function (raiz) {
'use strict';
const C = typeof module !== 'undefined' && module.exports ? require('./calculo.js') : raiz.Calc;
const ST = { novo: 'Novo', preparo: 'Em preparo', pronto: 'Pronto', rota: 'Em entrega', entregue: 'Concluído', cancelado: 'Cancelado' };
const TIPOS = { entrega: 'Entrega', retirada: 'Retirada', mesa: 'Mesa', parceiro: 'Entrega da plataforma' };
const CANAL = { entrega: 'delivery', retirada: 'balcao', mesa: 'salao', parceiro: 'ifood' };
const aberto = o => o.st !== 'entregue' && o.st !== 'cancelado';
const falha = m => { const e = new Error(m); e.regra = true; throw e; };
const txt = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
const inteiro = (v, max) => { v = Math.round(+v); return v > 0 ? Math.min(v, max) : 0; };
const digitos = s => String(s || '').replace(/\D/g, '');

const prox = o => o.st === 'novo' ? 'preparo' : o.st === 'preparo' ? 'pronto' : o.st === 'pronto' ? (o.tipo === 'entrega' ? 'rota' : 'entregue') : o.st === 'rota' ? 'entregue' : '';
const volta = o => ({ preparo: 'novo', pronto: 'preparo', rota: 'pronto' })[o.st] || '';
const valores = o => C.venda({ itens: o.itens || [], desc: o.desc, ent: o.ent });

/* CPF e CNPJ pelos dígitos verificadores; o CNPJ aceita letras nas 12 primeiras posições (formato alfanumérico) */
function cpfOk(s) { s = digitos(s); if (s.length !== 11 || /^(\d)\1+$/.test(s)) return false; for (let n = 9; n < 11; n++) { let t = 0; for (let k = 0; k < n; k++) t += s[k] * (n + 1 - k); if (t * 10 % 11 % 10 !== +s[n]) return false; } return true; }
function cnpjOk(s) { s = String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, ''); if (!/^[0-9A-Z]{12}\d\d$/.test(s) || /^(.)\1+$/.test(s)) return false; for (let n = 12; n < 14; n++) { let t = 0; for (let k = n - 1, p = 2; k >= 0; k--, p = p === 9 ? 2 : p + 1) t += (s.charCodeAt(k) - 48) * p; const r = t % 11; if ((r < 2 ? 0 : 11 - r) !== +s[n]) return false; } return true; }

/* preço no canal: plataformas costumam ter cardápio com acréscimo */
const precoCanal = (S, p, t, canalId) => { const c = S.cfg.canais.find(x => x.id === canalId) || {}, v = C.precoItem(S, p, t); return c.ac ? C.rc(v * (1 + c.ac / 100) / 10) * 10 : v; };
/* Itens com preço do cardápio. Item que já estava no pedido mantém o preço combinado; '?' é produto de plataforma ainda sem par no cardápio. */
function itens(S, l, antigos, canalId) {
  if (!Array.isArray(l) || l.length > 60) falha('Pedido com itens inválidos.');
  return l.map(i => {
    const p = (Array.isArray(i.p) ? i.p : []).map(String), q = inteiro(i.q, 500), t = i.t ? String(i.t) : '';
    if (!p.length || p.length > 2 || !q) falha('Pedido com itens inválidos.');
    const v = (antigos || []).find(a => a.t === t && a.p.join() === p.join() && (a.nm || '') === (i.nm || ''));
    p.forEach(id => { const x = S.produtos[id]; if (!x) { if (!v) falha('Um produto deste pedido saiu do cardápio.'); return; } if ((x.tipo === 'pizza') !== !!t) falha('Pedido com itens inválidos.'); if (x.off && !v) falha(x.nome + ' está fora do cardápio.'); });
    if (t && !S.cfg.tamanhos.some(x => x.id === t)) falha('Tamanho de pizza inexistente.');
    const r = { p, t, q, pu: v ? v.pu : precoCanal(S, p, t, canalId) }; if (v && v.nm) r.nm = v.nm; if (i.o) r.o = txt(i.o, 120); return r;
  });
}
/* Monta o registro do pedido a partir do que foi digitado. ctx: { d, h, num, id, limite } */
function monta(S, x, ant, ctx) {
  if (ant && !aberto(ant)) falha('Este pedido já foi encerrado.');
  const tipo = TIPOS[x.tipo] ? x.tipo : 'entrega', canal = S.cfg.canais.find(c => c.id === x.canal) || S.cfg.canais.find(c => c.id === CANAL[tipo]) || S.cfg.canais[0], pag = S.cfg.pags.find(p => p.id === x.pag) || S.cfg.pags[0], c = x.cli || {};
  const o = { id: ctx.id, num: ctx.num, d: ctx.d, h: ctx.h, tipo, canal: canal.id, pag: pag.id, itens: itens(S, x.itens, ant && ant.itens, canal.id), desc: inteiro(x.desc, 1e8), ent: tipo === 'entrega' ? inteiro(x.ent, 1e6) : 0, troco: pag.id === 'din' ? inteiro(x.troco, 1e8) : 0, obs: txt(x.obs, 300), mesa: tipo === 'mesa' ? txt(x.mesa, 20) : '', doc: txt(x.doc, 20), cod: canal.plat ? txt(x.cod, 20) : '',
    cli: { nome: txt(c.nome, 80), tel: digitos(c.tel).slice(0, 13), rua: txt(c.rua, 100), n: txt(c.n, 12), comp: txt(c.comp, 60), bairro: txt(c.bairro, 60), cidade: txt(c.cidade, 60), cep: digitos(c.cep).slice(0, 8), ref: txt(c.ref, 100) }, st: ant ? ant.st : 'novo', hist: ant ? ant.hist : [['novo', ctx.quando, ctx.quem || '']] };
  if (tipo !== 'entrega') ['rua', 'n', 'comp', 'bairro', 'cidade', 'cep', 'ref'].forEach(k => o.cli[k] = '');
  if (ant && ant.cli.fone) o.cli.fone = ant.cli.fone;
  if (ant) { ['eid', 'enome', 'ext', 'prev'].forEach(k => { if (ant[k]) o[k] = ant[k]; }); if (ant.st === 'rota' && tipo !== 'entrega') falha('O pedido já saiu para entrega.'); if (ant.st !== 'novo' && JSON.stringify(ant.itens) !== JSON.stringify(o.itens)) o.alt = ctx.h; else if (ant.alt) o.alt = ant.alt; }
  if (!o.itens.length) falha('Adicione pelo menos um produto.');
  if (tipo === 'entrega' && (!o.cli.rua || !o.cli.bairro)) falha('Informe rua e bairro da entrega.');
  if (tipo === 'entrega' && !o.cli.nome) falha('Informe o nome do cliente.');
  if (o.doc && !cpfOk(o.doc) && !cnpjOk(o.doc)) falha('O CPF ou CNPJ informado não confere.');
  const v = valores(o); if (o.desc > v.itens) falha('O desconto é maior que o pedido.');
  if (ctx.limite != null && o.desc !== (ant ? ant.desc : 0) && o.desc > C.rc(v.itens * ctx.limite / 100)) falha('Desconto acima de ' + ctx.limite + '%: peça ao gerente.');
  if (o.troco && o.troco < v.total) falha('O troco é para um valor menor que o total.');
  return o;
}
const idVenda = o => 'pd' + o.id;
/* Muda a etapa. Devolve { salva:[[tipo,reg]], apaga:[[tipo,id]] }. Concluir cria a venda, sempre com o mesmo id: repetir não duplica. */
function avanca(S, o, para, x) {
  x = x || {}; if (!o) falha('Pedido não encontrado.'); if (o.st === para) return { salva: [], apaga: [] };
  const n = { ...o, st: para, hist: [...(o.hist || []), [para, x.quando, x.quem || '']].slice(-20) }, out = { salva: [['pedidos', n]], apaga: [] };
  if (para === 'cancelado') {
    if (o.st === 'cancelado') falha('O pedido já está cancelado.');
    n.mot = txt(x.mot, 120); if (o.ext && !x.plat) falha('Cancele este pedido no aplicativo da plataforma. Ele sai daqui quando o cancelamento chegar.'); if (o.st === 'entregue') out.apaga.push(['vendas', idVenda(o)]);
    if (x.perda && o.st !== 'novo') { const bx = o.st === 'entregue' && S.vendas[idVenda(o)] ? S.vendas[idVenda(o)].bx : C.consumoVenda(S, o.itens, o.canal); Object.keys(bx).filter(k => bx[k] > 0).forEach((ins, k) => out.salva.push(['movs', { id: 'pc' + o.id + '_' + k, d: x.d, h: x.h, tipo: 'perda', ins, q: bx[ins], mot: 'Pedido cancelado' }])); }
    return out;
  }
  if (para !== prox(o) && para !== volta(o)) falha('O pedido já mudou de etapa. Atualize e confira.');
  if (para === 'rota') { n.eid = txt(x.eid, 60); n.enome = txt(x.enome, 60); if (!n.eid) falha('Escolha o entregador.'); }
  if (o.st === 'rota' && para === 'pronto') { delete n.eid; delete n.enome; }
  if (para === 'entregue') {
    const c = S.cfg.canais.find(k => k.id === o.canal) || {}, p = S.cfg.pags.find(k => k.id === o.pag) || {}, it = o.itens.map(({ p, t, q, pu, nm }) => nm ? { p, t, q, pu, nm } : { p, t, q, pu });
    out.salva.push(['vendas', { id: idVenda(o), d: o.d, h: o.h, canal: o.canal, pag: o.pag, itens: it, desc: o.desc, ent: o.ent, com: c.com || 0, tx: p.taxa || 0, pz: p.prazo || 0, bx: C.consumoVenda(S, it, o.canal), ped: o.id }]);
  }
  return out;
}
const proxNum = (S, d) => C.lista(S.pedidos).reduce((a, o) => o.d === d && o.num > a ? o.num : a, 0) + 1;
/* cliente é reconhecido pelo telefone */
const idCli = tel => 'c' + digitos(tel);
function cliente(S, o) { if (digitos(o.cli.tel).length < 8 || o.ext) return null; const id = idCli(o.cli.tel), a = S.clientes[id] || {}, r = { ...a, id }; for (const k in o.cli) if (o.cli[k]) r[k] = o.cli[k]; if (o.doc) r.doc = o.doc; const lim = ({ id, ...x }) => JSON.stringify(Object.entries(x).sort()); return lim(r) === lim(a) ? null : r; }

/* quem pode fazer cada mudança de etapa quando há usuários */
function podeMudar(papel, o, para, uid) {
  if (papel === 'dono' || papel === 'gerente') return true;
  if (papel === 'atendente') return !(para === 'cancelado' && o.st === 'entregue');
  if (papel === 'cozinha') return ['novo>preparo', 'preparo>pronto', 'preparo>novo', 'pronto>preparo'].includes(o.st + '>' + para);
  if (papel === 'entregador') return o.tipo === 'entrega' && (o.st + '>' + para === 'pronto>rota' || (o.st === 'rota' && o.eid === uid && (para === 'entregue' || para === 'pronto')));
  return false;
}
/* O que não tiver o formato esperado (arquivo adulterado) é recusado: ids, datas e números vão direto para a tela. */
const data = d => /^\d{4}-\d\d-\d\d$/.test(d), nums = (o, l) => l.every(k => o[k] == null || o[k] === '' || (typeof o[k] === 'number' && isFinite(o[k]))), idOk = id => /^[\w-]{1,60}$/.test(id), hora = h => h == null || /^\d\d:\d\d$/.test(h);
const itOk = l => Array.isArray(l) && l.every(i => i && Array.isArray(i.p) && nums(i, ['q', 'pu']) && (!i.t || idOk(i.t))), fichaOk = f => f == null || (Array.isArray(f) && f.every(l => l && nums(l, ['q']))), mapaN = o => o == null || (typeof o === 'object' && Object.values(o).every(v => typeof v === 'number' && isFinite(v)));
function valido(t, id, r) {
  if (!idOk(id) || !r || typeof r !== 'object') return false;
  if (t === 'cfg') return ['tamanhos', 'canais', 'pags', 'bairros', 'entregadores'].every(k => r[k] == null || (Array.isArray(r[k]) && r[k].every(x => x && idOk(x.id) && nums(x, ['fator', 'com', 'ac', 'taxa', 'prazo'])))) && (!r.fis || !r.fis.perfis || (Array.isArray(r.fis.perfis) && r.fis.perfis.every(x => x && idOk(x.id)))) && (!r.caixa || !r.caixa.d || data(r.caixa.d)) && (!r.trib || !r.trib.inicio || /^\d{4}-\d\d$/.test(r.trib.inicio));
  if (t === 'vendas') return data(r.d) && hora(r.h) && itOk(r.itens) && nums(r, ['desc', 'ent', 'com', 'tx', 'pz', 'valor', 'n']) && mapaN(r.bx);
  if (t === 'movs') return data(r.d) && hora(r.h) && ['compra', 'inicial', 'perda', 'contagem'].includes(r.tipo) && idOk(r.ins) && nums(r, ['q', 'v']) && (!r.g || idOk(r.g));
  if (t === 'gastos') return data(r.d) && data(r.venc) && (!r.pago || data(r.pago)) && nums(r, ['v']) && !!C.CAT[r.cat] && (!r.mov || idOk(r.mov));
  if (t === 'pedidos') return data(r.d) && hora(r.h) && hora(r.alt) && !!ST[r.st] && !!TIPOS[r.tipo] && !!r.cli && itOk(r.itens) && nums(r, ['num', 'desc', 'ent', 'troco']);
  if (t === 'produtos') return fichaOk(r.ficha) && nums(r, ['preco']) && mapaN(r.precos);
  if (t === 'preparos') return fichaOk(r.ficha) && nums(r, ['rend']);
  if (t === 'insumos') return nums(r, ['custo', 'min']);
  if (t === 'notas') return data(r.d) && nums(r, ['valor']);
  return true;
}
const TIPOS_REG = ['insumos', 'preparos', 'produtos', 'vendas', 'movs', 'gastos', 'pedidos', 'clientes', 'notas', 'vinculos', 'vcfg'];
const P = { valido, TIPOS_REG, precoCanal, ST, TIPOS, CANAL, aberto, prox, volta, valores, monta, itens, avanca, proxNum, cliente, idCli, idVenda, podeMudar, cpfOk, cnpjOk, digitos, txt };
if (typeof module !== 'undefined' && module.exports) module.exports = P; else raiz.Pedidos = P;
})(typeof window !== 'undefined' ? window : globalThis);
