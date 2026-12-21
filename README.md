# Conferência de Separação

App de celular pra conferir pedidos antes de fechar a caixa: bipe item por item com a câmera, o item errado trava a tela e a prova sai com foto da caixa aberta e fechada.

**Abrir:** https://samucawillian-blip.github.io/conferencia-separacao/

## Como funciona
1. **Pedido**: informe quem está conferindo (obrigatório) e cole os itens (`código; nome; quantidade`) ou importe um CSV, ou toque em **Ler QR / código do pedido**: QR com os itens preenche direto; código de barras ou QR só com o número (pedido, envio, chave da NF-e) puxa o pedido da lista **Pedidos do dia**, importada do seu sistema (`pedido; SKU; nome; quantidade; outros códigos`). Pedido já conferido avisa envio em dobro. Em **Pedidos do dia → Gerar QR dos pedidos** o app monta a folha com um QR por pedido (`P:nº` e uma linha `SKU;EAN;descrição;qtd` por item) pra imprimir ou mostrar na tela; com o EAN no QR, a bipagem funciona sem cadastro e código fora do pedido trava na hora. Ou toque em **Ler pedido por foto**: o app lê a lista de separação, a etiqueta ou o print do pedido no próprio celular, sem internet depois do 1º uso, e mostra os itens pra revisar antes de começar. A prova registra "lista lida por foto e revisada por [nome]". O treino tem um botão próprio e nunca vira prova.
2. **Conferir**: bipe com a câmera. Item fora do pedido ou unidade a mais trava a tela inteira até o botão de liberação. Recarregar, voltar, trocar de aba, desfazer, digitar ou confirmar manual não destravam.
3. **Código novo**: se o EAN da embalagem não está cadastrado, o app pergunta de qual item é e pede uma segunda confirmação antes de gravar o vínculo.
4. **Sem bipar**: digitado aceita só SKU ou EAN (nunca o nome). Confirmar sem bipar exige motivo e segunda confirmação. Tudo sai marcado na prova e no resumo.
5. **Fotos**: caixa aberta e caixa fechada pela câmera do app, com pedido, data, hora e fuso gravados. Se a câmera falhar, dá pra enviar arquivo, e a prova diz "foto enviada".
6. **Prova**: imagem e resumo em texto contam a mesma história: método por item, unidades sem leitura e erros travados.
7. **Histórico**: busca por pedido e data, filtro de treino e cancelados, registro interno, backup e restauração.

Resultados dos testes e checklist de campo: [TESTES.md](TESTES.md).

## Limites
- Etiqueta de marketplace e DANFE trazem só número, não os itens. Sem a lista **Pedidos do dia** importada, o código não tem de onde puxar o pedido.
- A leitura por foto lê papel e tela (inclusive modo escuro), mas erra: o nº do pedido (o # vira 4 ou 1), quantidade em coluna de tabela e, às vezes, pula uma linha. A revisão é obrigatória, o app avisa o que não achou, e quem conferiu responde por ela. Com os códigos da loja cadastrados, a leitura corrige SKU e nome pelo cadastro.
- Os dados ficam só no navegador do aparelho; não há servidor nem sincronização. Faça backup pela aba Histórico.
- A câmera exige HTTPS e não funciona dentro de iframes que bloqueiam câmera.
- Instale pelo menu do navegador ("Adicionar à tela de início") pra abrir como app e funcionar sem internet.

Arquivos estáticos, sem build. Leitor de código de barras: [ZXing](https://github.com/zxing-js/library) (Apache 2.0) em `vendor/`.
