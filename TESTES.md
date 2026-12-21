# Testes — Conferência de Separação v6

## 1. Testes automáticos (já feitos)

Navegador Chromium no computador, tela de celular simulada, câmera simulada.
Resultado: **61 de 61 aprovados**. Não substituem o teste no aparelho real (seção 2).

| Item | O que foi testado | Resultado |
|---|---|---|
| 1 Vínculo EAN → SKU | escolher + voltar não vincula nem conta; confirmar vincula, conta e grava quem; EAN aprendido reconhecido no pedido seguinte; EAN de produto fora do pedido trava sem oferecer revincular; treino não vai pro cadastro real | ok |
| 1 Aba Códigos | prévia separa válidos, duplicados, conflitos e linhas inválidas; conflito só grava com escolha; corrigir e apagar com confirmação; prova antiga não muda | ok |
| 2 Quem conferiu | sem nome (ou só espaços) não começa nem fecha; sugestão visível, nunca preenchida escondida; troca registrada | ok |
| 3 Manual / digitado | "Outro" exige observação; 2ª tela de confirmação; nome do produto digitado é recusado; aviso de mais de 1 sem bipar; contagem separada na prova | ok |
| 4 Trava | aba, desfazer, voltar, cancelar, fotos, digitar, câmera, simular e manual não saem da trava; recarregar volta pra trava; botão visível sem rolar; quem liberou fica registrado; desfazer não apaga erro | ok |
| 5 Fotos | foto pela câmera do app, sem galeria; reserva por arquivo só se a câmera falhar, marcada "FOTO ENVIADA"; troca de foto registrada; sem as 2 fotos não fecha | ok |
| 6 Treino | formulário abre limpo; faixa de treino em todas as telas e na imagem; filtro separa treino; continuar/descartar ao reabrir | ok |
| 7 Prova e resumo | texto do WhatsApp = resumo = imagem (método por item, sem leitura, manuais com motivo, erros travados); "tudo bipado" só quando é verdade | ok |
| 8 Histórico e backup | busca por pedido e por data; cancelados ficam registrados; backup completo e só de códigos; restaurar com prévia; apagar tudo com opção separada pros códigos | ok |
| 9 Itens iguais | etiqueta parada 7 s = 1 unidade; etiqueta entrando e saindo 5 vezes = 5 unidades; a 6ª trava como unidade a mais | ok |
| 10 Offline e falha de câmera | depois do 1º acesso, sem internet: abre, confere, fotografa, gera prova e salva; sem câmera cai pra digitado e pra foto enviada | ok |

### Pedido por foto (v6)
Bateria de 8 imagens simuladas no computador, na resolução de câmera de celular:

