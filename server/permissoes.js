'use strict';
/* O que cada perfil recebe e grava. O corte é feito aqui, no servidor: o que não é do perfil nem chega ao navegador. */
const C = require('../public/calculo.js');
const PAPEIS = { dono: 'Dono', gerente: 'Gerente', atendente: 'Atendente / caixa', cozinha: 'Cozinha', entregador: 'Entregador' };
const chefe = u => u.papel === 'dono' || u.papel === 'gerente';
const semFicha = p => ({ id: p.id, nome: p.nome, cat: p.cat, tipo: p.tipo, precos: p.precos, preco: p.preco, off: p.off });
function cfgPara(u, c) {
  const r = { v: c.v, nome: c.nome, meio: c.meio, tamanhos: c.tamanhos.map(t => ({ id: t.id, nome: t.nome, fator: 1, emb: '' })), canais: [], pags: [], bairros: [], entregadores: [] };
  if (u.papel === 'atendente') { r.canais = c.canais; r.pags = c.pags; r.bairros = c.bairros; r.descMax = c.descMax; r.fis = { prov: c.fis.prov, amb: c.fis.amb, perfis: [] }; }
  if (u.papel === 'cozinha') r.canais = c.canais.map(x => ({ id: x.id, nome: x.nome, plat: x.plat }));
  if (u.papel === 'entregador') { r.canais = c.canais.map(x => ({ id: x.id, nome: x.nome })); r.pags = c.pags.map(x => ({ id: x.id, nome: x.nome })); }
  return r;
}
/* devolve o registro como o perfil pode vê-lo, ou null */
function ve(u, t, r, hoje) {
  if (!r) return null; if (chefe(u)) return r;
  if (t === 'cfg') return cfgPara(u, r);
  if (t === 'produtos') { const p = semFicha(r); if (u.papel !== 'atendente') { delete p.precos; delete p.preco; } return p; }
  if (u.papel === 'atendente') {
    if (t === 'pedidos') return r.d >= C.soma(hoje, -7) ? r : null;
    if (t === 'vendas') { if (r.d < C.soma(hoje, -1)) return null; const { bx, ...x } = r; return x; }
    if (t === 'notas') return r.d >= C.soma(hoje, -1) ? r : null;
    return t === 'clientes' || t === 'vinculos' ? r : null;
  }
  if (t !== 'pedidos') return null;
  if (u.papel === 'cozinha') return ['novo', 'preparo', 'pronto'].includes(r.st) ? { id: r.id, num: r.num, d: r.d, h: r.h, alt: r.alt, tipo: r.tipo, canal: r.canal, cod: r.cod, mesa: r.mesa, obs: r.obs, st: r.st, hist: r.hist, itens: r.itens.map(({ pu, ...i }) => i), cli: { nome: String(r.cli.nome || '').split(' ')[0] } } : null;
  if (u.papel === 'entregador') return r.tipo === 'entrega' && ((r.st === 'pronto') || (r.eid === u.id && r.d >= C.soma(hoje, -1) && ['rota', 'entregue'].includes(r.st))) ? r : null;
  return null;
}
module.exports = { PAPEIS, chefe, ve };
