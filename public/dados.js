/* Guarda os dados. Dentro do Claude usa o banco da página (sincroniza entre aparelhos);
   fora dele (site próprio) usa o navegador. Cada documento reúne registros por dia ou mês:
   { i: { id: 'registro em JSON' } }; texto vazio marca registro excluído. */
(function () {
'use strict';
const COLS = ['base', 'vendas', 'movs', 'gastos'], TIPOS = ['insumos', 'preparos', 'produtos', 'vendas', 'movs', 'gastos'];
const LS = 'pizzaria_gestao_v1', docs = {}, onde = {}, pend = {}, voo = {};
let db = null, modo = 'abrindo', avisa = () => {}, status = 'ok', erro = '', rodando = false, espera = 0;
const D = { S: Exemplo.vazio(), ver: 0, vazio: true };
const caminho = (t, r) => t === 'vendas' ? 'vendas/' + r.d : t === 'movs' || t === 'gastos' ? t + '/' + r.d.slice(0, 7) : 'base/' + t;
const tipoDe = p => { const [a, b] = p.split('/'); return a === 'base' ? b : a; };
const ler = s => { try { const o = JSON.parse(s); return o && typeof o === 'object' ? o : null; } catch (e) { return null; } };

/* ids e datas vão para atributos da tela: o que não tiver o formato esperado (backup adulterado) é ignorado */
const valido = (t, id, r) => /^[\w-]{1,60}$/.test(id) && (!['vendas', 'movs', 'gastos'].includes(t) || /^\d{4}-\d\d-\d\d$/.test(r.d)) && (t !== 'vendas' || Array.isArray(r.itens));

function remonta() {
  const S = Exemplo.vazio(); let n = 0; for (const k in onde) delete onde[k];
  for (const p in { ...docs, ...pend, ...voo }) {
    const t = tipoDe(p), i = { ...docs[p], ...voo[p], ...pend[p] };
    for (const id in i) { const r = i[id] && ler(i[id]); if (!r || !valido(t, id, r)) continue; n++; if (t === 'cfg') S.cfg = { ...S.cfg, ...r }; else if (S[t]) { S[t][id] = { ...r, id }; onde[t + ':' + id] = p; } }
  }
  D.S = S; D.vazio = !n; D.ver++;
}
function marca(s, e) { status = s; erro = e || ''; avisa('status'); }
function anota(p, id, txt) { (pend[p] = pend[p] || {})[id] = txt; }
function gravaLocal() {
  for (const p in pend) { docs[p] = { ...docs[p], ...pend[p] }; for (const k in docs[p]) if (!docs[p][k]) delete docs[p][k]; delete pend[p]; }
  try { localStorage.setItem(LS, JSON.stringify(docs)); marca('ok'); } catch (e) { marca('erro', 'O navegador não conseguiu guardar os dados. Baixe um backup agora.'); }
}
async function envia() {
  if (rodando) return; if (modo !== 'nuvem') return gravaLocal();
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
D.salva = regs => { regs.forEach(([t, r]) => { if (t === 'cfg') return anota('base/cfg', 'cfg', JSON.stringify(r)); const p = caminho(t, r), v = onde[t + ':' + r.id]; if (v && v !== p) anota(v, r.id, ''); anota(p, r.id, JSON.stringify(r)); }); remonta(); envia(); avisa('dados'); };
D.apaga = regs => { regs.forEach(([t, id]) => { const p = onde[t + ':' + id]; if (p) anota(p, id, ''); }); remonta(); envia(); avisa('dados'); };
D.carrega = S => { const r = [['cfg', S.cfg]]; TIPOS.forEach(t => Object.values(S[t] || {}).forEach(x => r.push([t, x]))); D.salva(r); };
D.limpa = () => { TIPOS.forEach(t => Object.keys(D.S[t]).forEach(id => anota(onde[t + ':' + id], id, ''))); anota('base/cfg', 'cfg', ''); remonta(); envia(); avisa('dados'); };
D.estado = () => ({ modo, status, erro, falta: Object.keys(pend).length + Object.keys(voo).length });
D.pendente = () => status !== 'ok';

function local() {
  modo = 'local'; try { Object.assign(docs, JSON.parse(localStorage.getItem(LS) || '{}')); } catch (e) { marca('erro', 'Este navegador não guarda dados.'); }
  remonta(); avisa('pronto');
}
D.abre = async f => {
  avisa = f;
  if (!(window.claude && window.claude.use)) return local();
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
