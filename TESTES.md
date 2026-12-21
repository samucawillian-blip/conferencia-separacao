# Testes — Conferência de Separação v5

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

### Pedido por foto (v5)
| Teste | Resultado |
|---|---|
| Lista de separação em tabela, imagem limpa | 3 de 3 itens, quantidades e nº do pedido certos |
| A mesma lista fotografada torta, com sombra e ruído | 3 de 3 itens certos |
| Etiqueta estilo marketplace (nome, SKU e quantidade em linhas separadas) | 2 de 2 itens certos |
| Mesma etiqueta fotografada | itens certos; **nº do pedido lido errado** (# virou 4) e aviso de leitura fraca |
| Print de tela de pedido ("2x Camiseta…") | 3 de 3 itens certos, sem SKU |
| Sem internet depois do 1º uso | leu normalmente |
| Prova e resumo | trazem "Lista de itens lida por foto do pedido e revisada por Ana" |

Tudo em imagens geradas no computador. Foto real de papel amassado, impressora térmica fraca e DANFE ainda não foram testadas.

## 2. Teste no aparelho real (falta fazer)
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
