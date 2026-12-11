import assert from 'node:assert/strict';

export async function checkCatalog({page,capture,settle,checks}) {
  const controls=page.locator('.operational-catalog .real-filters');
  const boxes=await Promise.all([controls.locator('.search-field'),controls.locator('select'),controls.getByRole('button',{name:'Atualizar',exact:true})].map(node=>node.boundingBox()));
  for(const box of boxes){assert.ok(Math.abs(box.height-40)<1);assert.ok(Math.abs(box.y-boxes[0].y)<1);}
  const buttons=page.locator('.customer-row-actions').first().getByRole('button');
  const [edit,credit]=await Promise.all([buttons.nth(0).boundingBox(),buttons.nth(1).boundingBox()]);
  assert.ok(Math.abs(edit.height-credit.height)<1);assert.ok(Math.abs(edit.y-credit.y)<1);assert.ok(credit.x-edit.x-edit.width>=7.9);
  await capture('clientes-alinhamento.png');

  await page.getByRole('button',{name:'Novo cliente',exact:true}).click();
  const name=page.getByRole('dialog').getByLabel('Nome',{exact:true});
  assert.equal(await name.getAttribute('maxlength'),'100');
  await name.fill('A'.repeat(101));assert.equal((await name.inputValue()).length,100);
  const phone=page.getByLabel('Telefone (opcional)',{exact:true});
  assert.equal(await phone.getAttribute('maxlength'),'15');
  await phone.pressSequentially('11988887777');assert.equal(await phone.inputValue(),'(11) 98888-7777');
  await phone.fill('1133334444');assert.equal(await phone.inputValue(),'(11) 3333-4444');
  await phone.fill('(11) 98888-7777');assert.equal(await phone.inputValue(),'(11) 98888-7777');
  assert.equal(await page.getByLabel('E-mail (opcional)',{exact:true}).getAttribute('maxlength'),'254');
  await capture('novo-cliente-mascara-limites.png');
  await page.getByRole('dialog').press('Escape');
  const rejected=await page.evaluate(()=>window.venprox['customers.createMinimal']({intention_id:crypto.randomUUID(),id:crypto.randomUUID(),input:{name:'Inválido',phone:'1'.repeat(16)}}));
  assert.ok(rejected.error,'Native boundary must reject an oversized phone');
  checks.push('customer_mask_paste_typing_limits_native_rejection_and_aligned_actions');

  await page.getByRole('link',{name:'Produtos',exact:true}).click();await settle();
  const order=page.getByRole('combobox',{name:'Ordenar catálogo',exact:true});
  const names=()=>page.locator('tbody .catalog-identity').allTextContents();
  const original=await names();assert.ok(original.length>=2);
  await order.selectOption('name_desc');await settle();assert.deepEqual(await names(),[...original].reverse());
  await order.selectOption('price_desc');await settle();
  assert.equal((await names())[0],'Produto unidade QA');
  await order.selectOption('price_asc');await settle();assert.equal((await names())[0],'Café teste offline');
  await capture('catalogo-ordenado.png');
  await page.getByRole('button',{name:'Novo produto',exact:true}).click();
  assert.equal(await page.getByLabel('Código interno',{exact:true}).getAttribute('maxlength'),'64');
  assert.equal(await page.getByLabel('Códigos de barras separados por vírgula (opcional)',{exact:true}).getAttribute('maxlength'),'548');
  await page.getByRole('dialog').press('Escape');
  checks.push('catalog_name_and_price_order_reaches_native_service');
  await page.getByRole('link',{name:'Clientes',exact:true}).click();await settle();
}

export async function checkSalesReset({page,capture,settle,checks}) {
  await page.getByLabel('De (UTC)',{exact:true}).fill('2000-01-01');
  await page.getByLabel('Até (UTC)',{exact:true}).fill('2000-01-02');
  await page.getByLabel('Buscar venda',{exact:true}).fill('pesquisa inexistente');
  await page.getByLabel('Pagamento das vendas',{exact:true}).selectOption('credit');
  await page.getByLabel('Situação das vendas',{exact:true}).selectOption('reversed');await settle();
  await page.getByRole('link',{name:'Clientes',exact:true}).click();await settle();
  // Simulate a persisted filter left by the previous application version.
  await page.evaluate(()=>{
    const profile=Object.keys(localStorage).find(key=>key.endsWith(':profile'));
    if(!profile)throw new Error('Missing isolated QA profile');
    localStorage.setItem(profile.slice(0,-'profile'.length)+'sales-filters',JSON.stringify({period:'2000-01-01',until:'2000-01-02',q:'pesquisa antiga',payment:'credit'}));
  });
  await page.getByRole('link',{name:'Vendas',exact:true}).click();await settle();
  for(const label of ['De (UTC)','Até (UTC)','Buscar venda','Pagamento das vendas','Situação das vendas','Caixa do histórico'])assert.equal(await page.getByLabel(label,{exact:true}).inputValue(),'');
  await page.locator('a[id^="sale-link-"]').first().waitFor();
  assert.equal(await page.evaluate(()=>Object.keys(localStorage).some(key=>key.endsWith(':sales-filters'))),false);
  await capture('vendas-filtros-limpos-ao-entrar.png');
  checks.push('sales_reentry_clears_dates_search_status_payment_and_session');
}
