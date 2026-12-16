# Testes preservados do frontend

**Login offline — 29/11/2026:** execute `node tests/visual-journey.mjs --offline-login` para a jornada Electron/SQLite/DPAPI/IPC com concessão assinada de 7 dias, reinício, senha incorreta, entrada sem rede, venda e envio posterior. Evidências em `artifacts/login-offline-2026-11-29`. O instalador só é gerado ao final; sua validação isolada usa `tests/test-offline-installer.ps1`. [Checklist](../../CHECKLIST-2026-11-29-login-offline.md).

**Atualização — 29/11/2026:** 74 testes do frontend aprovados na atualização visual do Electron. As expectativas antigas de confirmação remota do catálogo foram revistas para D37: gravação local, sem envio síncrono; revisão explícita e idempotência continuam cobertas. [Checklist](../../CHECKLIST-2026-11-29-interface-electron-demo.md) · [Evidências](../../docs/interface-electron-demo-evidencias.md). Os números e roteiros de simulação abaixo registram a entrega visual anterior.

Os novos testes de integração usam o host Electron e SQLite/IPC reais com servidor de QA controlado. Não usam `.env` da loja, não precisam de MySQL e não geram instalador. Requerem Node 24.16, dependências instaladas e builds do frontend e do serviço local disponíveis.

Execute nesta pasta de projeto (`front-Venprox`):

```powershell
node tests/visual-journey.mjs
node tests/visual-journey.mjs --scale=1.25
node tests/visual-journey.mjs --scale=1.5
node tests/first-run.mjs
```

As escalas 125%/150% usam métricas emuladas do Chromium e conferem o `devicePixelRatio`; não mudam o DPI do Windows. Perfil, SQLite e servidor de QA são temporários e separados da instalação real. Capturas e provas ficam em `../artifacts/interface-demo-2026-11-29/`. `--baseline` é reservado à comparação com o pacote estável arquivado e deve ser usado com `VENPROX_PACKAGE_DIRECTORY` apontando para aquele pacote; não o confundir com o código atual.

Após o **único empacotamento final**, o teste de instalador é:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File tests/test-visual-installer.ps1
```

Ele usa a opção isolada já prevista no instalador, confere hashes de todos os arquivos instalados, testa primeiro uso/reabertura e a jornada no pacote efetivamente instalado, reinstala e desinstala o ambiente de QA. Compara configuração e registro reais antes/depois e não cria atalhos reais do usuário. Não executar empacotamento como pré-requisito de cada tela; esta atualização só produz EXE após concluir a implementação.

As pastas de testes e de capturas foram mantidas para revisão futura, conforme solicitado. Os testes usam dados fictícios e não acessam serviços ou arquivos de uma loja.

Execute dentro de `front-Venprox`:

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run lint
```

Para executar somente os modelos das T23/T24:

```powershell
node --test tests/sync.test.mjs tests/recovery.test.mjs
```

São 50 testes de modelo nesta entrega: caixa, clientes/fiado, estoque, lembretes, relatórios, preferências, envios e recuperação. Eles verificam regras de estado; a conferência visual e de teclado abaixo é manual no navegador. Não há suíte automatizada de interação com o navegador nesta pasta.

## T23 — roteiro de conferência visual

1. Em Configurações → Envio e dados, abrir Detalhes de envio e suporte. O serviço real deve permanecer não conectado.
2. Percorrer os cenários do seletor. Sem conexão mantém pendências; leitura indisponível mostra desconhecidas; vazio é identificado como exemplo.
3. Marcar falha na próxima consulta e consultar. Conferir carregamento e erro, com o resultado anterior preservado. Desmarcar e tentar novamente.
4. No conflito, abrir a revisão, usar Tab/Shift+Tab, conferir o bloqueio sem o checkbox, registrar a revisão e confirmar que nenhuma pendência desapareceu. Escape fecha e devolve o foco.
5. Em autorização expirada, simular tentativa de renovação. Não solicitar senha nem anunciar autorização renovada.
6. Expandir Detalhes para suporte e selecionar o resumo. Conferir que não inclui clientes ou credenciais.
7. Voltar às Configurações: foco no botão de envio; rascunho de preferências preservado.

## T24 — roteiro de conferência visual