| Imagem | Itens e quantidades | Nº do pedido |
|---|---|---|
| Lista em tabela fotografada torta, com sombra | 3 de 3 | certo |
| Foto de monitor (tela clara, reflexo, chuvisco) | 3 de 3 | certo |
| Foto de monitor no modo escuro | 3 de 3 itens; **quantidade não lida**, app avisa e põe 1 | errado (# virou 4) |
| Papel térmico apagado, fonte de impressora | 3 de 3 | certo |
| Papel com pouca luz e granulado | 3 de 3 | errado (# virou 1) |
| Foto de celular com app no modo escuro | **1 de 2 (faltou um item)** | não lido |
| Etiqueta estilo marketplace fotografada | 2 de 2 | errado (# virou 4) |
| Print de tela do app do pedido | 3 de 3 | não lido |

**Total: itens 20 de 22 (91%); nº do pedido 3 de 7.** A revisão é obrigatória e avisa:
- "Quantidade não encontrada (coloquei 1)" quando não acha a quantidade;
- "O papel diz N itens no total, mas li M" quando o documento traz total;
- "Leitura fraca" nas linhas com pouca nitidez e "confira o nº do pedido" sempre.

Com códigos cadastrados na aba Códigos, o app corrige SKU e nome lidos com erro pelo mais parecido do cadastro.

### Pedido pelo QR / código de barras (v7)
Câmera simulada com o código na frente: **10 de 10 aprovados**.
- QR com os itens (texto `SKU; nome; qtd` e formato curto `4412|SKU*2|SKU*1`) preenche o pedido sem importar nada.
- Código de barras com o nº do pedido, chave da NF-e (DANFE) e QR de etiqueta com nº de envio acham o pedido nos Pedidos do dia.
- Pedido já conferido avisa "envio em dobro"; código desconhecido avisa e não inventa itens.
- Prova registra de onde veio a lista.
- No iPhone o leitor de QR usa ZXing + jsQR (o ZXing sozinho perdeu um QR pequeno no teste).

### QR com SKU, EAN e descrição + gerador (v8)
**9 de 9 aprovados** (câmera simulada):
- Importação com cabeçalho em qualquer ordem e coluna EAN; nº de envio vira apelido do pedido.
- Folha gerada com 3 pedidos; o QR gerado é lido de volta com SKU, EAN, descrição e quantidade.
- EAN do QR conta direto, sem cadastro; EAN fora do pedido trava na hora; item sem EAN pede vínculo como antes.
- QR de 22 itens lido, inclusive sem BarcodeDetector (caminho do iPhone).
- Impressão: 2 por linha em A4; QR grande ocupa a linha inteira.

## 2. Teste no aparelho real (falta fazer)
- [ ] Imprimir a folha de QR (impressora comum e térmica) e ler no iPhone a 20–30 cm; anotar o maior pedido que ainda lê.
- [ ] Ler QR / código: etiqueta do marketplace, DANFE e QR na tela de outro aparelho, com e sem Pedidos do dia importados.
- [ ] Ler pedido por foto: lista impressa, etiqueta do marketplace e print do app do marketplace. Anote quantas linhas precisaram de correção.

Abra https://samucawillian-blip.github.io/conferencia-separacao/ no celular. Marque cada célula: ✅ funcionou · ⚠️ funcionou com dificuldade · ❌ não funcionou.

| Situação | iPhone Safari | Android Chrome |
|---|---|---|
| Permissão da câmera aparece depois da explicação do app | | |
| Etiqueta impressa Code 39 (treino), luz normal | | |
| Etiqueta impressa, pouca luz | | |
| Etiqueta mostrada na tela de outro celular | | |
| EAN-13 de produto real (embalagem) | | |
| Código interno da loja (SKU impresso) | | |
| 5 unidades iguais em sequência (contagem certa) | | |
| Foto da caixa aberta e fechada pela câmera do app | | |
| Modo avião depois do 1º acesso: fluxo completo fecha e salva | | |
| Compartilhar imagem da prova (WhatsApp) | | |
| Baixar imagem da prova | | |
| Backup e restauração dos códigos | | |
| Adicionar à tela de início e abrir como app | | |

## 3. Bateria final antes do piloto com lojista

10 pedidos de teste, pedido por SKU e etiqueta por EAN. Ao longo da bateria, pelo menos: 1 item errado de propósito por pedido, 1 unidade a mais, 1 manual com motivo e 1 código digitado.

| Pedido | Unidades | Bipadas | Digitadas | Sem bipar | Erros pegos pela trava | Vínculos novos (certos/errados) | Tempo |
|---|---|---|---|---|---|---|---|
| 1 | | | | | | | |
| 2 | | | | | | | |
| 3 | | | | | | | |
| 4 | | | | | | | |
| 5 | | | | | | | |
| 6 | | | | | | | |
| 7 | | | | | | | |
| 8 | | | | | | | |
| 9 | | | | | | | |
| 10 | | | | | | | |

**Critério de decisão**
- % bipado = bipadas ÷ unidades. Meta: **acima de 80%**.
- **Abaixo de 50%**: é checklist, não poka-yoke. Revisar câmera e cadastro de códigos antes de prometer trava pro lojista.
- Qualquer vínculo EAN → SKU errado: revisar a tela de confirmação antes do piloto.

## v9 · QR com texto do pedido e QR do item na bipagem

| Caso | Resultado |
|---|---|
| QR gerado pelo app (`P:` + `SKU;EAN;nome;qtd`) | PASS |
| QR com o texto do pedido (cabeçalho, cliente, colunas por espaço) | PASS · rótulos ignorados, SKU/EAN/qtd certos |
| Mesmo texto com colunas por tab | PASS |
| Texto do pedido com 2 itens e preços | PASS · qtd 2 e 1, preço não vira quantidade |
| QR do item (`SKU;EAN;nome;qtd`) lido na bipagem | PASS · conta 1 de 1 |
| QR do item com texto solto ("nome SKU EAN") na bipagem | PASS |
| QR de item de outro produto na bipagem | PASS · trava "Item errado" |
| Suítes anteriores (v8 9/9, v7 10/10, treino 24/24, real 30/30) | PASS |
