/* Converte pedidos de plataformas (iFood, 99Food) para o formato daqui. Função pura, usada pelo servidor e pelo botão de simular. */
(function (raiz) {
'use strict';
const no = typeof module !== 'undefined' && module.exports, C = no ? require('./calculo.js') : raiz.Calc, P = no ? require('./pedidos.js') : raiz.Pedidos;
const cent = v => C.rc((+v || 0) * 100);
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const chave = nm => 'v' + Array.from(norm(nm)).reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36);
/* Acha o produto: primeiro o vínculo salvo, depois o código externo, depois o nome igual (com o tamanho no texto). */
function acha(S, nm, cod) {
  const v = S.vinculos[chave(nm)]; if (v && S.produtos[v.p]) return { p: [v.p], t: v.t || '' };
  const [pc, tc] = String(cod || '').split(':'), x = S.produtos[pc]; if (x && (x.tipo !== 'pizza' || S.cfg.tamanhos.some(t => t.id === tc))) return { p: [pc], t: x.tipo === 'pizza' ? tc : '' };
  let n = ' ' + norm(nm) + ' ', t = ''; S.cfg.tamanhos.forEach(z => { const k = ' ' + norm(z.nome) + ' '; if (!t && n.includes(k)) { t = z.id; n = n.replace(k, ' '); } }); n = n.replace(/ pizza (de |sabor )?/, ' ').trim();
  const y = C.lista(S.produtos).find(q => norm(q.nome) === n && (q.tipo !== 'pizza' || t)); return y ? { p: [y.id], t: y.tipo === 'pizza' ? t : '' } : null;
}
function itemDe(S, nm, cod, q, totalCent, obs) { q = Math.max(1, Math.round(q)); const a = acha(S, nm, cod), r = { p: a ? a.p : ['?'], t: a ? a.t : '', q, pu: Math.floor(totalCent / q), nm: P.txt(nm, 120) }; if (obs) r.o = P.txt(obs, 120); return r; }
/* Pedido do iFood (GET /order/v1.0/orders/{id}). x: { d, h, num, quando } */
function ifood(S, j, x) {
  const e = j.delivery || {}, a = e.deliveryAddress || {}, c = j.customer || {}, t = j.total || {}, pg = j.payments || {}, proprio = j.orderType === 'DELIVERY' && e.deliveredBy === 'MERCHANT', it = [];
  (j.items || []).forEach(i => {
    const op = (i.options || []).map(o => (o.quantity > 1 ? o.quantity + '× ' : '') + o.name).join(', ');
    it.push(itemDe(S, i.name, i.externalCode, i.quantity, cent(i.totalPrice != null ? i.totalPrice : (i.unitPrice || 0) * (i.quantity || 1)), [op, i.observations].filter(Boolean).join('. ')));
  });
  /* desconto bancado pela plataforma é repassado à loja; só o bancado pela loja reduz a venda */
  let desc = 0; (t.benefits || j.benefits || []).forEach(b => (Array.isArray(b.sponsorshipValues) ? b.sponsorshipValues : []).forEach(s => { if (s.name !== 'IFOOD') desc += cent(s.value); }));
  const soma = it.reduce((s, i) => s + i.pu * i.q, 0), m = (pg.methods || [])[0] || {}, naEntrega = !(pg.prepaid > 0) && m.method, pag = naEntrega ? ({ CASH: 'din', CREDIT: 'cred', DEBIT: 'deb', PIX: 'pix', MEAL_VOUCHER: 'vale', FOOD_VOUCHER: 'vale' })[m.method] || 'cred' : 'online', tem = S.cfg.pags.some(p => p.id === pag);
  return { id: 'if' + String(j.id).replace(/[^\w-]/g, '').slice(0, 50), ext: String(j.id).slice(0, 60), num: x.num, d: x.d, h: x.h, tipo: proprio ? 'entrega' : j.orderType === 'DELIVERY' ? 'parceiro' : j.orderType === 'DINE_IN' ? 'mesa' : 'retirada', canal: 'ifood', cod: P.txt(j.displayId, 20), pag: tem ? pag : S.cfg.pags[0].id, itens: it, desc: Math.min(desc, soma), ent: proprio ? cent(t.deliveryFee) : 0, troco: m.cash && m.cash.changeFor ? cent(m.cash.changeFor) : 0, obs: P.txt([e.observations, j.extraInfo].filter(Boolean).join('. '), 300), mesa: '', doc: P.txt(c.documentNumber, 20),
    cli: { nome: P.txt(c.name, 80), tel: '', fone: P.txt([c.phone && c.phone.number, c.phone && c.phone.localizer && 'código ' + c.phone.localizer].filter(Boolean).join(', '), 60), rua: proprio ? P.txt(a.streetName, 100) : '', n: proprio ? P.txt(a.streetNumber, 12) : '', comp: proprio ? P.txt(a.complement, 60) : '', bairro: proprio ? P.txt(a.neighborhood, 60) : '', cidade: proprio ? P.txt(a.city, 60) : '', cep: proprio ? P.digitos(a.postalCode).slice(0, 8) : '', ref: proprio ? P.txt(a.reference, 100) : '' }, st: 'novo', hist: [['novo', x.quando, 'iFood']] };
}
/* pedido fictício para ver o fluxo sem credenciais */
function simula(S, canal, x) {
  const pz = C.lista(S.produtos).filter(p => p.tipo === 'pizza' && !p.off), t = S.cfg.tamanhos[S.cfg.tamanhos.length - 1]; if (!pz.length || !t) return null;
  const s = Date.now(), p = pz[s % pz.length], bb = C.lista(S.produtos).find(q => q.tipo === 'item' && !q.off), pr = C.precoItem(S, [p.id], t.id) / 100, itens = [{ name: `Pizza ${p.nome} ${t.nome}`, quantity: 1, totalPrice: pr, options: [] }]; if (bb) itens.push({ name: bb.nome, quantity: 1, totalPrice: bb.preco / 100 });
  const o = ifood(S, { id: 'simulado-' + s.toString(36), displayId: String(1000 + s % 9000), orderType: 'DELIVERY', delivery: { deliveredBy: 'IFOOD' }, customer: { name: 'Cliente fictício' }, items: itens, total: {}, payments: { prepaid: 1, methods: [{ method: 'CREDIT' }] } }, x);
  o.id = 'sim' + s.toString(36); delete o.ext; o.canal = canal; o.sim = true; o.hist[0][2] = 'Simulação'; return o;
}
const X = { ifood, simula, acha, chave, norm };
if (no) module.exports = X; else raiz.Plataformas = X;
})(typeof window !== 'undefined' ? window : globalThis);