1. Em Configurações → Envio e dados, abrir o assistente. A origem inicial deve ser Usar dados deste computador. As setas navegam entre os rádios.
2. Selecionar backup e percorrer outra loja, versão incompatível, dados ilegíveis, indisponibilidade e origem vazia. Validar cada opção: todas devem bloquear a conclusão, preservando a base em uso.
3. Na origem nuvem, conferir o corte e o aviso de que só contém o que foi recebido; pendências locais são desconhecidas.
4. Simular falha na preparação e repetir sem falha. Conferir progresso, erro e nova tentativa.
5. Validar uma origem saudável e tentar concluir sem as duas conferências. Deve aparecer uma orientação. Marcar ambas e concluir.
6. Navegar às Configurações durante a validação e retornar. A etapa continua na mesma sessão. Recarregar reinicia toda a demonstração.
7. Conferir caixa e terminal deve abrir a página Caixa, sem abrir sessão automaticamente ou gerar movimentos.
8. Conferir que vendas, produtos, clientes, saldos e impressões não foram refeitos ou substituídos. O assistente valida apenas uma prévia isolada.

## Layout e evidências

Conferidos 1366×768, 1920×1080 e largura de 375 px. Página sem excesso de largura; modal com conteúdo rolável e ações acessíveis. Escala física do Windows e periféricos precisam de conferência presencial.

Capturas preservadas em `../artifacts/t23-envios.jpg`, `../artifacts/t24-recuperacao.jpg` e `../artifacts/t24-conclusao.jpg`. As evidências anteriores também foram mantidas. A simulação não valida sincronização, backup, restauração, autenticação ou durabilidade reais.

## Buscas e listas — 29/11/2026

`node tests/visual-journey.mjs --search-lists` estende a jornada offline com contagem de chamadas IPC, mínimo de 3 caracteres, ausência de catálogo inicial, resultado/seleção de cliente, duplo clique e setas nas listas. Evidências em `artifacts/buscas-listas-2026-11-29`. A instrumentação fica somente no processo de QA; nenhuma senha é registrada. `tests/test-buscas-installer.ps1` valida a instalação/reinstalação/desinstalação isoladas do pacote final e chama os runners com esse modo. [Execução](../../docs/buscas-listas-execucao.md).

## Clientes e login — 29/11/2026

`node tests/visual-journey.mjs --login-ux` verifica botão compacto/fechamento da busca, ausência de paginação, hover do X, GET health antecipado sem bloquear formulário, recusa de salvar antes de autenticar, dados lembrados criptografados, preenchimento após reiniciar e exclusão ao desmarcar. Inclui a jornada offline e de buscas anterior. Evidências em `artifacts/clientes-login-2026-11-29`. Instalação isolada: `tests/test-clientes-login-installer.ps1`. Teste nativo de DPAPI/escopo/remoção e health: `backVenprox/tests/login-preferences.test.ts`.

## Histórico de Vendas e ícone — 30/11/2026

`node tests/visual-journey.mjs --history-ux` inclui os modos anteriores e verifica busca global por número/produto/operador, foco durante pesquisa, pagamento misto com ícone, ausência de resultados para outro meio, ordenação, prévia de itens, espaço do Papel e chevron de selects. Evidências em `artifacts/vendas-2026-11-30`. `tests/test-history-installer.ps1` instala/reinstala em QA isolado, verifica hashes e ícones dos dois atalhos criados apenas no diretório de QA, executa a jornada instalada e desinstala preservando configuração/registro reais. Backend: `tests/history-performance.test.ts` usa 5.001 vendas/20.004 itens e verifica cursores, escopo, filtros e três consultas por página; `tests/reads.test.ts` verifica também a API/MySQL reais. [Execução](../../docs/vendas-icone-execucao.md).

## Catálogo, Clientes e limites — 30/11/2026

`node tests/visual-journey.mjs --catalog-ux --offline-login` verifica máscara de telefone por digitação/colagem, armazenamento sem máscara, rejeição de telefone excedente pela fronteira nativa, limites dos formulários, altura de 40 px nos filtros, alinhamento/espaço de 8 px entre Editar e Fiado, ordenação por nome/preço e limpeza de todos os filtros ao retornar a Vendas, inclusive filtros persistidos pela versão anterior. A jornada usa dados isolados e continua pelos fluxos de venda offline, reenvio, caixa e comprovante. Evidências: `artifacts/catalogo-clientes-limites-2026-11-30/source`. `tests/test-catalog-installer.ps1` confere instalação/reinstalação, hashes, atalhos em QA, primeiro uso, jornada do catálogo com login offline e desinstalação, preservando configuração e registro reais. A jornada empacotada fica em `artifacts/catalogo-clientes-limites-2026-11-30/installed` e a prova do instalador em `installation`.

