# ICANT

Projeto pronto para GitHub e Vercel.

## Correções desta versão

- O catálogo público não contém produtos fixos nem cópias em `localStorage`.
- A loja sempre consulta `/api/store` com cache desativado.
- Ao excluir um produto, o backend cria uma marca de exclusão antes de removê-lo fisicamente. Isso impede que o produto reapareça por atraso de consistência do Vercel Blob.
- O painel confirma a exclusão consultando o catálogo público.
- Itens removidos também são retirados de carrinhos antigos no navegador.
- O painel não possui link na loja e está protegido por senha + 2FA.

## Publicação na Vercel

1. Envie todo o conteúdo desta pasta para a raiz do repositório.
2. Na Vercel, abra `Storage`, crie um Blob **privado** e conecte-o ao projeto.
3. Faça um novo deploy para disponibilizar `BLOB_READ_WRITE_TOKEN`.
4. Ative o administrador master no endereço privado definido para o painel.

Não altere ou remova os arquivos dentro de `api/_lib` sem testar o fluxo de exclusão do catálogo.
