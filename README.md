# Gestão da pizzaria

Pedidos e entregas, vendas, estoque, fichas técnicas, gastos, comparativos (quinzena, mês, ano), visão contábil (DRE, caixa, estimativa do Simples Nacional), usuários com senha e NFC-e.

Sem dependências: Node 24 (`node:http` e `node:sqlite`) no servidor e JavaScript puro na tela, sem etapa de build.

## Rodar
`ADMIN_SENHA=uma-senha-forte AMBIENTE=teste EXEMPLOS=sim node server/index.js` e abrir `http://localhost:8080` (usuário `dono`). Testes: `npm test`.

A pasta `public/` também funciona sozinha: dentro do Claude grava no banco da página; em hospedagem estática, no navegador. Nesses casos não há usuários nem NFC-e.

## Variáveis do servidor
| Variável | Para quê |
|---|---|
| `ADMIN_USUARIO`, `ADMIN_SENHA` | Primeiro acesso; só valem com o banco vazio |
| `BANCO` | Caminho do arquivo SQLite |
| `AMBIENTE=teste`, `EXEMPLOS=sim` | Ambiente de testes, já com dados fictícios |
| `FOCUS_TOKEN_HOMOLOGACAO`, `FOCUS_TOKEN_PRODUCAO` | Emissão da NFC-e pela Focus NFe |
| `IFOOD_CLIENT_ID`, `IFOOD_CLIENT_SECRET`, `IFOOD_MERCHANT_ID` | Recebimento automático do iFood |

**Dados.** No plano gratuito do Render não há disco: tudo volta aos exemplos a cada reinício. Para uso real, é preciso um plano com disco (comentado em `render.yaml`), `BANCO=/dados/pizzaria.db` e `AMBIENTE=producao`. Nesse modo há cópia diária em `copias/`, no mesmo disco; baixe também o backup em Configurações.

## Organização
| Arquivo | Papel |
|---|---|
| `public/calculo.js` | Custo médio, CMV, DRE, caixa, Simples |
| `public/pedidos.js` | Regras do pedido e validação dos registros, usadas na tela e no servidor |
| `public/plataformas.js` | Converte pedidos de iFood e 99Food |
| `public/dados.js` | Gravação e sincronização |
| `public/versoes.js` | Histórico de versões: acrescente uma entrada a cada mudança publicada |
| `public/app.js`, `telas.js`, `estilo.css`, `tema.js` | Telas |
| `server/app.js`, `banco.js`, `permissoes.js`, `senhas.js` | API, banco, perfis e senhas |
| `server/nfce.js`, `server/ifood.js` | Integrações |

## Decisões
- **Pedido concluído vira venda**, sempre com o mesmo identificador: repetir a operação não duplica. O estoque baixa nesse momento. Cancelar depois de feito pergunta se os insumos viram perda.
- **Conflito**: cada gravação informa a versão que estava na tela; se outra pessoa alterou antes, é recusada.
- **Permissões** são aplicadas no servidor; custo, resultado e endereço não chegam a quem não pode ver.
- **iFood**: o evento só é confirmado depois de o pedido estar gravado. Desconto bancado pela plataforma não reduz a venda. Exige homologação no portal do iFood e servidor sempre ligado. O código foi testado só com respostas simuladas.
- **99Food**: entrada manual ou simulada; a ligação automática depende da documentação e do credenciamento.
- **NFC-e**: resposta perdida deixa a nota "processando" e só permite consultar, para não emitir em duplicidade. NCM, CFOP, CSOSN e afins são informados pelo contador. IBS e CBS: exigidos a partir de 1º/3/2027 para o optante do Simples fora do regime regular (Ato Conjunto RFB/CGIBS nº 4/2026, art. 1º, § 1º, na redação do nº 27/2026).
- Compra de insumo não é despesa: vira custo quando é consumida, perdida ou acertada na contagem.
- Despesa mensal é distribuída pelos dias do mês, para as quinzenas serem comparáveis; período em andamento é comparado com o mesmo número de dias.
- O resultado usa o tributo estimado; o DAS pago entra só no caixa.
- Simples: LC 123/2006, art. 18, §§ 1º e 1º-A, e Anexo I; de 2027 em diante, LC 214/2025, Anexo XVIII. Não segrega receita monofásica ou com ST.
