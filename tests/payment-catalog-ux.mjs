import assert from 'node:assert/strict';

export async function checkPaymentCatalog({page,capture,settle,inspect,checks,resize}) {
  await page.getByRole('link',{name:'Produtos',exact:true}).click();await settle();
  await page.getByRole('link',{name:'Gerenciar categorias',exact:true}).click();await settle();
  await page.getByRole('button',{name:'Nova categoria',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Nova categoria',exact:true});
  await dialog.getByLabel('Nome',{exact:true}).fill('Copos UX');await dialog.getByRole('button',{name:'Confirmar',exact:true}).click();await dialog.waitFor({state:'hidden'});await settle();
  const category=inspect("SELECT id FROM categories WHERE name='Copos UX'").id;
  await page.getByRole('dialog',{name:'Gerenciar categorias',exact:true}).getByRole('button',{name:'Concluir',exact:true}).click();await settle();
  await page.getByRole('button',{name:'Novo produto',exact:true}).click();
  const product=page.getByRole('dialog',{name:'Novo produto',exact:true}),name=product.getByLabel('Nome',{exact:true}),code=product.getByLabel('Código interno',{exact:true});
  await name.pressSequentially('copo');assert.equal(await code.inputValue(),'copo');
  await code.click();await code.press('End');await code.pressSequentially('-02');assert.equal(await code.inputValue(),'copo-02');assert.equal(await name.inputValue(),'copo');
  await name.fill('Copo UX');assert.equal(await code.inputValue(),'copo-02');
  await product.getByLabel('Categoria',{exact:true}).selectOption(category);await product.getByLabel('Preço (R$)',{exact:true}).fill('2,50');await capture('produto-codigo-independente.png');
  await product.getByRole('button',{name:'Confirmar',exact:true}).click();await product.waitFor({state:'hidden'});await settle();
  await page.getByLabel('Filtrar por categoria',{exact:true}).selectOption(category);await settle();
  assert.deepEqual(await page.locator('tbody .catalog-identity').allTextContents(),['Copo UX']);await capture('produtos-filtro-categoria.png');
  await page.getByLabel('Filtrar por categoria',{exact:true}).selectOption('none');await settle();assert.equal(await page.locator('tbody .catalog-identity').filter({hasText:'Copo UX'}).count(),0);
  await page.getByRole('button',{name:'Todos os produtos',exact:true}).click();await settle();assert.ok((await page.locator('tbody .catalog-identity').allTextContents()).includes('Copo UX'));
  checks.push('create_category_offline_product_code_mirror_independent_suffix_and_complete_category_filter');

  await page.getByRole('link',{name:'Caixa',exact:true}).click();await settle();
  const summary=page.locator('.cash-current-summary');
  await summary.getByRole('button',{name:'Suprimento',exact:true}).waitFor();
  assert.equal(await summary.getByRole('button',{name:'Sangria',exact:true}).isEnabled(),true);
  assert.equal(await summary.getByRole('link',{name:'Receber fiado',exact:true}).isVisible(),true);
  assert.equal(await page.locator('.cash-payments .cash-payment-row').count(),4);
  assert.equal(await page.locator('.cash-movements-panel').getByRole('button',{name:'Conferir e fechar',exact:true}).isEnabled(),true);
  await page.getByText('Dinheiro esperado na gaveta',{exact:true}).first().waitFor();await capture('caixa-tres-colunas.png');

  await page.getByRole('link',{name:'Contas a Pagar',exact:true}).click();await settle();
  await page.getByRole('button',{name:/Nova conta/}).click();await page.getByLabel('É recorrente?',{exact:true}).check();
  const frequency=page.locator('.reminder-repeat select'),interval=page.locator('#reminder-editor-interval');
  let a=await frequency.boundingBox(),b=await interval.boundingBox();assert.ok(Math.abs(a.y-b.y)<1);assert.ok(b.x>a.x+a.width);await capture('recorrencia-alinhada.png');
  const metrics=await page.context().newCDPSession(page);await metrics.send('Emulation.setDeviceMetricsOverride',{width:560,height:760,deviceScaleFactor:1,mobile:false});await page.evaluate(()=>new Promise(done=>requestAnimationFrame(done)));assert.ok(await page.evaluate(()=>innerWidth<=600));a=await frequency.boundingBox();b=await interval.boundingBox();assert.ok(b.y>=a.y+a.height);await capture('recorrencia-tela-pequena.png');
  await page.getByRole('button',{name:'Cancelar',exact:true}).click();await metrics.send('Emulation.clearDeviceMetricsOverride');await metrics.detach();await resize(1366,768);

  await page.getByRole('link',{name:'Relatórios',exact:true}).click();await settle();
  const grouping=page.getByLabel('Agrupar',{exact:true});
  assert.ok(parseFloat(await grouping.evaluate(node=>getComputedStyle(node).paddingLeft))>=8);assert.equal(await grouping.locator('..').evaluate(node=>getComputedStyle(node).gap),'8px');await grouping.scrollIntoViewIfNeeded();await capture('relatorios-agrupar-espacamento.png');
  checks.push('cash_three_columns_real_actions_four_methods_recurrence_responsive_and_report_select_spacing');

  await page.getByRole('link',{name:'Clientes',exact:true}).click();await settle();await page.getByRole('button',{name:'Fiado',exact:true}).click();await settle();
  const launch=async(reason)=>{await page.getByLabel('Motivo · obrigatório',{exact:true}).fill(reason);await page.getByRole('button',{name:'Salvar lançamento',exact:true}).click();await page.getByRole('dialog').waitFor({state:'hidden'});await settle();};
  await page.getByRole('button',{name:'Aumentar dívida',exact:true}).click();await page.getByLabel('Valor (R$) · obrigatório',{exact:true}).fill('4,00');await launch('Saldo para pagamento UX');
  await page.getByRole('button',{name:'Diminuir dívida',exact:true}).click();assert.equal(await page.getByLabel('Registrar no caixa',{exact:true}).isChecked(),true);await page.getByLabel('Valor (R$) · obrigatório',{exact:true}).fill('4,00');await launch('Pagamento de quatro reais UX');
  const payment=inspect("SELECT id FROM credit_entries WHERE reason='Pagamento de quatro reais UX'").id;
  assert.equal(inspect("SELECT SUM(amount_cents) AS n FROM cash_movements WHERE kind='sale' AND origin_id='"+payment+"'").n,400);
  await page.getByRole('link',{name:'Vendas',exact:true}).click();await settle();
  const paymentCustomer=inspect("SELECT c.name FROM customers c JOIN credit_entries e ON e.customer_id=c.id WHERE e.id='"+payment+"'").name;
  const paymentRow=page.locator('tbody tr').filter({hasText:'Pagamento - '+paymentCustomer}).filter({hasText:'R$ 4,00'});await paymentRow.waitFor();await capture('pagamento-fiado-na-lista-de-vendas.png');await paymentRow.locator('.sale-number').click();await settle();
  await page.getByRole('link',{name:'Reverter pelo fiado do cliente',exact:true}).waitFor();await page.getByText('Pagamento de quatro reais UX',{exact:true}).first().waitFor();await capture('pagamento-fiado-observacoes-e-reversao.png');
  assert.equal(await page.getByRole('button',{name:'Cancelar integralmente e restituir',exact:true}).count(),0);
  await page.getByRole('link',{name:'Voltar ao histórico',exact:true}).last().click();await settle();
  checks.push('decrease_four_reais_defaults_cash_one_sale_one_movement_note_and_credit_reversal_link');
  const row=page.locator('tbody tr').first();await row.waitFor();
  const consulted=await page.locator('.operational-history .real-coverage').innerText();
  await row.evaluate(node=>{window.__historyRow=node;window.__historyY=node.getBoundingClientRect().y;window.__historyShift=false;window.__historyObserver=new MutationObserver(()=>{if(document.body.innerText.includes('Carregando dados…')||!window.__historyRow.isConnected||Math.abs(window.__historyRow.getBoundingClientRect().y-window.__historyY)>1)window.__historyShift=true;});window.__historyObserver.observe(document.querySelector('.operational-history'),{childList:true,subtree:true});});
  await page.waitForTimeout(11000);
  assert.notEqual(await page.locator('.operational-history .real-coverage').innerText(),consulted);
  assert.equal(await page.evaluate(()=>{window.__historyObserver.disconnect();return window.__historyShift}),false);await capture('vendas-polling-sem-piscada.png');
  checks.push('pending_sales_background_polling_keeps_rows_and_table_position_for_two_cycles');
}
