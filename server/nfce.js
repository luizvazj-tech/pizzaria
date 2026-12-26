'use strict';
/* NFC-e (modelo 65). Sem credenciais, simula: mostra o fluxo e o conteúdo, sem valor fiscal.
   Com credenciais, transmite pela API da Focus NFe, que assina com o certificado e fala com a SEFA/PR.
   A classificação fiscal (NCM, CFOP, CSOSN) é preenchida pelo contador em Configurações; nada é presumido aqui. */
const crypto = require('node:crypto');
const C = require('../public/calculo.js'), P = require('../public/pedidos.js');
const URLS = { homologacao: 'https://homologacao.focusnfe.com.br', producao: 'https://api.focusnfe.com.br' };
const TPAG = { din: '01', cred: '03', deb: '04', vale: '11', pix: '17' };
const UF = { PR: '41' };
/* Simples Nacional: grupo do IBS e da CBS obrigatório a partir de 1º/3/2027 (Ato Conjunto RFB/CGIBS nº 4/2026, art. 1º, § 1º, na redação do nº 27/2026) */
const INICIO_IBSCBS = '2027-03-01';
const dez = c => (c / 100).toFixed(2);
const doc = s => String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '');

/* reparte um valor entre os itens na proporção de cada um, sem perder centavo */
function rateia(v, pesos) { const T = pesos.reduce((a, b) => a + b, 0); let ac = 0, feito = 0; return pesos.map(p => { ac += p; const x = T ? C.rc(v * ac / T) - feito : 0; feito += x; return x; }); }
const nomeItem = (S, i) => { if (i.nm) return i.nm; const t = S.cfg.tamanhos.find(x => x.id === i.t); return i.p.map(id => (S.produtos[id] || { nome: 'Produto' }).nome).join(' / ') + (t ? ' ' + t.nome : ''); };
const perfilDe = (S, i) => { const p = S.produtos[i.p[0]], f = S.cfg.fis.perfis; return p && f.find(x => x.id === p.fis) || (p ? f.find(x => x.id === (p.tipo === 'pizza' ? 'proprio' : 'revenda')) : null) || null; };

/* o que falta para emitir de verdade; na simulação serve de aviso */
function faltas(S, v, d, dia) {
  const f = S.cfg.fis, l = [], ent = v.ent > 0 || d.entrega;
  if (!P.cnpjOk(f.cnpj)) l.push('CNPJ do emitente'); if (!f.resp) l.push('nome do contador que validou os dados fiscais');
  v.itens.forEach(i => { const p = perfilDe(S, i), n = nomeItem(S, i); if (!p) return l.push('perfil fiscal de ' + n); if (!/^\d{8}$/.test(p.ncm || '')) l.push('NCM do perfil ' + p.nome); if (!/^\d{4}$/.test(p.cfop || '')) l.push('CFOP do perfil ' + p.nome); if (!/^\d{3}$/.test(p.csosn || '')) l.push('CSOSN do perfil ' + p.nome); if (dia >= INICIO_IBSCBS && (!p.ibscst || !p.cclass)) l.push('CST e cClassTrib do IBS/CBS do perfil ' + p.nome); });
  if (ent) { if (!d.doc) l.push('CPF ou CNPJ do cliente, exigido na entrega em domicílio'); if (!d.cli || !d.cli.rua || !d.cli.bairro || !(d.cli.cidade || f.cidade)) l.push('endereço completo do cliente'); }
  const c = S.cfg.canais.find(x => x.id === v.canal); if (c && c.plat && !P.cnpjOk(c.cnpj)) l.push('CNPJ da plataforma ' + c.nome);
  return [...new Set(l)];
}
/* corpo enviado ao provedor */
function corpo(S, v, d, agora) {
  const f = S.cfg.fis, x = C.venda(v), br = v.itens.map(i => C.rc(i.pu * i.q)), ds = rateia(x.desc, br), fr = rateia(v.ent || 0, br), ent = v.ent > 0 || d.entrega, c = S.cfg.canais.find(k => k.id === v.canal) || {}, pg = S.cfg.pags.find(k => k.id === v.pag) || {}, tp = pg.tp || TPAG[v.pag] || '99', cli = d.cli || {}, dc = doc(d.doc);
  const o = { cnpj_emitente: doc(f.cnpj), data_emissao: new Date(agora - 3 * 36e5).toISOString().slice(0, 19) + '-03:00', natureza_operacao: f.nat || 'VENDA AO CONSUMIDOR', tipo_documento: '1', finalidade_emissao: '1', consumidor_final: '1', local_destino: '1', presenca_comprador: ent ? '4' : '1', modalidade_frete: ent ? '3' : '9', valor_produtos: dez(x.itens), valor_desconto: dez(x.desc), valor_frete: dez(v.ent || 0), valor_total: dez(x.total) };
  if (c.plat) { o.indicador_intermediario = '1'; o.cnpj_intermediario = doc(c.cnpj); } else if (ent) o.indicador_intermediario = '0';
  if (dc) { o[dc.length === 11 ? 'cpf_destinatario' : 'cnpj_destinatario'] = dc; if (cli.nome) o.nome_destinatario = cli.nome; }
  if (ent) Object.assign(o, { logradouro_destinatario: cli.rua, numero_destinatario: cli.n || 'S/N', bairro_destinatario: cli.bairro, municipio_destinatario: cli.cidade || f.cidade, uf_destinatario: f.uf || 'PR' }, cli.cep ? { cep_destinatario: cli.cep } : {}, cli.comp ? { complemento_destinatario: cli.comp } : {});
  o.items = v.itens.map((i, k) => { const p = perfilDe(S, i) || {}, un = dez(i.pu), it = { numero_item: String(k + 1), codigo_produto: i.p.join('-').slice(0, 60), descricao: nomeItem(S, i).slice(0, 120), codigo_ncm: p.ncm || '', cfop: p.cfop || '', unidade_comercial: 'UN', quantidade_comercial: String(i.q), valor_unitario_comercial: un, unidade_tributavel: 'UN', quantidade_tributavel: String(i.q), valor_unitario_tributavel: un, valor_bruto: dez(br[k]), icms_origem: p.orig || '0', icms_situacao_tributaria: p.csosn || '' };
    if (p.cest) it.cest = p.cest; if (ds[k]) it.valor_desconto = dez(ds[k]); if (fr[k]) it.valor_frete = dez(fr[k]); if (p.pis) it.pis_situacao_tributaria = p.pis; if (p.cofins) it.cofins_situacao_tributaria = p.cofins; if (p.ibscst) it.ibs_cbs_situacao_tributaria = p.ibscst; if (p.cclass) it.ibs_cbs_classificacao_tributaria = p.cclass; return it; });
  const fp = { forma_pagamento: tp, valor_pagamento: dez(x.total) }; if (tp === '99') fp.descricao_pagamento = pg.nome || 'Outros'; if (['03', '04', '17'].includes(tp)) fp.tipo_integracao = '2'; o.formas_pagamento = [fp];
  return o;
}
function dv(s) { let t = 0; for (let k = s.length - 1, p = 2; k >= 0; k--, p = p === 9 ? 2 : p + 1) t += (s.charCodeAt(k) - 48) * p; const r = t % 11; return r < 2 ? 0 : 11 - r; }
function chave(f, num, dia) { const b = (UF[f.uf] || '41') + dia.slice(2, 4) + dia.slice(5, 7) + doc(f.cnpj).padStart(14, '0').slice(-14) + '65' + String(f.serie || 1).padStart(3, '0') + String(num).padStart(9, '0') + '1' + String(crypto.randomInt(1e8)).padStart(8, '0'); return b + dv(b); }

