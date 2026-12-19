import {ProductCsvPanel} from './ProductCsvPanel';
import {useNotice} from './useFeedback';
import {ProductPhoto,ProductPhotoEditor} from './ProductPhoto'
import { useEffect, useState } from 'react'
import type { Client } from '../services/client'
import { cents, formatMoney, type Product, type Customer, type Category, type Page } from '../services/models'
import { formatPhone, INPUT_LIMITS } from '../services/input-limits'
import { saveCatalogChange } from '../services/catalog-save'
import { AppIcon } from '../ui/AppIcon'
import { useData, useDebouncedValue } from './useData'
import { FormDialog, Load, Coverage, type Field } from './shared'
import { EmptyState, PageHeading } from './presentation'

type Kind='products'|'customers'|'categories'
type Entry=Product|Customer|Category
const unitLabels:Record<string,string>={unit:'UN',kg:'KG',g:'G',liter:'L',milliliter:'ML',box:'CX',pack:'PCT'}
const currency=(value:number|null|undefined)=>value==null?'':(value/100).toFixed(2).replace('.',',')
export function CatalogPanel({client,kind}:{client:Client;kind:Kind}) {
  const [csv,setCsv]=useState(false);
  const [photo,setPhoto]=useState<{id:string;name:string}>()
  const [category,setCategory]=useState('')
  const [order,setOrder]=useState('name_asc')
  const [query,setQuery]=useState(''),[status,setStatus]=useState(''),[after,setAfter]=useState<string>(),[saved,setSaved]=useNotice(),[edit,setEdit]=useState<Entry|'new'>(),[selected,setSelected]=useState<string>()
  const term=useDebouncedValue(query.trim(),250)
  const data=useData(()=>client.call<Page<Entry>>('catalog.search',{entity_type:kind,query:{q:term,limit:50,sort:order,...(category?{category_id:category}:{}),...(after?{after}:{}),...(status?{active:status==='active'}:{})}}),kind+':'+term+':'+after+':'+status+':'+order+':'+category,{enabled:(query.trim().length===0&&term==='')||(query.trim().length>=3&&term===query.trim())})
  const categories=useData(async()=>{
    if(kind!=='products')return undefined;
    const items:Category[]=[];let cursor:string|undefined;
    do {const page=await client.call<Page<Category>>('catalog.search',{entity_type:'categories',query:{limit:100,sort:'name_asc',...(cursor?{after:cursor}:{})}});items.push(...page.items);cursor=page.next_cursor??undefined;}while(cursor);
    return {items};
  },kind+':categories')
  const active=data.data?.items.find(item=>item.id===selected)??data.data?.items[0]
  useEffect(()=>{
    function editSelected(event:KeyboardEvent){if(event.key==='F2'&&!event.repeat&&active&&client.context?.permissions.includes('catalog.write')&&!document.querySelector('dialog[open]')){event.preventDefault();setEdit(active)}}
    window.addEventListener('keydown',editSelected);return()=>window.removeEventListener('keydown',editSelected)
  },[active,client])
  const title={products:'Produtos',customers:'Clientes',categories:'Categorias'}[kind]
  const singular={products:'produto',customers:'cliente',categories:'cadastro'}[kind]
  const canWrite=client.context?.permissions.includes(kind==='customers'&&client.local?'sales.create':'catalog.write')
  const row=edit&&edit!=='new'?edit:undefined
  const product=row as Product|undefined, customer=row as Customer|undefined
  const categoryOptions=[{value:'',label:'Sem categoria'},...(categories.data?.items??[]).filter(category=>category.active||category.id===product?.category_id).map(category=>({value:category.id,label:category.name}))]
  if(product?.category_id&&!categoryOptions.some(option=>option.value===product.category_id))categoryOptions.push({value:product.category_id,label:'Categoria atual · '+product.category_id.slice(0,8)})
  const fields:Field[]=[{key:'name',label:'Nome',value:row?.name,maxLength:INPUT_LIMITS.name},...(kind==='products'?[
    {key:'internal_code',label:'Código interno',value:product?.internal_code,...(!row?{mirrorFrom:'name'}:{})},
    {key:'barcode',label:'Códigos de barras separados por vírgula (opcional)',optional:true,value:product?.barcodes?.join(', ')??''},
    {key:'unit',label:'Unidade',value:product?.unit??'unit',options:Object.entries(unitLabels).map(([value,label])=>({value,label}))},
    {key:'category',label:'Categoria',optional:true,value:product?.category_id??'',options:categoryOptions},
    {key:'price',label:'Preço (R$)',value:currency(product?.price_cents)},
    ...(client.context?.permissions.includes('costs.read')?[{key:'cost',label:'Custo (R$) — vazio significa desconhecido',optional:true,value:currency(product?.cost_cents)}]:[]),
  ]:kind==='customers'?[
    {key:'phone',label:'Telefone (opcional)',type:'tel',optional:true,value:customer?.phone??'',digitsOnly:true},
    {key:'email',label:'E-mail (opcional)',type:'email',optional:true,value:customer?.email??''},
  ]:[]),{key:'active',label:'Situação',value:row?.active===false?'false':'true',options:[{value:'true',label:'Ativo'},{value:'false',label:'Inativo'}]}]
  function categoryName(id:string|null){return id?categories.data?.items.find(category=>category.id===id)?.name??'Categoria registrada':'Sem categoria'}
  const list=<div className="catalog-result-panel"><div className="products-toolbar"><p><strong>{data.data?.items.length??0}</strong> registros nesta página</p><label>Ordenar por<select aria-label="Ordenar catálogo" value={order} onChange={event=>{setOrder(event.target.value);setAfter(undefined);setSelected(undefined)}}><option value="name_asc">Nome (A–Z)</option><option value="name_desc">Nome (Z–A)</option>{kind==='products'&&<><option value="price_asc">Menor preço</option><option value="price_desc">Maior preço</option></>}</select></label></div><Load {...data}/>{data.data&&<><div className="catalog-table-wrap"><table className="real-table"><thead><tr><th>{kind==='products'?'Produto / código':'Nome'}</th>{kind==='products'?<><th>Categoria</th><th>Preço</th>{client.context?.permissions.includes('costs.read')&&<th>Custo</th>}</>:kind==='customers'?<><th>Telefone</th><th>E-mail</th></>:null}<th>Situação</th><th>Ação</th></tr></thead><tbody>{data.data.items.map(item=><tr key={item.id} className={active?.id===item.id?'is-selected':''} onClick={()=>setSelected(item.id)} onFocus={()=>setSelected(item.id)} onDoubleClick={event=>{if(!(event.target as HTMLElement).closest('button,a,summary,input')&&client.context?.permissions.includes('catalog.write'))setEdit(item)}}><td>{kind==='products'&&<ProductPhoto client={client} id={item.id} name={item.name}/>}<span className="catalog-identity">{item.name}</span>{'internal_code' in item&&<small>{item.internal_code} · {unitLabels[item.unit]??item.unit}</small>}<details className="catalog-version"><summary>Detalhes</summary><small>Versão {item.version}</small></details></td>{'price_cents' in item&&<><td>{categoryName(item.category_id)}</td><td className="product-price">{formatMoney(item.price_cents)}</td>{client.context?.permissions.includes('costs.read')&&<td>{formatMoney(item.cost_cents)}</td>}</>}{'phone' in item&&<><td>{item.phone?formatPhone(item.phone):'—'}</td><td>{item.email??'—'}</td></>}<td><span className={'product-state'+(item.active?' is-active':'')}>{item.active?'Ativo':'Inativo'}</span></td><td><div className="customer-row-actions"><button className="sales-secondary" disabled={!client.context?.permissions.includes('catalog.write')} onClick={()=>setEdit(item)}>Editar</button>{kind==='products'&&client.local&&canWrite&&<button className="sales-secondary" aria-label={'Foto de '+item.name} onClick={()=>setPhoto({id:item.id,name:item.name})}>Foto</button>}{kind==='customers'&&<button className="sales-secondary" onClick={()=>{window.location.hash='/clientes/'+item.id+'/fiado'}}>Fiado</button>}</div></td></tr>)}</tbody></table></div>{!data.data.items.length&&<EmptyState title={'Nenhum '+singular+' encontrado'} description="Ajuste a busca ou os filtros para consultar outros registros." icon={kind==='customers'?'customers':'products'}/>}<div className="catalog-pagination"><span>{data.data.items.length} registros nesta página</span><nav className="sales-pagination" aria-label={'Paginação de '+title.toLowerCase()}><button className="sales-secondary" disabled={!after} onClick={()=>setAfter(undefined)}>Primeira página</button><button className="sales-secondary" disabled={!data.data.next_cursor} onClick={()=>setAfter(data.data!.next_cursor!)}>Próxima página</button></nav></div><Coverage scope={data.data.scope} as_of={data.data.as_of}/></>}</div>
  return <section className="real-page operational-catalog">{photo&&<ProductPhotoEditor client={client} id={photo.id} name={photo.name} onClose={()=>setPhoto(undefined)}/>}<PageHeading title={title} description={kind==='products'?'Consulte preços, categorias e informações do catálogo.':kind==='customers'?'Consulte e organize os clientes da loja.':'Organize as categorias usadas nos produtos.'} actions={<>{kind==='products'&&client.context?.permissions.includes('users.manage')&&<button className="sales-secondary" onClick={()=>setCsv(!csv)}>Importar / exportar CSV</button>}{canWrite&&<button className="sales-primary" onClick={()=>setEdit('new')}><AppIcon name="add" size={16}/>{kind==='categories'?'Nova categoria':'Novo '+singular}</button>}</>}/>{csv&&kind==='products'&&<ProductCsvPanel client={client} filters={{q:term,sort:order,...(category?{category_id:category}:{}),...(status?{active:status==='active'}:{})}} onChanged={()=>data.reload()} onClose={()=>setCsv(false)}/ >}{kind==='categories'&&<p><a href="#/produtos">Voltar aos produtos</a></p>}<div className="real-filters"><label className="catalog-search">Buscar {kind==='products'?'produto':kind==='customers'?'cliente':'categoria'}<span className="search-field"><AppIcon name="search" size={18}/><input type="search" value={query} maxLength={120} placeholder={kind==='products'?'Nome, código ou código de barras':'Buscar pelo nome'} onChange={event=>{setQuery(event.target.value);setAfter(undefined)}}/></span></label><label>Situação<select value={status} onChange={event=>{setStatus(event.target.value);setAfter(undefined)}}><option value="">Todos os registros</option><option value="active">Ativos</option><option value="inactive">Inativos</option></select></label><button className="sales-secondary" disabled={data.refreshDisabled} onClick={data.refresh}>Atualizar</button></div>{saved&&<p role="status">{saved}</p>}{kind==='products'?<div className="catalog-browser"><aside className="products-categories" aria-label="Categorias de produtos"><h2>Categorias</h2><button className={'sales-secondary'+(!category?' is-active':'')} aria-pressed={!category} onClick={()=>{setCategory('');setAfter(undefined);setSelected(undefined)}}>Todos os produtos</button><label>Filtrar por categoria<select aria-label="Filtrar por categoria" value={category} onChange={event=>{setCategory(event.target.value);setAfter(undefined);setSelected(undefined)}}><option value="">Todas as categorias</option><option value="none">Sem categoria</option>{categories.data?.items.map(item=><option key={item.id} value={item.id}>{item.name}{item.active?'':' (inativa)'}</option>)}</select></label><Load {...categories}/ ><a className="sales-secondary" href="#/produtos/categorias">Gerenciar categorias</a></aside>{list}</div>:list}{edit&&<FormDialog key={row?.id??'new'} title={kind==='categories'?(edit==='new'?'Nova categoria':'Editar categoria'):(edit==='new'?'Novo '+singular:'Editar '+singular)} description={kind==='products'?'Dados do produto. O saldo é movimentado na área Estoque.':undefined} fields={fields} onClose={()=>setEdit(undefined)} onSubmit={async values=>{
    const input:Record<string,unknown>={name:values.name,active:values.active==='true',...(row?{expected_version:row.version}:{})}
    if(kind==='products'&&values.barcode){const codes=values.barcode.split(',').map(value=>value.trim()).filter(Boolean);if(codes.length>10||codes.some(value=>! /^[0-9]{1,53}$/.test(value)))throw new Error('Informe até 10 códigos de barras com no máximo 53 dígitos cada, separados por vírgula.')}
    if(kind==='products')Object.assign(input,{internal_code:values.internal_code,price_cents:cents(values.price),unit:values.unit,category_id:values.category||null,...(client.context?.permissions.includes('costs.read')?{cost_cents:values.cost?cents(values.cost):null}:{}),barcodes:values.barcode?values.barcode.split(',').map(value=>value.trim()).filter(Boolean):[]})
    if(kind==='customers')Object.assign(input,{phone:values.phone||null,email:values.email||null})
    setSaved(await saveCatalogChange(client,kind,{...(row?{id:row.id}:{}),input},'catalog:'+kind+':'+(row?.id??'new')));data.reload()
  }}/>}</section>
}



