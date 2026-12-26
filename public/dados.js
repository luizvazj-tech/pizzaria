/* Guarda os dados em um de três lugares: no servidor do sistema (com usuários e senha); dentro do Claude, no banco da
   página (sincroniza entre aparelhos); em página avulsa, no navegador. Nos dois últimos, cada documento reúne registros por dia ou mês:
   { i: { id: 'registro em JSON' } }; texto vazio marca registro excluído. */
(function () {
'use strict';
const COLS = ['base', 'vendas', 'movs', 'gastos', 'pedidos', 'clientes', 'vcfg'], TIPOS = Pedidos.TIPOS_REG;
const LS = 'pizzaria_gestao_v1', docs = {}, onde = {}, pend = {}, voo = {};
let db = null, modo = 'abrindo', avisa = () => {}, status = 'ok', erro = '', rodando = false, espera = 0;
const D = { S: Exemplo.vazio(), ver: 0, vazio: true };
const caminho = (t, r) => t === 'vendas' || t === 'pedidos' ? t + '/' + r.d : t === 'clientes' ? 'clientes/' + r.id.slice(-1) : t === 'movs' || t === 'gastos' || t === 'vcfg' ? t + '/' + r.d.slice(0, 7) : 'base/' + t;
const tipoDe = p => { const [a, b] = p.split('/'); return a === 'base' ? b : a; };
const ler = s => { try { const o = JSON.parse(s); return o && typeof o === 'object' ? o : null; } catch (e) { return null; } };

function remonta() {
  const S = Exemplo.vazio(); let n = 0; for (const k in onde) delete onde[k];
  for (const p in { ...docs, ...pend, ...voo }) {
    const t = tipoDe(p), i = { ...docs[p], ...voo[p], ...pend[p] };
    for (const id in i) { const r = i[id] && ler(i[id]); if (!r || !Pedidos.valido(t, id, r)) continue; n++; if (t === 'cfg') S.cfg = Exemplo.completa(r); else if (S[t]) { S[t][id] = { ...r, id }; onde[t + ':' + id] = p; } }
  }
  D.S = S; D.temCfg = !!S.cfg.nome || !!n; D.vazio = !n; D.ver++;
}
function marca(s, e) { status = s; erro = e || ''; avisa('status'); }
function anota(p, id, txt) { (pend[p] = pend[p] || {})[id] = txt; }
function gravaLocal() {
  for (const p in pend) { docs[p] = { ...docs[p], ...pend[p] }; for (const k in docs[p]) if (!docs[p][k]) delete docs[p][k]; delete pend[p]; }
  try { localStorage.setItem(LS, JSON.stringify(docs)); marca('ok'); } catch (e) { marca('erro', 'O navegador não conseguiu guardar os dados. Baixe um backup agora.'); }
}
async function envia() {
  if (rodando) return; if (modo === 'servidor') return enviaS(); if (modo !== 'nuvem') return gravaLocal();
  rodando = true; marca('salvando');
  try {
    let p; while ((p = Object.keys(pend)[0])) {
      const lote = pend[p]; delete pend[p]; voo[p] = lote;
      try {
        const ref = db.doc(p); let tem = !!docs[p]; if (!tem) tem = (await ref.get()).exists;
        if (tem) await ref.update({ i: lote }); else await ref.set({ i: lote });
        docs[p] = { ...docs[p], ...lote }; delete voo[p]; espera = 0;
      } catch (e) { pend[p] = { ...lote, ...pend[p] }; delete voo[p]; throw e; }
    }
    marca('ok');
  } catch (e) {
    const c = e && e.code; const fim = c === 'invalid_argument' || c === 'quota_exceeded' || c === 'revoked';
    marca('erro', c === 'quota_exceeded' ? 'O espaço de dados está cheio.' : c === 'invalid_argument' ? 'Esta conta não pode gravar aqui.' : 'Ainda não foi salvo. Tentando de novo.');
    if (!fim) { espera = Math.min(30000, (espera || 1500) * 2); setTimeout(envia, espera); }
  } finally { rodando = false; }
}

/* ---------- com servidor ----------
   srv guarda o que o servidor confirmou, com o número da última alteração; fila guarda o que ainda vai. A tela mostra os dois somados.
   Cada envio leva a versão que a pessoa tinha na frente: se outra pessoa mudou o registro antes, o servidor recusa e a tela volta ao certo. */
let srv = new Map(), fila = [], cursor = 0, epoca = '', sessao = null, relogio = 0, uso = Date.now(), buscando = null;
const chave = (t, id) => t + ':' + id;
class Falha extends Error { constructor(s, m) { super(m); this.http = s; } }
async function api(metodo, rota, dados) {
  let r, j; try { r = await fetch('api/' + rota, { method: metodo, headers: dados ? { 'Content-Type': 'application/json' } : {}, body: dados ? JSON.stringify(dados) : undefined, cache: 'no-store' }); j = await r.json(); } catch (e) { throw new Falha(0, 'Sem conexão com o servidor. Tente de novo.'); }
  if (r.status === 401 && rota !== 'entrar') { D.eu = { ...D.eu, usuario: null }; srv = new Map(); epoca = ''; cursor = 0; clearTimeout(relogio); remontaS(); avisa('sair'); } if (!r.ok) throw new Falha(r.status, j.erro || 'Falha no servidor.'); return j;
}
function poeS(S, t, r, id) { if (t === 'cfg') S.cfg = Exemplo.completa(r); else if (S[t]) S[t][id] = r; }
function remontaS() { const S = Exemplo.vazio(); for (const [k, [, r]] of srv) if (r) { const n = k.indexOf(':'); poeS(S, k.slice(0, n), r, k.slice(n + 1)); } for (const l of fila) for (const [t, id, r] of l) if (r) poeS(S, t, r, id); else if (S[t]) delete S[t][id]; D.S = S; D.vazio = !srv.size && !fila.length; D.ver++; }
function recebe(j, leitura) {
  if (j.epoca !== epoca) { if (!leitura) { epoca = ''; cursor = 0; busca(); return true; } srv = new Map(); epoca = j.epoca; } else if (leitura && j.tudo) srv = new Map();
  let mudou = !!j.tudo; for (const [t, id, rev, r] of j.regs) { const k = chave(t, id), a = srv.get(k); if (a && a[0] >= rev) continue; srv.set(k, [rev, r]); mudou = true; } if (leitura) cursor = Math.max(cursor, j.rev); return mudou;
}
function busca() { return buscando = buscando || (async () => { try { const j = await api('GET', `dados?desde=${cursor}&epoca=${encodeURIComponent(epoca)}`); D.nova = j.versao !== Versoes[0].v; if (recebe(j, true)) { remontaS(); avisa('remoto'); } if (!fila.length) marca('ok'); } finally { buscando = null; } })(); }
function agenda() {
  clearTimeout(relogio); if (!sessao) return;
  /* parado ou em segundo plano, deixa de consultar: no plano gratuito o servidor precisa poder dormir */
  const parado = document.hidden || (D.eu.teste && Date.now() - uso > 20 * 6e4); relogio = setTimeout(async () => { if (!parado) try { await busca(); } catch (e) { if (e.http !== 401) marca('erro', 'Sem conexão com o servidor. Tentando de novo.'); } agenda(); }, document.hidden ? 30000 : 5000);
}
async function enviaS() {
  if (rodando || !fila.length) return; rodando = true; marca('salvando');
  try { while (fila.length) { const l = fila[0], regs = l.map(([t, id, r, base]) => [t, id, r, base === 'meu' ? (srv.get(chave(t, id)) || [0])[0] : base]);
    try { const j = await api('POST', 'gravar', { regs }); recebe(j); fila.shift(); espera = 0; remontaS(); }
    catch (e) { if (!e.http || e.http >= 500 || e.http === 429) throw e; fila.shift(); if (e.http === 401) return; remontaS(); cursor = 0; await busca().catch(() => { }); remontaS(); avisa('dados'); avisa('recusa', e.message); } }
    marca('ok'); avisa('dados');
  } catch (e) { marca('erro', 'Ainda não foi salvo. Tentando de novo.'); espera = Math.min(30000, (espera || 1500) * 2); setTimeout(enviaS, espera); } finally { rodando = false; }
}
function poeFila(regs) { const l = regs.map(([t, id, r]) => { const k = chave(t, id); return [t, id, r, fila.some(f => f.some(x => x[0] === t && x[1] === id)) ? 'meu' : (srv.get(k) || [0])[0]]; }); for (let i = 0; i < l.length; i += 1000) fila.push(l.slice(i, i + 1000)); remontaS(); enviaS(); avisa('dados'); }
/* pedidos, notas e simulação são decididos no servidor: a tela espera a resposta */
D.chama = async (rota, dados) => { const j = await api('POST', rota, dados); recebe(j); remontaS(); avisa('dados'); return j; };
D.rev = (t, id) => (srv.get(chave(t, id)) || [0])[0];
D.api = api; D.eu = { usuario: null, entregadores: [] };
async function abreSessao(e) { D.eu = e; sessao = e.usuario && !e.usuario.trocar ? e.usuario : null; modo = 'servidor'; if (!sessao) return avisa('sair'); srv = new Map(); epoca = ''; cursor = 0; try { await busca(); } catch (x) { if (x.http === 401) return; marca('erro', x.message); } agenda(); avisa('pronto'); }
D.entra = async (login, senha) => abreSessao(await api('POST', 'entrar', { login, senha }));
D.senha = async (atual, nova) => { await api('POST', 'senha', { atual, nova }); await abreSessao(await api('GET', 'eu')); };
D.sai = async () => { try { await api('POST', 'sair', {}); } catch (e) { } clearTimeout(relogio); sessao = null; srv = new Map(); fila = []; D.eu = { ...D.eu, usuario: null }; remontaS(); avisa('sair'); };
D.restaura = async b => { await api('POST', 'restaura', b); cursor = 0; epoca = ''; await busca(); };
D.atualiza = async () => { if (modo === 'servidor') { D.eu = { ...D.eu, ...await api('GET', 'eu') }; await busca(); } return D.nova; };
['pointerdown', 'keydown'].forEach(k => addEventListener(k, () => { const p = Date.now() - uso > 20 * 6e4; uso = Date.now(); if (p) agenda(); }, { passive: true }));
document.addEventListener('visibilitychange', () => { if (!document.hidden && sessao) busca().catch(() => { }).finally(agenda); });

D.salva = regs => { if (modo === 'servidor') return poeFila(regs.map(([t, r]) => t === 'cfg' ? ['cfg', 'cfg', r] : [t, r.id, r])); regs.forEach(([t, r]) => { if (t === 'cfg') return anota('base/cfg', 'cfg', JSON.stringify(r)); const p = caminho(t, r), v = onde[t + ':' + r.id]; if (v && v !== p) anota(v, r.id, ''); anota(p, r.id, JSON.stringify(r)); }); remonta(); envia(); avisa('dados'); };
D.apaga = regs => { if (modo === 'servidor') return poeFila(regs.map(([t, id]) => [t, id, null])); regs.forEach(([t, id]) => { const p = onde[t + ':' + id]; if (p) anota(p, id, ''); }); remonta(); envia(); avisa('dados'); };
D.carrega = S => { const r = [['cfg', S.cfg]]; TIPOS.forEach(t => Object.values(S[t] || {}).forEach(x => r.push([t, x]))); D.salva(r); };
D.limpa = () => { TIPOS.forEach(t => Object.keys(D.S[t]).forEach(id => anota(onde[t + ':' + id], id, ''))); anota('base/cfg', 'cfg', ''); remonta(); envia(); avisa('dados'); };
D.estado = () => ({ modo, status, erro, falta: Object.keys(pend).length + Object.keys(voo).length + fila.length });
D.pendente = () => status !== 'ok';

function local() {
  modo = 'local'; try { Object.assign(docs, JSON.parse(localStorage.getItem(LS) || '{}')); } catch (e) { marca('erro', 'Este navegador não guarda dados.'); }
  remonta(); avisa('pronto');
}
D.abre = async f => {
  avisa = f;
  if (!(window.claude && window.claude.use)) { let e = null; if (/^http/.test(location.protocol)) try { const r = await fetch('api/eu', { cache: 'no-store' }); e = r.ok ? await r.json() : null; } catch (x) { } return e && e.app === 'pizzaria' ? abreSessao(e) : local(); }
  try { db = await window.claude.use('db'); } catch (e) { db = null; }
  if (!db) { modo = 'semBanco'; remonta(); return avisa('pronto'); }
  const ok = {}; let pronto = false; const demora = setTimeout(() => { if (!pronto) avisa('demora'); }, 10000);
  COLS.forEach(c => db.collection(c).onSnapshot(sn => {
    const vistos = {}; sn.docs.forEach(d => { const x = d.data(); vistos[c + '/' + d.id] = 1; docs[c + '/' + d.id] = x && x.i ? { ...x.i } : {}; });
    for (const p in docs) if (p.startsWith(c + '/') && !vistos[p]) delete docs[p];
    if (!sn.metadata.fromCache) ok[c] = 1;
    const agora = COLS.every(k => ok[k]); if (!agora) return;
    remonta(); if (!pronto) { pronto = true; modo = 'nuvem'; clearTimeout(demora); avisa('pronto'); } else avisa('remoto');
  }, e => { clearTimeout(demora); modo = pronto ? modo : 'semBanco'; marca('erro', 'A conexão com os dados caiu. Reabra a página.'); if (!pronto) avisa('pronto'); }));
};
window.Dados = D;
})();
