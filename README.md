# Gestão da pizzaria

Vendas, gastos, estoque, fichas técnicas, comparativos (quinzena, mês, ano) e visão contábil (DRE, fluxo de caixa e estimativa do Simples Nacional).

Página estática em `public/`, sem etapa de build. Dentro do Claude os dados ficam no banco da página; publicada em outro endereço, ficam no navegador (`localStorage`), com backup em arquivo.

| Arquivo | Papel |
|---|---|
| `calculo.js` | Regras de cálculo, sem tela: custo médio, CMV, DRE, caixa, Simples |
| `dados.js` | Gravação e sincronização |
| `exemplo.js` | Cardápio-modelo e demonstração fictícia |
| `app.js`, `estilo.css` | Telas |

## Decisões de cálculo
- Compra de insumo não é despesa: vira custo quando é consumida (ficha técnica), perdida ou acertada na contagem.
- Despesa marcada como mensal é distribuída pelos dias do mês, para as quinzenas serem comparáveis.
- Período em andamento é comparado com o mesmo número de dias do período anterior.
- O resultado usa o tributo estimado; o DAS pago entra só no caixa, para não contar duas vezes.
- Simples: LC 123/2006, art. 18, §§ 1º e 1º-A, e Anexo I; de 2027 em diante, LC 214/2025, Anexo XVIII. Não segrega receita monofásica ou com ST.

## Testes
`node --test test/*.test.js`
