'use strict';
const path = require('node:path'), { cria } = require('./app.js');
cria(process.env).then(({ srv, B, ifood, hoje }) => {
  const porta = +(process.env.PORT || 8080); srv.listen(porta, '0.0.0.0', () => console.log('Pizzaria no ar, porta ' + porta)); ifood.liga();
  /* cópia diária ao lado do banco, guardando as 14 últimas; no ambiente de testes não há o que guardar */
  if (process.env.AMBIENTE !== 'teste') { const copia = () => { try { B.copia(path.join(path.dirname(process.env.BANCO || path.join(__dirname, '..', 'dados', 'x')), 'copias'), hoje(), 14); } catch (e) { console.error('Cópia diária falhou:', e.message); } }; copia(); setInterval(copia, 36e5).unref(); }
  const fim = () => { ifood.desliga(); srv.close(() => { B.db.close(); process.exit(0); }); srv.closeIdleConnections(); setTimeout(() => process.exit(0), 8000).unref(); };
  process.on('SIGTERM', fim); process.on('SIGINT', fim);
}).catch(e => { console.error(e.message); process.exit(1); });
