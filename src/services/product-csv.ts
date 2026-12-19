import type {Client} from './client';
import type {Product,Page,Category} from './models';
export const csvColumns=['id','versao','id_origem','codigo_interno','nome','unidade','preco_venda','custo','categoria_id','categoria','codigos_barras','ativo','estoque_inicial'];
export const csvCell=(value:unknown)=>{const text=String(value??'');const safe=/^(?:[=+@-]|')/.test(text)?"'"+text:text;return '"'+safe.replaceAll('"','""')+'"';};
export function csvText(rows:unknown[][]){return '\ufeff'+rows.map(row=>row.map(csvCell).join(';')).join('\r\n')+'\r\n';}
export function downloadCsv(name:string,text:string){const url=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();window.setTimeout(()=>URL.revokeObjectURL(url),30000);}
// Incremental UTF-8 decoding and RFC-style quoted records; no spreadsheet coercion.
export async function* readProductCsv(file:Blob,delimiter=';'):AsyncGenerator<Record<string,string>>{
 if(file.size>64*1024*1024)throw new Error('Escolha um CSV UTF-8 de até 64 MB.');
 if(![';',',','\t'].includes(delimiter))throw new Error('Separador inválido.');
 const decoder=new TextDecoder('utf-8',{fatal:true}),reader=file.stream().getReader();
 let field='',row:string[]=[],quoted=false,afterQuote=false,skipLF=false,recordSize=0,count=0,header:string[]|undefined;
 function record(){const values=[...row,field];row=[];field='';recordSize=0;if(values.every(v=>v===''))return;
  if(!header){header=values.map(v=>v.trim());if(new Set(header).size!==header.length||header.some(v=>!csvColumns.includes(v))||!header.includes('codigo_interno'))throw new Error('Cabeçalho inválido. Use o modelo CSV Venprox v1.');return;}
  if(values.length!==header.length)throw new Error('Linha com quantidade de colunas diferente do cabeçalho.');if(++count>50000)throw new Error('O limite desta versão é de 50.000 produtos por arquivo.');return Object.fromEntries(header.map((h,i)=>[h,/^'(?:[=+@-]|')/.test(values[i]!)?values[i]!.slice(1):values[i]!]));
 }
 function* consume(text:string){for(const ch of text){if(skipLF){skipLF=false;if(ch==='\n')continue;}if(++recordSize>32768)throw new Error('Registro CSV muito longo.');
   if(quoted){if(ch==='"'){quoted=false;afterQuote=true;}else field+=ch;}
   else if(afterQuote&&ch==='"'){field+='"';quoted=true;afterQuote=false;}
   else if(ch===delimiter){row.push(field);field='';afterQuote=false;if(row.length>=csvColumns.length)throw new Error('Colunas extras no arquivo.');}
   else if(ch==='\r'||ch==='\n'){const result=record();afterQuote=false;skipLF=ch==='\r';if(result)yield result;}
   else if(afterQuote)throw new Error('Conteúdo inválido após aspas.');
   else if(ch==='"'){if(field)throw new Error('Aspas inválidas em campo sem delimitador.');quoted=true;}
   else field+=ch;
   if(field.length>2000)throw new Error('Campo CSV com mais de 2.000 caracteres.');
  }}
 try{while(true){const chunk=await reader.read();if(chunk.done)break;yield* consume(decoder.decode(chunk.value,{stream:true}));}yield* consume(decoder.decode());if(quoted)throw new Error('Aspas não fechadas no CSV.');if(field||row.length){const result=record();if(result)yield result;}if(!header||count===0)throw new Error('O arquivo não contém produtos. O modelo vazio serve para preparar o cadastro.');}finally{await reader.cancel();reader.releaseLock();}
}

export async function exportProductCsv(client:Pick<Client,'call'>,filters:Record<string,unknown>,progress:(count:number)=>void=()=>{},cancel:()=>boolean=()=>false){
 const started=new Date().toISOString(),categories=new Map<string,string>();let cursor:string|undefined;
 do{const page:Page<Category>=await client.call<Page<Category>>('catalog.search',{entity_type:'categories',query:{limit:100,...(cursor?{after:cursor}:{})}});page.items.forEach(c=>categories.set(c.id,c.name));cursor=page.next_cursor??undefined;}while(cursor);
 const rows:unknown[][]=[csvColumns],seen=new Set<string>();cursor=undefined;
 do{const page:Page<Product>=await client.call<Page<Product>>('catalog.search',{entity_type:'products',query:{...filters,limit:100,...(cursor?{after:cursor}:{})}});for(const v of page.items){if(seen.has(v.id))throw new Error('O catálogo mudou durante a exportação. Exporte novamente para conferir todos os registros.');seen.add(v.id);rows.push([v.id,v.version,'',v.internal_code,v.name,v.unit,(v.price_cents/100).toFixed(2).replace('.',','),v.cost_cents==null?'':(v.cost_cents/100).toFixed(2).replace('.',','),v.category_id??'',categories.get(v.category_id??'')??'',v.barcodes.join('|'),v.active?'sim':'nao','']);}cursor=page.next_cursor??undefined;progress(seen.size);if(cancel())return null;}while(cursor);
 return {text:csvText(rows),count:seen.size,started,finished:new Date().toISOString()};
}