/* traduz a resposta do provedor para o registro da nota */
function lida(j, base) {
  const st = { autorizado: 'autorizada', cancelado: 'cancelada', erro_autorizacao: 'rejeitada', denegado: 'rejeitada' }[j && j.status], r = { st: st || 'processando', msg: P.txt(j && (j.mensagem_sefaz || j.mensagem), 300) };
  if (j && j.numero) r.num = String(j.numero); if (j && j.serie) r.serie = String(j.serie); if (j && j.chave_nfe) r.chave = String(j.chave_nfe).replace(/^NFe/, ''); if (j && j.caminho_danfe && /^\/[\w\-./]+$/.test(j.caminho_danfe)) r.url = base + j.caminho_danfe; return r;
}
function cliente(env, busca) {
  busca = busca || fetch; const tk = a => a === 'producao' ? env.FOCUS_TOKEN_PRODUCAO : env.FOCUS_TOKEN_HOMOLOGACAO;
  async function chama(amb, metodo, ref, dados) { const r = await busca(`${URLS[amb]}/v2/nfce${metodo === 'POST' ? '?ref=' : '/'}${encodeURIComponent(ref)}`, { method: metodo, headers: { Authorization: 'Basic ' + Buffer.from(tk(amb) + ':').toString('base64'), 'Content-Type': 'application/json' }, body: dados ? JSON.stringify(dados) : undefined, signal: AbortSignal.timeout(40000) }); let j = null; try { j = await r.json(); } catch (e) { } return { http: r.status, j }; }
  return {
    tem: a => !!tk(a),
    /* falha de rede ou do provedor não é rejeição: a nota pode ter sido autorizada. Fica "processando" até a consulta responder. */
    async emite(n, dados) { try { const { http, j } = await chama(n.amb, 'POST', n.id, dados); if (j && j.status) return lida(j, URLS[n.amb]); if (http === 422) return this.consulta(n, j); if (http >= 400 && http < 500 && http !== 408 && http !== 429) return { st: 'rejeitada', msg: http === 401 || http === 403 ? 'O provedor recusou a credencial.' : P.txt(j && j.mensagem || 'Recusada pelo provedor (' + http + ').', 300) }; } catch (e) { } return { st: 'processando', msg: 'Sem resposta do provedor. Consulte antes de emitir outra.' }; },
    async consulta(n, erro) { try { const { http, j } = await chama(n.amb, 'GET', n.id); if (http === 404) return { st: 'rejeitada', msg: P.txt(erro && erro.mensagem || 'A nota não chegou ao provedor. Emita novamente.', 300) }; if (j && j.status) return lida(j, URLS[n.amb]); } catch (e) { } return { st: 'processando', msg: 'Sem resposta do provedor. Consulte de novo em instantes.' }; },
    async cancela(n, just) { try { const { http, j } = await chama(n.amb, 'DELETE', n.id, { justificativa: just }); if (j && j.status === 'cancelado') return { ok: true }; return { ok: false, msg: P.txt(j && (j.mensagem_sefaz || j.mensagem) || 'Cancelamento recusado (' + http + ').', 300) }; } catch (e) { return { ok: false, msg: 'Sem resposta do provedor. Consulte a nota antes de tentar de novo.' }; } }
  };
}
module.exports = { faltas, corpo, chave, cliente, rateia, dv, INICIO_IBSCBS };
