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
