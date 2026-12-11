import assert from 'node:assert/strict';
export async function checkCredit({page,capture,settle,inspect,checks}){
  const closed=await page.evaluate(async()=>{
    const current=await window.venprox['cash.getCurrent']({});if(!current.data?.session)return {ok:true};
    const id=current.data.session.id,result=await window.venprox['cash.previewClose']({session_id:id});if(result.error)return result;
    const p=result.data.preview;
    return window.venprox['cash.close']({intention_id:crypto.randomUUID(),input:{session_id:id,expected_version:p.session_version,expected_device_seq:p.previous_device_seq,counted_by_method:p.expected_by_method,reason:null}});
  });assert.equal(Boolean(closed.error),false);
  await page.getByRole('link',{name:'Clientes',exact:true}).click();await settle();
  await page.getByRole('button',{name:'Fiado',exact:true}).click();await page.getByRole('heading',{name:'Fiado manual',exact:true}).waitFor();await settle();
  const debt=()=>page.locator('.customer-debt strong').innerText();
  assert.match(await debt(),/0,00/);
  const submit=async(reason,value)=>{
    if(value!==undefined)await page.getByLabel('Valor (R$) · obrigatório',{exact:true}).fill(value);
    await page.getByLabel('Motivo · obrigatório',{exact:true}).fill(reason);
    await page.getByRole('button',{name:'Salvar lançamento',exact:true}).click();
    await page.getByRole('dialog').waitFor({state:'hidden'});await settle();
  };
  await page.getByRole('button',{name:'Aumentar dívida',exact:true}).click();await submit('Anotação inicial QA','100,00');assert.match(await debt(),/100,00/);
  const countBefore=inspect('SELECT COUNT(*) AS n FROM cash_movements').n;
  await page.getByRole('button',{name:'Receber pagamento',exact:true}).click();await page.getByLabel('Meio do recebimento',{exact:true}).selectOption('cash');assert.equal(await page.getByLabel('Registrar no caixa',{exact:true}).isChecked(),true);await page.getByLabel('Registrar no caixa',{exact:true}).uncheck();await submit('Parcial sem caixa QA','20,00');
  assert.match(await debt(),/80,00/);assert.equal(inspect('SELECT COUNT(*) AS n FROM cash_movements').n,countBefore);
  await page.getByRole('button',{name:'Diminuir dívida',exact:true}).click();await page.getByLabel('Valor (R$) · obrigatório',{exact:true}).fill('999,00');await page.getByLabel('Motivo · obrigatório',{exact:true}).fill('Excesso deve ser recusado');await page.getByRole('button',{name:'Salvar lançamento',exact:true}).click();await page.getByRole('alert').filter({hasText:'negativa'}).waitFor();await page.getByRole('button',{name:'Cancelar',exact:true}).click();
  await page.getByRole('button',{name:'Receber pagamento',exact:true}).click();await page.getByLabel('Meio do recebimento',{exact:true}).selectOption('pix');await page.getByLabel('Registrar no caixa',{exact:true}).check();
  await page.getByLabel('Valor (R$) · obrigatório',{exact:true}).fill('30,00');await page.getByLabel('Motivo · obrigatório',{exact:true}).fill('Recebimento Pix com caixa QA');
  await page.getByRole('button',{name:'Abrir caixa para este lançamento',exact:true}).click();await page.getByLabel('Dinheiro inicial (R$)',{exact:true}).fill('0,00');await page.getByRole('dialog',{name:'Abrir caixa',exact:true}).getByRole('button',{name:'Confirmar',exact:true}).click();await page.getByRole('dialog',{name:'Abrir caixa',exact:true}).waitFor({state:'hidden'});
  assert.equal(await page.getByLabel('Valor (R$) · obrigatório',{exact:true}).inputValue(),'30,00');assert.equal(await page.getByLabel('Motivo · obrigatório',{exact:true}).inputValue(),'Recebimento Pix com caixa QA');
  await capture('fiado-recebimento-preview.png');await submit('Recebimento Pix com caixa QA');assert.match(await debt(),/50,00/);
  const received=inspect("SELECT id FROM credit_entries WHERE reason='Recebimento Pix com caixa QA'").id;
  await page.getByRole('button',{name:'Reverter lançamento '+received,exact:true}).click();await page.getByLabel('Motivo · obrigatório',{exact:true}).fill('Reversão Pix QA');await page.getByRole('button',{name:'Confirmar reversão',exact:true}).click();await page.getByRole('dialog').waitFor({state:'hidden'});await settle();assert.match(await debt(),/80,00/);
  assert.equal(inspect("SELECT COUNT(*) AS n FROM cash_movements WHERE kind='sale' AND id=(SELECT cash_movement_id FROM credit_entries WHERE reason='Recebimento Pix com caixa QA')").n,1);assert.equal(inspect("SELECT COUNT(*) AS n FROM cash_movements WHERE kind='refund' AND id=(SELECT cash_movement_id FROM credit_entries WHERE reason='Reversão Pix QA')").n,1);
  assert.equal(await page.getByRole('button',{name:'Reverter lançamento '+received,exact:true}).count(),0);
  await page.getByRole('button',{name:'Quitar dívida',exact:true}).click();assert.equal(await page.getByLabel('Valor (R$) · obrigatório',{exact:true}).inputValue(),'80,00');await page.getByLabel('Registrar no caixa',{exact:true}).uncheck();await submit('Quitação sem caixa QA');assert.match(await debt(),/0,00/);
  assert.equal(await page.getByRole('button',{name:'Quitar dívida',exact:true}).isDisabled(),true);
  await page.getByRole('button',{name:'Editar cliente',exact:true}).click();await page.getByRole('dialog',{name:'Editar cliente',exact:true}).getByLabel('Nome',{exact:true}).fill('Cliente QA editado');await page.getByRole('button',{name:'Confirmar',exact:true}).click();await page.getByRole('dialog').waitFor({state:'hidden'});await settle();assert.match(await debt(),/0,00/);await page.getByRole('heading',{name:'Cliente QA editado',exact:true}).waitFor();
  await capture('fiado-historico-completo.png');await page.reload();await page.getByRole('heading',{name:'Fiado manual',exact:true}).waitFor();await settle();assert.match(await debt(),/0,00/);
  assert.equal(inspect('SELECT COUNT(*) AS n FROM credit_entries').n,5);assert.equal(inspect('SELECT COUNT(*) AS n FROM sales').n,2);
  const forbidden=await page.evaluate(()=>window.venprox['credit.record']({intention_id:crypto.randomUUID(),input:{customer_id:crypto.randomUUID(),kind:'increase',amount_cents:1,reason:'Inválido',expected_version:0,sql:'DELETE'}}));assert.ok(forbidden.error);
  checks.push('credit_offline_persistence_partial_settle_corrections_cash_open_context_reversal_and_linked_sale_without_duplicate_cash');
}
