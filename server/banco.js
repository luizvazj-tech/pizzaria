'use strict';
/* Banco em um arquivo SQLite. Cada registro guarda o número da última alteração (rev), usado para sincronizar e para detectar conflito. */
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const Exemplo = require('../public/exemplo.js');

class Conflito extends Error { }
function abre(arquivo) {
  if (arquivo !== ':memory:') fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  const db = new DatabaseSync(arquivo);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS regs(t TEXT NOT NULL, id TEXT NOT NULL, rev INTEGER NOT NULL, j TEXT, PRIMARY KEY(t,id)) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS regs_rev ON regs(rev);
    CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT);
    CREATE TABLE IF NOT EXISTS usuarios(id TEXT PRIMARY KEY, login TEXT UNIQUE NOT NULL, nome TEXT NOT NULL, papel TEXT NOT NULL, senha TEXT NOT NULL, ativo INTEGER NOT NULL DEFAULT 1, trocar INTEGER NOT NULL DEFAULT 0, criado TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessoes(h TEXT PRIMARY KEY, uid TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE, ate INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS auditoria(n INTEGER PRIMARY KEY, ts TEXT NOT NULL, quem TEXT NOT NULL, acao TEXT NOT NULL, det TEXT);
    CREATE TABLE IF NOT EXISTS eventos(id TEXT PRIMARY KEY, ts INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS fila(n INTEGER PRIMARY KEY, ext TEXT NOT NULL, acao TEXT NOT NULL, prox INTEGER NOT NULL DEFAULT 0, tent INTEGER NOT NULL DEFAULT 0);`);
  const q = s => { const c = q[s] = q[s] || db.prepare(s); return c; };
  const meta = k => (q('SELECT v FROM meta WHERE k=?').get(k) || {}).v, poeMeta = (k, v) => q('INSERT INTO meta VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, String(v));
  if (!meta('epoca')) poeMeta('epoca', crypto.randomUUID());
  const B = { db, q, meta, poeMeta, Conflito, S: null, revs: null, rev: +(meta('rev') || 0) };
  function monta() {
    B.S = Exemplo.vazio(); B.revs = new Map();
    for (const { t, id, rev, j } of q('SELECT t,id,rev,j FROM regs').iterate()) { B.revs.set(t + ':' + id, rev); if (j != null) poe(t, id, JSON.parse(j)); }
  }
  const poe = (t, id, r) => { if (t === 'cfg') B.S.cfg = Exemplo.completa(r || {}); else if (r) B.S[t][id] = r; else delete B.S[t][id]; };
  let dentro = false;
  /* tudo ou nada: se algo falhar, o banco e a cópia em memória voltam ao que eram */
  B.tx = f => { if (dentro) return f(); db.exec('BEGIN IMMEDIATE'); dentro = true; const antes = B.rev; try { const r = f(); db.exec('COMMIT'); dentro = false; return r; } catch (e) { db.exec('ROLLBACK'); dentro = false; if (B.rev !== antes) { B.rev = antes; monta(); } throw e; } };
  /* regs: [[tipo, id, registro ou null], ...]. Devolve [[tipo, id, rev], ...] */
  B.grava = regs => B.tx(() => regs.map(([t, id, r]) => { const rev = ++B.rev; q('INSERT INTO regs VALUES(?,?,?,?) ON CONFLICT(t,id) DO UPDATE SET rev=excluded.rev, j=excluded.j').run(t, id, rev, r ? JSON.stringify(r) : null); B.revs.set(t + ':' + id, rev); poe(t, id, r); poeMeta('rev', rev); return [t, id, rev]; }));
  B.le = (t, id) => t === 'cfg' ? (B.revs.has('cfg:cfg') ? B.S.cfg : null) : B.S[t][id];
  /* base é a rev que a pessoa tinha na tela; se outra pessoa mexeu depois, recusa */
  B.confere = (t, id, base) => { const a = B.revs.get(t + ':' + id) || 0; if (base != null && a !== base) throw new Conflito('Outra pessoa alterou este registro antes. A tela foi atualizada; confira e refaça a mudança.'); };
  B.troca = S => B.tx(() => { db.exec('DELETE FROM regs'); B.S = Exemplo.vazio(); B.revs = new Map(); const l = [['cfg', 'cfg', S.cfg]]; for (const t in B.S) if (t !== 'cfg') for (const id in S[t] || {}) l.push([t, id, { ...S[t][id], id }]); B.grava(l); poeMeta('epoca', crypto.randomUUID()); });
  B.audita = (quem, acao, det) => q('INSERT INTO auditoria(ts,quem,acao,det) VALUES(?,?,?,?)').run(new Date().toISOString(), quem, acao, det == null ? null : String(det).slice(0, 300));
  B.copia = (pasta, dia, guarda) => { fs.mkdirSync(pasta, { recursive: true }); const f = path.join(pasta, `pizzaria-${dia}.db`); if (!fs.existsSync(f)) db.prepare('VACUUM INTO ?').run(f); fs.readdirSync(pasta).filter(x => /^pizzaria-.*\.db$/.test(x)).sort().slice(0, -guarda).forEach(x => fs.unlinkSync(path.join(pasta, x))); };
  monta(); return B;
}
module.exports = { abre, Conflito };
