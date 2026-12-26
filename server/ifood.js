'use strict';
/* Recebe pedidos do iFood pela Merchant API: consulta os eventos a cada 30 s, busca o pedido, grava e só então confirma o recebimento do evento.
   Só liga com IFOOD_CLIENT_ID, IFOOD_CLIENT_SECRET e IFOOD_MERCHANT_ID. Exige homologação no portal do desenvolvedor do iFood. */
const BASE = 'https://merchant-api.ifood.com.br';
function cria(env, app, busca) {
  busca = busca || fetch; let token = null, vale = 0, estado = { on: false, msg: 'Sem credenciais do iFood.' }, rodando = false, relogio = null;
  const { IFOOD_CLIENT_ID: id, IFOOD_CLIENT_SECRET: seg, IFOOD_MERCHANT_ID: loja } = env, tem = !!(id && seg && loja);
  async function acesso() {
    if (token && Date.now() < vale) return token;
    const r = await busca(BASE + '/authentication/v1.0/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grantType: 'client_credentials', clientId: id, clientSecret: seg }).toString(), signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error('credencial recusada (' + r.status + ')'); const j = await r.json(); token = j.accessToken; vale = Date.now() + Math.max(60, (j.expiresIn || 3600) - 300) * 1000; return token;
  }
  async function chama(metodo, rota, dados) { const r = await busca(BASE + rota, { method: metodo, headers: { Authorization: 'Bearer ' + await acesso(), 'Content-Type': 'application/json', 'x-polling-merchants': loja }, body: dados ? JSON.stringify(dados) : undefined, signal: AbortSignal.timeout(15000) }); if (r.status === 401) token = null; return r; }
  async function ciclo() {
    if (!tem || rodando) return; rodando = true;
    try {
      const r = await chama('GET', '/events/v1.0/events:polling'); if (r.status !== 200 && r.status !== 204) throw new Error('consulta recusada (' + r.status + ')');
      const evs = r.status === 200 ? await r.json() : [], ok = [];
      evs.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
      for (const e of evs) {
        try { if (!app.eventoVisto(e.id)) { if (e.code === 'PLC') { const d = await chama('GET', '/order/v1.0/orders/' + encodeURIComponent(e.orderId)); if (!d.ok) throw new Error('pedido ' + d.status); app.recebeIfood(await d.json()); } else if (e.code === 'CAN') app.cancelaIfood(e.orderId); app.marcaEvento(e.id); } ok.push({ id: e.id }); } catch (x) { console.error('iFood, evento não processado:', x.message); }
      }
      if (ok.length) await chama('POST', '/events/v1.0/events/acknowledgment', ok);
      for (const f of app.filaIfood()) { let bem = false; try { const p = await chama('POST', `/order/v1.0/orders/${encodeURIComponent(f.ext)}/${f.acao}`); bem = p.ok || (p.status >= 400 && p.status < 500 && ![401, 408, 429].includes(p.status)); if (bem && !p.ok) console.error('iFood recusou', f.acao, p.status); } catch (x) { } app.baixaFila(f.n, bem); if (!bem) break; }
      estado = { on: true, msg: 'Conectado ao iFood.', em: new Date().toISOString() };
    } catch (e) { estado = { on: false, msg: 'iFood: ' + e.message, em: new Date().toISOString() }; } finally { rodando = false; }
  }
  return { tem, ciclo, estado: () => estado, liga() { if (tem && !relogio) { relogio = setInterval(ciclo, 30000); ciclo(); } }, desliga() { clearInterval(relogio); relogio = null; } };
}
module.exports = { cria };