Nomes/títulos: 100; telefone: 15 (máscara brasileira ocupa até 15 caracteres, armazenamento apenas com dígitos); código interno: 64; e-mail: 254; busca: 120; observações: 2000; senha: 128. Cada código de barras aceita até 53 dígitos, com até 10 por produto (campo agregado de 548 caracteres). Referência: [EAN/UPC mais usados](https://support.gs1.org/support/solutions/articles/43000734137-what-is-the-gs1-barcode-commonly-used-for-trade-item-identification-) e [GS1-128, até 48 caracteres](https://support.gs1.org/support/solutions/articles/43000734455/), mais 10%, arredondado para 53. Este cadastro continua usando códigos numéricos lineares.

Backend: `tests/business.test.ts` cobre criação/edição nos limites e paginação global em quatro ordens, com filtros e empates de preço, sobre 60 produtos. `tests/contracts.test.ts` verifica os limites nos schemas HTTP/IPC. Escritas novas, importação e patches de revisão seguem os novos limites; leitura e recebimento de fatos históricos preservam os limites antigos para receber pendências de terminais anteriores. Não há migração de banco nesta alteração. Os testes de MySQL dependem do ambiente de integração e são ignorados quando ele não está configurado.


## Fiado persistente e teste local do Electron — 30/11/2026

Em `C:\Musicas\pdv-Venprox\backVenprox`, execute `npm run desktop:dev`. O comando compila frontend/backend e abre o Electron sem empacotar instalador. Não há recarga automática: após mudar código, feche a janela e execute novamente. Usa a configuração do PDV instalado em `%LOCALAPPDATA%/Venprox/config/local.env`; na ausência dela, usa `.env.local.b04`. Um arquivo explícito pode ser passado com `npm run desktop:dev -- "C:\caminho\local.env"`. Não execute duas versões sobre o mesmo banco.

O Fiado usa a migração 19 no SQLite e no MySQL: livro imutável, saldo, histórico com 50 lançamentos por página, aumento/redução, recebimento parcial/total, caixa opcional e reversão integral com compensação na sessão atual. Valores em centavos; motivo até 300 caracteres; nenhuma venda/baixa de estoque é criada. Edição do cliente preserva o contexto do Fiado. A permissão `credit.manage` controla os lançamentos; consultas exigem `catalog.read`; a web consulta o recebido pela loja e as mutações são locais.

A abertura do código novo migra o SQLite, criando backup antes da alteração. O EXE anterior não reconhece schema 19: após testar sobre os dados reais, continue pelo modo local até gerar o EXE atualizado. Para sincronizar, publique primeiro o backend novo. No perfil Render atual (`REQUIRE_RESTRICTED_SQL=false`), a API aplica automaticamente a migração 19 no MySQL existente antes de iniciar HTTP; confira `DEPLOY-RENDER.txt` do ZIP. Os saldos offline refletem os fatos conhecidos no terminal; reduções/reversões concorrentes incompatíveis são retidas como conflito para revisão, sem aceitar dívida negativa no servidor.

`node tests/visual-journey.mjs --credit-ux --offline-login` valida gravação sem rede, recebimento sem caixa, abertura de caixa preservando campos, Pix, reversão, quitação, edição de cliente, recarga e reenvio. Evidências em `artifacts/fiado-2026-11-30/source`. Backend: `tests/credit.test.ts`, `tests/credit-sync.test.ts` e `tests/credit-migration.test.ts` verificam SQLite/MySQL, replay, concorrência, rollback, snapshots e retomada de migração interrompida. `tests/desktop-dev.test.ts` verifica o comando local e a liberação do bloqueio do SQLite.


## Correção de inicialização na Render — 30/11/2026

A falha após build bem-sucedido foi reproduzida com MySQL no schema 17 e código exigindo 19. A correção preserva `render.yaml`, o Build Command e o Start Command anteriores. A API agora confere a identidade da loja e, no perfil SQL único da homologação, usa o migrador existente para aplicar pendências, com exclusão mútua, cópia anterior e checkpoints retomáveis; em seguida valida o schema e abre HTTP. Nenhuma instalação, usuário ou chave é recriada. Com SQL restrito ou `MYSQL_AUTO_MIGRATE=false`, o boot conserva a validação sem executar DDL. Os logs informam `database_prepare`, `database_ready` e códigos seguros de persistência.

`backVenprox/tests/render-upgrade.test.ts` inicia o processo real da API compilada em produção contra MySQL descartável 17, reproduz a recusa com migração desativada, verifica atualização automática para 19, preservação de clientes/caixa/usuários/política offline, login do usuário existente, SPA, health e consulta do Fiado. Também verifica identidade divergente recusada antes de alteração, reinício sem reaplicar migração e backup 19 sem tabela temporária de upgrade. `VENPROX_RENDER_PACKAGE_DIRECTORY` aponta o teste para um ZIP extraído/compilado. O banco remoto real foi consultado somente para diagnóstico; a migração real ocorrerá no próximo deploy do pacote corrigido.


## Vendas, estoque e hierarquia do caixa — 15/12/2026

- `npm test`: inclui recusa definitiva de saldo que libera a tentativa antiga e resposta incerta que conserva o mesmo ID/corpo.
- `node tests/sales-stock-ux.mjs`: interface conectada com bridge isolada; Adicionar/avulso, teclado, busca e ajuste de estoque, recusa seguida de troca de produto e larguras de 375 a 1920 px. `VENPROX_UX_EVIDENCE` escolhe a pasta das capturas.
- `node tests/cash-layout-ui.mjs`: valida também o destaque azul das vendas brutas da sessão do caixa aberto e a linha de dinheiro físico com tamanho comum; `VENPROX_PART4_EVIDENCE` escolhe a pasta de evidências.
- Em `backVenprox`, `node scripts/test-sales-stock-ux.mjs` usa Electron, preload, IPC, serviço local e SQLite reais, com HTTP de autenticação e dados descartáveis. Requer builds dos dois projetos. `VENPROX_PACKAGE_DIRECTORY` aponta para o pacote Windows e `VENPROX_NATIVE_EVIDENCE` para a saída. Não usa dados da instalação de trabalho.

O resumo agora retorna `today_sales` junto dos totais da sessão: vendas do terminal atual entre as duas meias-noites do dia atual no fuso da sessão, inclusive outras sessões desse dia. Soma o valor final das vendas, antes de restituições e sem recebimentos de fiado; os descontos da venda já estão aplicados. O destaque de vendas brutas e os demais totais do caixa usam a sessão inteira, inclusive quando ela foi aberta em dias anteriores. O campo diário permanece na API como informação separada. Não há migração de banco.

Revisão após instalação: o destaque usa `gross_sales_cents` da sessão, inclusive após meia-noite; `today_sales` continua disponível na API sem determinar esse valor. `QueryStatus` reserva espaço para mensagens neutras de consulta, com avisos somente para consulta falha/desatualizada. O carregador compartilhado mantém sua altura; `useData` conserva a tabela na atualização da mesma consulta, inclusive em falha, sem reaproveitar resultados de filtros diferentes por padrão.


## Histórico de caixas com bruto em destaque — 15/12/2026

`cash-layout-ui.mjs` verifica coluna de bruto como valor principal, dinheiro secundário, abertura/fechamento, total no detalhe, paginação, compatibilidade com resposta sem bruto e ausência de mutações na web. `backVenprox/tests/cash-history.test.ts` verifica agregado por sessão, venda de 13 itens acima de R$ 10 mil, pagamentos mistos, sessão noturna, fiado separado, restituições, ajustes, escopo e cálculo agrupado para a página. `test-sales-stock-ux.mjs` valida também fechamento e histórico/detalhe com Electron/SQLite reais de QA.

## Relatórios: período inicial do dia atual — 15/12/2026

Após `npm run build`, execute `node tests/reports-period-ui.mjs`. A jornada usa a interface conectada, uma bridge isolada e relógio controlado: ignora o período legado de 11–12/12, inicia ambas as datas no dia local, confere a consulta em UTC correspondente, permite intervalo manual inclusivo e rejeita datas invertidas sem chamada. Confere retorno de outra seção, recarga e entrada após meia-noite; seleção/paginação antigas do gráfico não restringem a consulta nova. `VENPROX_REPORT_EVIDENCE` escolhe a pasta da captura e do resultado JSON. Não acessa banco operacional.
