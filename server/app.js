'use strict';
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib'), crypto = require('node:crypto');
const C = require('../public/calculo.js'), P = require('../public/pedidos.js'), Exemplo = require('../public/exemplo.js'), Versoes = require('../public/versoes.js'), Plat = require('../public/plataformas.js');
const Banco = require('./banco.js'), Perm = require('./permissoes.js'), Senha = require('./senhas.js'), Nfce = require('./nfce.js'), Ifood = require('./ifood.js');
const RAIZ = path.join(__dirname, '..', 'public'), MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const FUSO = 'America/Sao_Paulo', DURA = 12 * 36e5;
class Erro extends Error { constructor(s, m) { super(m); this.http = s; } }
const nega = (s, m) => { throw new Erro(s, m); };

async function cria(env, op) {
  op = op || {}; const agora = op.agora || (() => Date.now()), teste = env.AMBIENTE === 'teste';
  const B = Banco.abre(env.BANCO || path.join(__dirname, '..', 'dados', 'pizzaria.db')), q = B.q;
  const hoje = () => new Date(agora()).toLocaleDateString('sv-SE', { timeZone: FUSO }), hora = () => new Date(agora()).toLocaleTimeString('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit' });
  const prov = Nfce.cliente(env, op.busca);

  /* ---------- primeiro acesso ---------- */
  if (!q('SELECT 1 FROM usuarios LIMIT 1').get()) {
    if (!env.ADMIN_SENHA || env.ADMIN_SENHA.length < 8) throw new Error('Defina ADMIN_SENHA (8 caracteres ou mais) para criar o primeiro usuário.');
    q('INSERT INTO usuarios VALUES(?,?,?,?,?,1,?,?)').run(crypto.randomUUID(), (env.ADMIN_USUARIO || 'dono').toLowerCase(), 'Dono', 'dono', await Senha.cifra(env.ADMIN_SENHA), teste ? 0 : 1, new Date(agora()).toISOString());
  }
  if (teste && env.EXEMPLOS === 'sim' && !B.rev) { B.troca(Exemplo.demo(hoje())); B.audita('sistema', 'exemplos', 'Dados fictícios carregados'); }

  /* ---------- sessão ---------- */
  const falhas = new Map(), FICTICIA = await Senha.cifra(crypto.randomUUID());
  const trava = (k, max) => { const f = falhas.get(k); if (f && agora() > f.ate) falhas.delete(k); else if (f && f.n >= max) nega(429, 'Muitas tentativas. Aguarde 15 minutos.'); };
  const errou = k => { const f = falhas.get(k) || { n: 0 }; f.n++; f.ate = agora() + 15 * 6e4; falhas.set(k, f); if (falhas.size > 5000) for (const [a, b] of falhas) if (agora() > b.ate) falhas.delete(a); };
  const biscoito = req => { const m = /(?:^|;\s*)pz=([\w-]{40,60})/.exec(req.headers.cookie || ''); return m ? m[1] : ''; };
  function quem(req) {
    const c = biscoito(req); if (!c) return null; const h = Senha.resumo(c), s = q('SELECT s.ate, u.id, u.login, u.nome, u.papel, u.trocar FROM sessoes s JOIN usuarios u ON u.id=s.uid WHERE s.h=? AND u.ativo=1').get(h);
    if (!s || s.ate < agora()) return null; if (s.ate - agora() < DURA / 2) q('UPDATE sessoes SET ate=? WHERE h=?').run(agora() + DURA, h); return s;
  }
  const poeBiscoito = (req, res, v, idade) => res.setHeader('Set-Cookie', `pz=${v}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${idade}${/https/.test(req.headers['x-forwarded-proto'] || '') ? '; Secure' : ''}`);
  const entregadores = () => q("SELECT id,nome FROM usuarios WHERE papel='entregador' AND ativo=1 ORDER BY nome").all();
  const eu = u => ({ app: 'pizzaria', versao: Versoes[0].v, teste, usuario: u ? { id: u.id, nome: u.nome, login: u.login, papel: u.papel, trocar: !!u.trocar } : null, entregadores: u && ['dono', 'gerente', 'atendente'].includes(u.papel) ? entregadores() : [], ifood: u && Perm.chefe(u) ? { tem: ifood.tem, ...ifood.estado() } : undefined, nfce: u && Perm.chefe(u) ? { homologacao: prov.tem('homologacao'), producao: prov.tem('producao') } : undefined });

  /* ---------- leitura ---------- */
  function pacote(u, desde, epoca) {
    const ep = B.meta('epoca'), tudo = epoca !== ep || !(desde > 0), h = hoje(), l = [];
    if (tudo) { const S = B.S; const poe = (t, id, r) => { const x = Perm.ve(u, t, r, h); if (x) l.push([t, id, B.revs.get(t + ':' + id) || 0, x]); }; if (B.revs.has('cfg:cfg')) poe('cfg', 'cfg', S.cfg); for (const t of P.TIPOS_REG) for (const id in S[t]) poe(t, id, S[t][id]); }
    else for (const { t, id, rev } of q('SELECT t,id,rev FROM regs WHERE rev>? ORDER BY rev').iterate(desde)) l.push([t, id, rev, Perm.ve(u, t, B.le(t, id), h)]);
    return { epoca: ep, rev: B.rev, tudo, regs: l, versao: Versoes[0].v };
  }
  const volta = (u, feitos) => { const h = hoje(); return { rev: B.rev, epoca: B.meta('epoca'), regs: feitos.map(([t, id, rev]) => [t, id, rev, Perm.ve(u, t, B.le(t, id), h)]) }; };

  /* ---------- gravação comum ---------- */
  const notaViva = vid => C.lista(B.S.notas).find(n => n.venda === vid && ['autorizada', 'processando'].includes(n.st));
  function venda(u, id, r) {
    const S = B.S, ant = S.vendas[id];
    if (ant && ant.ped) nega(409, 'Esta venda veio de um pedido. Cancele ou corrija pelo pedido.'); if (r && r.ped) nega(400, 'Venda inválida.');
    if (notaViva(id)) nega(409, 'Esta venda tem NFC-e. Cancele a nota antes.');
    if (Perm.chefe(u)) return r;
    if (!r || ant) nega(403, 'Só o gerente corrige ou exclui vendas.'); if (r.d > hoje() || r.d < C.soma(hoje(), -1)) nega(403, 'Lançamento em outra data: peça ao gerente.'); if (!r.itens.length) nega(403, 'Só o gerente lança o total do dia.');
    const c = S.cfg.canais.find(x => x.id === r.canal), p = S.cfg.pags.find(x => x.id === r.pag); if (!c || !p) nega(400, 'Canal ou pagamento inexistente.');
    const it = P.itens(S, r.itens, null, c.id).map(({ o, ...i }) => i), v = { id, d: r.d, h: r.h, canal: c.id, pag: p.id, itens: it, desc: Math.max(0, Math.round(r.desc || 0)), ent: Math.max(0, Math.round(r.ent || 0)), com: c.com || 0, tx: p.taxa || 0, pz: p.prazo || 0 };
    if (v.desc > C.rc(C.venda({ ...v, desc: 0 }).itens * S.cfg.descMax / 100)) nega(403, 'Desconto acima de ' + S.cfg.descMax + '%: peça ao gerente.');
    v.bx = C.consumoVenda(S, it, v.canal); v.quem = u.nome; return v;
  }
  function gravar(u, lote) {
    if (!Array.isArray(lote) || !lote.length || lote.length > 5000) nega(400, 'Lote inválido.');
    return B.tx(() => {
      const regs = [], quando = new Date(agora()).toISOString();
      for (const [t, id, r0, base] of lote) {
        let r = r0; if (t !== 'cfg' && !P.TIPOS_REG.includes(t)) nega(400, 'Tipo desconhecido.'); if (['pedidos', 'notas'].includes(t)) nega(403, 'Operação não permitida.');
        if (t === 'cfg' && (id !== 'cfg' || !r)) nega(400, 'Configuração inválida.'); if (r ? !P.valido(t, id, r) || JSON.stringify(r).length > 60000 : !/^[\w-]{1,60}$/.test(id)) nega(400, 'Registro em formato inválido.');
        if (!Perm.chefe(u) && !(u.papel === 'atendente' && ['vendas', 'clientes'].includes(t))) nega(403, 'Seu perfil não altera isso.'); if (!Perm.chefe(u) && t === 'clientes' && !r) nega(403, 'Só o gerente exclui clientes.');
        /* repetição do mesmo envio (a resposta se perdeu): já está gravado igual */
        const at = B.le(t, id); if (at && r && JSON.stringify(at) === JSON.stringify(r)) { regs.push([t, id, null]); continue; } if (!at && !r) continue;
        if (t === 'vendas' && at && !Perm.chefe(u) && r && at.quem === u.nome && JSON.stringify(at.itens.map(i => [i.p, i.t, i.q])) === JSON.stringify(r.itens.map(i => [i.p, i.t, i.q])) && ['h', 'canal', 'pag'].every(k => at[k] === r[k]) && ['desc', 'ent'].every(k => (at[k] || 0) === (r[k] || 0))) { regs.push([t, id, null]); continue; }
        B.confere(t, id, base); if (r) r = { ...r, id }; if (t === 'cfg') delete r.id; if (t === 'vendas') r = venda(u, id, r);
        if (t === 'vcfg') { if (!r) nega(403, 'O histórico de configurações não é apagado.'); if (at) nega(409, 'Versão já gravada.'); r.quem = r.ini ? 'Antes da primeira alteração' : u.nome; r.d = r.ini ? new Date(agora() - 1000).toISOString() : quando; }
        if (t === 'cfg' && B.revs.has('cfg:cfg')) { const a = B.S.cfg.fis, n = Exemplo.completa(r).fis; n.prox = Math.max(a.prox || 1, n.prox || 1); r = { ...r, fis: n }; }
        regs.push(B.grava([[t, id, r]])[0]); if (!r || t === 'cfg' || (t === 'vendas' && at)) B.audita(u.nome, r ? 'alterou' : 'excluiu', t + ' ' + id);
      }
      return volta(u, regs.map(([t, id]) => [t, id, B.revs.get(t + ':' + id)]));
    });
  }

  /* ---------- pedidos ---------- */
  const ctx = u => ({ d: hoje(), h: hora(), quando: new Date(agora()).toISOString(), quem: u.nome });
  function pedido(u, b) {
    return B.tx(() => {
      const S = B.S, id = String(b.id || ''); if (!/^[\w-]{1,40}$/.test(id)) nega(400, 'Pedido inválido.'); const ant = S.pedidos[id];
      if (b.acao === 'grava') {
        if (!['dono', 'gerente', 'atendente'].includes(u.papel)) nega(403, 'Seu perfil não altera pedidos.');
        if (ant && b.novo) return volta(u, [['pedidos', id, B.revs.get('pedidos:' + id)]]); if (!ant && !b.novo) nega(404, 'Pedido não encontrado.'); if (ant) B.confere('pedidos', id, b.base);
        const c = ctx(u), o = P.monta(S, b.x || {}, ant, { ...c, id, num: ant ? ant.num : P.proxNum(S, c.d), d: ant ? ant.d : c.d, h: ant ? ant.h : c.h, limite: Perm.chefe(u) ? null : S.cfg.descMax });
        const cli = P.cliente(S, o); return volta(u, B.grava([['pedidos', id, o], ...(cli ? [['clientes', cli.id, cli]] : [])]));
      }
      if (b.acao === 'muda') {
        if (!ant || !Perm.ve(u, 'pedidos', ant, hoje())) nega(404, 'Pedido não encontrado.'); const para = String(b.para); if (ant.st === para) return volta(u, [['pedidos', id, B.revs.get('pedidos:' + id)]]);
        if (!P.podeMudar(u.papel, ant, para, u.id)) nega(403, 'Seu perfil não faz esta mudança.'); B.confere('pedidos', id, b.base);
        const x = { ...ctx(u), mot: b.mot, perda: !!b.perda };
        if (para === 'rota') { const e = u.papel === 'entregador' ? u : entregadores().find(e => e.id === b.eid); if (!e) nega(400, 'Escolha o entregador.'); x.eid = e.id; x.enome = e.nome; }
        if (para === 'cancelado' && notaViva(P.idVenda(ant))) nega(409, 'A venda deste pedido tem NFC-e. Cancele a nota antes.');
        const r = P.avanca(S, ant, para, x), feitos = B.grava([...r.salva.map(([t, g]) => [t, g.id, g]), ...r.apaga.filter(([t, i]) => S[t][i]).map(([t, i]) => [t, i, null])]);
        if (para === 'cancelado') B.audita(u.nome, 'cancelou pedido', `nº ${ant.num} de ${ant.d}, estava em ${P.ST[ant.st]}${b.mot ? ': ' + b.mot : ''}`);
        if (ant.ext) for (const a of ({ 'novo>preparo': ['confirm', 'startPreparation'], 'preparo>pronto': ['readyToPickup'], 'pronto>rota': ['dispatch'] })[ant.st + '>' + para] || []) q('INSERT INTO fila(ext,acao) VALUES(?,?)').run(ant.ext, a);
        if (ant.ext) setImmediate(ifood.ciclo); return volta(u, feitos);
      }
      nega(400, 'Ação desconhecida.');
    });
  }
  const ifood = Ifood.cria(env, {
    eventoVisto: id => !!q('SELECT 1 FROM eventos WHERE id=?').get(String(id)), marcaEvento: id => { q('INSERT OR IGNORE INTO eventos VALUES(?,?)').run(String(id), agora()); q('DELETE FROM eventos WHERE ts<?').run(agora() - 7 * 864e5); },
    recebeIfood: j => { const o = Plat.ifood(B.S, j, { ...ctx({ nome: 'iFood' }), num: P.proxNum(B.S, hoje()) }); if (!B.S.pedidos[o.id]) B.grava([['pedidos', o.id, o]]); },
    cancelaIfood: ext => { const o = C.lista(B.S.pedidos).find(o => o.ext === ext); if (!o || o.st === 'cancelado') return; const r = P.avanca(B.S, o, 'cancelado', { ...ctx({ nome: 'iFood' }), mot: 'Cancelado no iFood', plat: true, perda: false }); B.grava([...r.salva.map(([t, g]) => [t, g.id, g]), ...r.apaga.filter(([t, i]) => B.S[t][i]).map(([t, i]) => [t, i, null])]); if (notaViva(P.idVenda(o))) B.audita('iFood', 'atenção', `Pedido nº ${o.num} cancelado no iFood com NFC-e autorizada: cancele a nota.`); },
    filaIfood: () => q('SELECT n,ext,acao FROM fila WHERE prox<=? ORDER BY n LIMIT 30').all(agora()), baixaFila: (n, ok) => ok ? q('DELETE FROM fila WHERE n=?').run(n) : q('UPDATE fila SET tent=tent+1, prox=? WHERE n=?').run(agora() + 20000, n)
  }, op.busca);

  /* ---------- NFC-e ---------- */
  async function nota(u, b) {
    if (!['dono', 'gerente', 'atendente'].includes(u.papel)) nega(403, 'Seu perfil não emite notas.'); const S = B.S, poe = n => volta(u, B.grava([['notas', n.id, n]]));
    if (b.acao === 'emite') {
      const v = S.vendas[String(b.venda)]; if (!v || !Perm.ve(u, 'vendas', v, hoje())) nega(404, 'Venda não encontrada.'); if (!v.itens.length) nega(400, 'Venda lançada só pelo total não tem itens para a nota.');
      const viva = notaViva(v.id); if (viva) return volta(u, [['notas', viva.id, B.revs.get('notas:' + viva.id)]]);
      const o = v.ped && S.pedidos[v.ped], dc = P.txt(b.doc || (o && o.doc), 20), d = { doc: dc, entrega: !!o && ['entrega', 'parceiro'].includes(o.tipo), cli: { ...(o && o.cli), ...(b.cli && typeof b.cli === 'object' ? Object.fromEntries(['nome', 'rua', 'n', 'bairro', 'cidade', 'cep'].map(k => [k, P.txt(b.cli[k], 100)]).filter(x => x[1])) : {}) } };
      if (dc && !P.cpfOk(dc) && !P.cnpjOk(dc)) nega(400, 'O CPF ou CNPJ informado não confere.');
      const f = S.cfg.fis, sim = f.prov !== 'focus', ft = Nfce.faltas(S, v, d, hoje()); if (!sim) { if (ft.length) nega(400, 'Para emitir, falta: ' + ft.join('; ') + '.'); if (!prov.tem(f.amb)) nega(400, 'A credencial do provedor não está cadastrada no servidor para este ambiente.'); }
      const n = { id: 'n' + crypto.randomUUID(), venda: v.id, d: hoje(), quando: new Date(agora()).toISOString(), doc: dc, valor: C.venda(v).total, prov: sim ? 'simulado' : 'focus', amb: f.amb, st: 'processando', num: '', serie: String(f.serie || 1), chave: '', msg: '', quem: u.nome, just: '' };
      if (sim) return B.tx(() => { const num = f.prox || 1; B.grava([['cfg', 'cfg', { ...S.cfg, fis: { ...f, prox: num + 1 } }]]); return poe({ ...n, st: 'autorizada', num: String(num), chave: Nfce.chave(f, num, n.d), msg: 'Simulação, sem valor fiscal.' + (ft.length ? ' Para emitir de verdade, falta: ' + ft.join('; ') + '.' : '') }); });
      const dados = Nfce.corpo(S, v, d, agora()); poe(n); const r = await prov.emite(n, dados); B.audita(u.nome, 'emitiu NFC-e', n.venda + ': ' + r.st); return poe({ ...n, ...r });
    }
    const n = S.notas[String(b.id)]; if (!n) nega(404, 'Nota não encontrada.');
    if (b.acao === 'consulta') { if (n.prov !== 'focus' || n.st !== 'processando') return volta(u, [['notas', n.id, B.revs.get('notas:' + n.id)]]); return poe({ ...n, ...await prov.consulta(n) }); }
    if (b.acao === 'cancela') {
      if (!Perm.chefe(u)) nega(403, 'Só o gerente cancela notas.'); const j = P.txt(b.just, 255); if (j.length < 15) nega(400, 'A justificativa precisa ter pelo menos 15 caracteres.'); if (n.st !== 'autorizada') nega(409, 'Só nota autorizada pode ser cancelada.');
      if (n.prov === 'focus') { const r = await prov.cancela(n, j); if (!r.ok) nega(409, r.msg); } B.audita(u.nome, 'cancelou NFC-e', `nº ${n.num}: ${j}`); return poe({ ...n, st: 'cancelada', just: j });
    }
    nega(400, 'Ação desconhecida.');
  }

  /* ---------- usuários ---------- */
  const listaU = () => q('SELECT id,login,nome,papel,ativo,trocar FROM usuarios ORDER BY nome').all();
  const forte = s => { if (typeof s !== 'string' || s.length < 8 || s.length > 200) nega(400, 'A senha precisa ter pelo menos 8 caracteres.'); return s; };
  async function usuario(u, b) {
    if (u.papel !== 'dono') nega(403, 'Só o dono gerencia usuários.'); const nm = P.txt(b.nome, 60), papel = b.papel; if (!nm || !Object.hasOwn(Perm.PAPEIS, papel)) nega(400, 'Informe nome e perfil.');
    const senha = b.senha ? await Senha.cifra(forte(b.senha)) : null;
    if (!b.id) { const lg = String(b.login || '').trim().toLowerCase(); if (!/^[a-z0-9._-]{3,30}$/.test(lg)) nega(400, 'O usuário precisa ter de 3 a 30 letras ou números, sem espaços.'); if (!senha) nega(400, 'Defina uma senha provisória.'); if (q('SELECT 1 FROM usuarios WHERE login=?').get(lg)) nega(409, 'Já existe um usuário com esse nome de acesso.'); q('INSERT INTO usuarios VALUES(?,?,?,?,?,1,1,?)').run(crypto.randomUUID(), lg, nm, papel, senha, new Date(agora()).toISOString()); B.audita(u.nome, 'criou usuário', lg + ' (' + Perm.PAPEIS[papel] + ')'); }
    else { const a = q('SELECT * FROM usuarios WHERE id=?').get(String(b.id)); if (!a) nega(404, 'Usuário não encontrado.'); const ativo = b.ativo === false ? 0 : 1; if (a.papel === 'dono' && (papel !== 'dono' || !ativo) && q("SELECT COUNT(*) n FROM usuarios WHERE papel='dono' AND ativo=1").get().n < 2) nega(409, 'Precisa haver pelo menos um dono ativo.');
      q('UPDATE usuarios SET nome=?,papel=?,ativo=? WHERE id=?').run(nm, papel, ativo, a.id); if (senha) q('UPDATE usuarios SET senha=?,trocar=1 WHERE id=?').run(senha, a.id); if ((senha || !ativo || papel !== a.papel) && a.id !== u.id) q('DELETE FROM sessoes WHERE uid=?').run(a.id); B.audita(u.nome, 'alterou usuário', a.login + (senha ? ', nova senha' : '') + (ativo ? '' : ', desativado')); }
    return { usuarios: listaU() };
  }

  /* ---------- rotas ---------- */
  const rotas = {
    'GET /api/eu': (u) => eu(u),
    'POST /api/entrar': async (_, b, req, res) => {
      const lg = P.txt(b.login, 40).toLowerCase(), ip = String(req.headers['cf-connecting-ip'] || req.socket.remoteAddress), k1 = 'i' + ip + '|' + lg, k2 = 'u' + lg, k3 = 'i' + ip; trava(k1, 6); trava(k2, 60); trava(k3, 40);
      const a = q('SELECT * FROM usuarios WHERE login=? AND ativo=1').get(lg), ok = await Senha.confere(String(b.senha || '').slice(0, 200), a ? a.senha : FICTICIA); if (!a || !ok) { [k1, k2, k3].forEach(errou); B.audita(lg || '?', 'acesso negado'); nega(401, 'Usuário ou senha incorretos.'); }
      falhas.delete(k1); const t = crypto.randomBytes(32).toString('base64url'); q('DELETE FROM sessoes WHERE ate<?').run(agora()); q('INSERT INTO sessoes VALUES(?,?,?)').run(Senha.resumo(t), a.id, agora() + DURA); poeBiscoito(req, res, t, DURA / 1000); B.audita(a.nome, 'entrou'); return eu(a);
    },
    'POST /api/sair': (u, b, req, res) => { q('DELETE FROM sessoes WHERE h=?').run(Senha.resumo(biscoito(req))); poeBiscoito(req, res, '', 0); return {}; },
    'POST /api/senha': async (u, b, req) => { const a = q('SELECT senha FROM usuarios WHERE id=?').get(u.id); trava('s' + u.id, 6); if (!await Senha.confere(String(b.atual || ''), a.senha)) { errou('s' + u.id); nega(400, 'A senha atual não confere.'); } q('UPDATE usuarios SET senha=?,trocar=0 WHERE id=?').run(await Senha.cifra(forte(b.nova)), u.id); q('DELETE FROM sessoes WHERE uid=? AND h<>?').run(u.id, Senha.resumo(biscoito(req))); B.audita(u.nome, 'trocou a senha'); return {}; },
    'GET /api/dados': (u, b, req, res, url) => pacote(u, +url.searchParams.get('desde'), url.searchParams.get('epoca')),
    'POST /api/gravar': (u, b) => gravar(u, b.regs), 'POST /api/pedido': pedido, 'POST /api/nota': nota,
    'POST /api/simula': (u, b) => { if (!teste) nega(403, 'Só no ambiente de testes.'); if (!['dono', 'gerente', 'atendente'].includes(u.papel)) nega(403, 'Seu perfil não cria pedidos.'); const o = Plat.simula(B.S, b.canal === 'food99' ? 'food99' : 'ifood', { ...ctx(u), num: P.proxNum(B.S, hoje()) }); if (!o) nega(400, 'Cadastre uma pizza e um tamanho antes.'); return volta(u, B.grava([['pedidos', o.id, o]])); },
    'GET /api/usuarios': u => { if (u.papel !== 'dono') nega(403, 'Só o dono vê os usuários.'); return { usuarios: listaU() }; }, 'POST /api/usuario': usuario,
    'GET /api/auditoria': u => { if (!Perm.chefe(u)) nega(403, 'Seu perfil não vê o registro.'); return { linhas: q('SELECT ts,quem,acao,det FROM auditoria ORDER BY n DESC LIMIT 200').all() }; },
    'POST /api/restaura': (u, b) => {
      if (u.papel !== 'dono') nega(403, 'Só o dono restaura ou apaga os dados.'); const S = Exemplo.vazio(); if (b.exemplo && !teste) nega(403, 'Exemplos só entram no ambiente de testes.');
      if (b.exemplo) Object.assign(S, Exemplo.demo(hoje())); else if (b.dados) { const x = b.dados; if (!x.cfg || !P.valido('cfg', 'cfg', x.cfg)) nega(400, 'Arquivo de backup inválido.'); S.cfg = Exemplo.completa(x.cfg); for (const t of P.TIPOS_REG) for (const id in x[t] || {}) { if (!P.valido(t, id, x[t][id])) nega(400, `O backup tem um registro inválido em ${t}. Nada foi alterado.`); S[t][id] = x[t][id]; } }
      const vivas = C.lista(B.S.notas).filter(n => n.prov === 'focus'); vivas.forEach(n => S.notas[n.id] = n); B.troca(S); B.audita(u.nome, b.exemplo ? 'carregou exemplos' : b.dados ? 'restaurou backup' : 'apagou todos os dados'); return {};
    }
  };
  const LIVRES = new Set(['GET /api/eu', 'POST /api/entrar']), TROCA = new Set(['GET /api/eu', 'POST /api/senha', 'POST /api/sair']);
  const corpo = (req, max) => new Promise((ok, no) => { let n = 0; const p = []; req.on('data', d => { n += d.length; if (n > max) { no(new Erro(413, 'Envio grande demais.')); req.destroy(); } else p.push(d); }); req.on('end', () => { try { const j = JSON.parse(Buffer.concat(p).toString() || '{}'); if (!j || typeof j !== 'object' || Array.isArray(j)) throw 0; ok(j); } catch (e) { no(new Erro(400, 'Envio inválido.')); } }); req.on('error', no); });
  function manda(req, res, s, tipo, buf, extra) {
    const h = { 'Content-Type': tipo, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'", ...extra };
    if (/https/.test(req.headers['x-forwarded-proto'] || '')) h['Strict-Transport-Security'] = 'max-age=31536000';
    const fim = b => { res.writeHead(s, { ...h, 'Content-Length': b.length }); res.end(req.method === 'HEAD' ? undefined : b); };
    if (buf.length > 1200 && /gzip/.test(req.headers['accept-encoding'] || '')) { h['Content-Encoding'] = 'gzip'; h.Vary = 'Accept-Encoding'; zlib.gzip(buf, { level: 4 }, (e, z) => e ? (delete h['Content-Encoding'], fim(buf)) : fim(z)); } else fim(buf);
  }
  async function atende(req, res) {
    const url = new URL(req.url, 'http://x');
    if (!url.pathname.startsWith('/api/')) {
      if (url.pathname === '/saude') return manda(req, res, 200, 'text/plain', Buffer.from('ok')); if (!['GET', 'HEAD'].includes(req.method)) return manda(req, res, 405, 'text/plain', Buffer.from(''));
      const nm = url.pathname === '/' ? 'index.html' : url.pathname.slice(1); if (!/^[\w-]+\.(html|js|css)$/.test(nm) || !fs.existsSync(path.join(RAIZ, nm))) return manda(req, res, 404, 'text/plain; charset=utf-8', Buffer.from('Página não encontrada.'));
      const b = fs.readFileSync(path.join(RAIZ, nm)), tag = '"' + crypto.createHash('sha1').update(b).digest('hex').slice(0, 20) + '"'; if (req.headers['if-none-match'] === tag) { res.writeHead(304, { ETag: tag, 'Cache-Control': 'no-cache' }); return res.end(); }
      return manda(req, res, 200, MIME[path.extname(nm)], b, { ETag: tag, 'Cache-Control': 'no-cache' });
    }
    try {
      const k = req.method + ' ' + url.pathname, f = Object.hasOwn(rotas, k) && rotas[k]; if (!f) nega(404, 'Endereço inexistente.');
      if (req.method === 'POST') { if (!/^application\/json/.test(req.headers['content-type'] || '')) nega(415, 'Formato não aceito.'); if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) nega(403, 'Origem não permitida.'); }
      const u = quem(req); if (!u && !LIVRES.has(k)) nega(401, 'Entre com seu usuário e senha.'); if (u && u.trocar && !TROCA.has(k) && k !== 'POST /api/entrar') nega(403, 'Troque a senha provisória para continuar.');
      const b = req.method === 'POST' ? await corpo(req, k === 'POST /api/restaura' && u.papel === 'dono' ? 64e6 : 3e6) : null, r = await f(u, b, req, res, url); manda(req, res, 200, MIME['.html'].replace('text/html', 'application/json'), Buffer.from(JSON.stringify(r)));
    } catch (e) {
      const s = e.http || (e instanceof Banco.Conflito ? 409 : e.regra ? 400 : 500); if (s === 500) console.error(e); if (!res.headersSent && !res.destroyed) manda(req, res, s, 'application/json; charset=utf-8', Buffer.from(JSON.stringify({ erro: s === 500 ? 'Falha no servidor. Tente de novo.' : e.message })));
    }
  }
  const srv = http.createServer((a, b) => atende(a, b).catch(e => { console.error(e); if (!b.headersSent) { b.writeHead(500); b.end(); } }));
  return { srv, B, ifood, hoje };
}
module.exports = { cria };
