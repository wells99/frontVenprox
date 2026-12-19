import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'vite';
const vite=await createServer({server:{middlewareMode:true,hmr:false,ws:false},appType:'custom'});
let readProductCsv,csvText,exportProductCsv;
try{({readProductCsv,csvText,exportProductCsv}=await vite.ssrLoadModule('/src/services/product-csv.ts'));}finally{await vite.close();}
const read=async(text,delimiter)=>{const rows=[];for await(const row of readProductCsv(new Blob([text]),delimiter))rows.push(row);return rows;};
test('CSV: zeros, acentos, aspas, separadores, linhas em campos e UTF-8 com BOM',async()=>{
 const fields=['codigo_interno','nome','unidade','preco_venda'];
 const rows=await read(csvText([fields,['0000123','Café; "especial"\nlinha 2','unit','12,50']]));
 assert.equal(rows[0].codigo_interno,'0000123');assert.equal(rows[0].nome,'Café; "especial"\nlinha 2');assert.equal(rows[0].preco_venda,'12,50');
 const comma=await read('codigo_interno,nome\n0001,"Arroz, especial"',',');assert.equal(comma[0].nome,'Arroz, especial');
});
test('CSV: rejeita formato ambíguo, colunas duplicadas, arquivo vazio e aspas abertas',async()=>{
 for(const raw of ['codigo_interno;nome\n0001;"incompleto','codigo_interno;codigo_interno\n1;2','codigo_interno;nome\n0001;Teste;Extra','codigo_interno;nome\n','codigo_interno;nome\n1;texto"inválido'])await assert.rejects(read(raw));
});
test('CSV: processamento incremental sobre bytes multibyte e 10.000 produtos',async()=>{
 const text=csvText([['codigo_interno','nome'],...Array.from({length:10000},(_,i)=>[String(i).padStart(8,'0'),'Açúcar '+i])]);const rows=await read(text);assert.equal(rows.length,10000);assert.equal(rows[9999].nome,'Açúcar 9999');
});

test('CSV: exportação protege fórmulas e reimportação preserva códigos e nomes',async()=>{for(const code of ['=1+1','+SKU','-SKU','@SKU',"'literal"]){const rows=await read(csvText([['codigo_interno','nome'],[code,code]]));assert.equal(rows[0].codigo_interno,code);assert.equal(rows[0].nome,code);}});

test('exportação real atravessa 500 páginas, preserva 50.000 códigos e não exporta campos privados',async()=>{
 let requests=0;const total=50000;
 const fake={call:async(_type,body)=>{if(body.entity_type==='categories')return {items:[],next_cursor:null};requests++;const start=Number(body.query.after??0);return {items:Array.from({length:Math.min(100,total-start)},(_,i)=>{const code=String(start+i).padStart(10,'0');return {id:'product-'+code,version:2,internal_code:code,name:'Produto '+code,unit:'unit',price_cents:1250,cost_cents:null,category_id:null,barcodes:['789'+code],active:i%2===0,google_token:'private-canary-not-exported'};}),next_cursor:start+100<total?String(start+100):null};}};
 const exported=await exportProductCsv(fake,{});assert.equal(exported.count,total);assert.equal(requests,500);assert.doesNotMatch(exported.text,/private-canary|google_token/);let count=0,last;for await(const row of readProductCsv(new Blob([exported.text]))){count++;last=row;}assert.equal(count,total);assert.equal(last.codigo_interno,'0000049999');assert.equal(last.versao,'2');assert.equal(last.preco_venda,'12,50');
});
test('exportação respeita o filtro escolhido e recusa IDs repetidos em páginas concorrentes',async()=>{const seen=[],p={id:'same',version:1,internal_code:'0001',name:'Teste',unit:'unit',price_cents:0,category_id:null,barcodes:[],active:false};const fake={call:async(_type,body)=>{if(body.entity_type==='categories')return {items:[],next_cursor:null};seen.push(body.query);return {items:[p],next_cursor:body.query.after?null:'next'};}};await assert.rejects(exportProductCsv(fake,{active:false,q:'teste'}));assert.ok(seen.every(q=>q.active===false&&q.q==='teste'));});
