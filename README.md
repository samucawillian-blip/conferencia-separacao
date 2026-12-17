# Conferência de Separação

App de celular pra conferir pedidos antes de fechar a caixa: bipe item por item com a câmera, o item errado trava a tela e a prova sai com foto da caixa aberta e fechada.

**Abrir:** https://samucawillian-blip.github.io/conferencia-separacao/

## Como funciona
1. **Pedido**: cole os itens (`código; nome; quantidade`) ou importe um CSV. Pra treinar, use o pedido de exemplo e imprima as etiquetas.
2. **Conferir**: bipe com a câmera. Item fora do pedido ou unidade a mais trava a tela inteira até você tocar em "Tirei da caixa". Recarregar a página não destrava.
3. **Código novo**: se o código da embalagem (EAN) não bate com o SKU do pedido, o app pergunta de qual item ele é e guarda a resposta. A aba **Códigos** aceita cadastro em lote.
4. **Sem bipar**: só com um motivo, e fica marcado na prova.
5. **Fotos**: caixa aberta e caixa fechada, tiradas na hora, com pedido, data e hora gravados na imagem.
6. **Prova**: imagem pra compartilhar, resumo pro WhatsApp e **Histórico** salvo no aparelho.

## Limites
- Os dados ficam só no navegador do aparelho; não há servidor nem sincronização.
- A câmera exige HTTPS e não funciona dentro de iframes que bloqueiam câmera.
- Instale pelo menu do navegador ("Adicionar à tela de início") pra abrir como app e funcionar sem internet.

Arquivos estáticos, sem build. Leitor de código de barras: [ZXing](https://github.com/zxing-js/library) (Apache 2.0) em `vendor/`.
