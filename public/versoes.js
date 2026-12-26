/* Histórico de versões do sistema, mostrado em Configurações. A primeira da lista é a atual. */
(function (raiz) {
const V = [
  { v: '2.0.0', d: '2026-12-26', t: ['Pedidos com quadro de etapas, clientes, entregadores e taxa por bairro', 'Entrada de pedidos do iFood e do 99Food', 'Usuários com senha e permissões, na versão com servidor', 'NFC-e em simulação, preparada para o Paraná', 'Tema claro e escuro, botão de atualizar e exemplos a qualquer momento', 'Histórico de versões do sistema e das configurações'] },
  { v: '1.0.0', d: '2026-12-26', t: ['Painel, comparativos por quinzena, mês e ano, vendas, gastos, estoque, receitas e contábil'] }
];
if (typeof module !== 'undefined' && module.exports) module.exports = V; else raiz.Versoes = V;
})(typeof window !== 'undefined' ? window : globalThis);
