import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'vite';
const vite=await createServer({server:{middlewareMode:true,hmr:false,ws:false},appType:'custom'});
let csvRowExplanation;
try{({csvRowExplanation}=await vite.ssrLoadModule('/src/services/product-csv-messages.ts'));}finally{await vite.close();}
test('rejeições do salão explicam campo ativo, unidade e confirmação de saldo',()=>{
 const active=csvRowExplanation({code:'INVALID_CSV_ACTIVE',raw:{ativo:'true',unidade:'UN'}});assert.match(active,/sim ou nao/);assert.match(active,/Unidade recebida: UN/);
 assert.match(csvRowExplanation({code:'INVALID_CSV_UNIT',raw:{unidade:'CX'}}),/caixa use box/);
 assert.match(csvRowExplanation({code:'IMPORT_STOCK_CONFIRMATION_REQUIRED',raw:{}}),/marque|Marque/);
 assert.match(csvRowExplanation({code:'IMPORT_PRODUCT_EXISTS',raw:{}}),/Atualização com versão/);
 assert.match(csvRowExplanation({code:'BARCODE_IN_USE',raw:{}}),/outro produto/);
});
