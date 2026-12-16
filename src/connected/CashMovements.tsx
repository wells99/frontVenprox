import {useEffect,useId,useState} from 'react';
import type {Client} from '../services/client';
import {ServiceError} from '../services/client';
import type {CashMovement,Page,Session,Totals} from '../services/models';
import {formatMoney as money} from '../services/models';
import {cashMethodNames,cashMovementNames,cashMovementQuery,cashOperator,cashSaleId,cashTime,cashMethods} from '../services/cash-state';
import {AppIcon,PaymentIcon} from '../ui/AppIcon';
import {useData} from './useData';
import {Coverage,Load} from './shared';

export type CashClosure={expected_by_method:Totals;counted_by_method:Totals;difference_by_method:Totals;reconciliation:string};
export function CashMovements({client,session,revision,initialOrigin,onCloseCash,readOnly=false,actionsDisabled=false}:{client:Client;session:Session;revision:number;initialOrigin?:string;onCloseCash?:()=>void;readOnly?:boolean;actionsDisabled?:boolean}){
  const storageKey='cash-book-'+(readOnly?'history':'current');
  const [saved]=useState(()=>client.context?client.remember<{sessionId:string;expanded:boolean;kind:string;method:string;cursors:(string|null)[];origin?:string}>(storageKey):undefined);
  const restore=saved?.sessionId===session.id&&!initialOrigin?saved:undefined;
  const [expanded,setExpanded]=useState(Boolean(initialOrigin)||restore?.expanded===true),[kind,setKind]=useState(restore&&Object.hasOwn(cashMovementNames,restore.kind)?restore.kind:''),[method,setMethod]=useState(restore&&Object.hasOwn(cashMethodNames,restore.method)?restore.method:''),[origin,setOrigin]=useState(initialOrigin??restore?.origin);
  const [cursors,setCursors]=useState<(string|undefined)[]>(()=>restore&&Array.isArray(restore.cursors)&&restore.cursors.length>0&&restore.cursors.length<=100&&restore.cursors.every(value=>value===null||typeof value==='string'&&/^[0-9]{1,128}$/.test(value))?restore.cursors.map(value=>value??undefined):[undefined]);
  useEffect(()=>{if(client.context)client.remember(storageKey,{sessionId:session.id,expanded,kind,method,origin,cursors:cursors.map(value=>value??null)});},[client,storageKey,session.id,expanded,kind,method,origin,cursors]);
  const region=useId(),after=cursors.at(-1),request=cashMovementQuery(session.id,{expanded,kind,method,origin,after});
  const identity=JSON.stringify(request);
  const data=useData(async()=>{
    const page=await client.call<Page<CashMovement>>('cash.getMovements',request);
    if(page.items.some(item=>item.session_id!==session.id||client.local&&item.device_id!==client.context?.device_id))throw new ServiceError('CASH_SESSION_MISMATCH');
    return {page,identity};
  },identity+':'+revision,{keepPreviousData:true});
  const page=data.data?.identity===identity?data.data.page:undefined;
  function filter(change:()=>void){change();setCursors([undefined]);}
  function collapse(){setExpanded(false);setKind('');setMethod('');setOrigin(undefined);setCursors([undefined]);requestAnimationFrame(()=>document.getElementById(region+'-expand')?.focus());}
  return <section className="cash-panel cash-movements-panel" aria-labelledby={region+'-title'}>
    <header className="cash-panel-heading"><div><span className="cash-eyebrow">Sessão {session.id.slice(0,8)}</span><h2 id={region+'-title'}>{expanded?'Movimentações da sessão':'Movimentações recentes'}</h2></div><AppIcon name="reports"/></header>
    <p className="cash-panel-hint">{expanded?'Consulta somente desta sessão.':'Os cinco registros mais recentes desta sessão.'}</p>
    <div className="cash-book-toggle"><button id={region+'-expand'} className="sales-text-button" aria-expanded={expanded} aria-controls={region} onClick={()=>{if(expanded)collapse();else{setExpanded(true);setCursors([undefined]);}}}>{expanded?'Recolher':'Mostrar todos'}</button></div>
    {expanded&&<div className="cash-movement-filters">
      {origin&&<p className="cash-origin-filter">Movimentos da venda selecionada. <button className="sales-text-button" onClick={()=>filter(()=>setOrigin(undefined))}>Ver toda a sessão</button></p>}
      <label>Tipo de movimento<select aria-label="Tipo de movimento" value={kind} onChange={event=>filter(()=>setKind(event.target.value))}><option value="">Todos</option>{Object.entries(cashMovementNames).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      <label>Meio de pagamento<select aria-label="Meio de pagamento" value={method} onChange={event=>filter(()=>setMethod(event.target.value))}><option value="">Todos</option>{cashMethods.map(value=><option key={value} value={value}>{cashMethodNames[value]}</option>)}</select></label>
    </div>}
    <Load loading={data.loading} error={data.error} reload={data.reload}/>
    <div id={region} className={'cash-book'+(expanded?' is-expanded':'')} tabIndex={expanded?0:undefined} role={expanded?'region':undefined} aria-label={expanded?'Lista paginada de movimentações':undefined}>
      {page&&!page.items.length&&!data.loading&&!data.error&&<p className="cash-book-empty">{expanded&&(kind||method||origin)?'Nenhum movimento corresponde aos filtros desta sessão.':'Nenhuma movimentação registrada nesta sessão.'}</p>}
      {page&&page.items.length>0&&<ol className="cash-movement-list">{page.items.map(item=>{
        const saleId=cashSaleId(item),operator=cashOperator(item.operator_id,client.context?.user_id,client.label);
        return <li key={item.id}><article className="cash-movement" data-movement-id={item.id}>
          <div className="cash-movement-line"><span className={'cash-movement-sign '+(item.amount_cents<0?'is-outgoing':'is-incoming')}><AppIcon name={item.amount_cents<0?'arrowLeft':'add'} size={16}/><strong>{cashMovementNames[item.kind]??item.kind}</strong></span><strong className={'cash-movement-amount'+(item.amount_cents<0?' is-outgoing':'')}>{money(item.amount_cents)}</strong></div>
          <div className="cash-movement-meta"><time dateTime={item.occurred_at}>{cashTime(item.occurred_at,session.time_zone)}</time><span><PaymentIcon method={cashMethodNames[item.method]} size={15}/>{cashMethodNames[item.method]}</span></div>
          <div className="cash-movement-description"><p className="cash-movement-operator" title={item.operator_id}>{operator}</p>{saleId&&<a className="sales-text-button" href={'#/vendas/detalhe/'+saleId} onClick={()=>client.remember('sale-origin',{route:'/caixa/movimentos/'+session.id+'/'+saleId})}>Ver venda</a>}</div>
          {expanded&&item.reason&&<p className="cash-movement-reason">{item.reason}</p>}
        </article></li>;
      })}</ol>}
    </div>
    {expanded&&<nav className="cash-book-pagination" aria-label="Paginação das movimentações"><button className="sales-secondary" disabled={cursors.length===1||data.loading||Boolean(data.error)} onClick={()=>setCursors(value=>value.slice(0,-1))}>Página anterior</button><span>Página {cursors.length}</span><button className="sales-secondary" disabled={!page?.next_cursor||data.loading||Boolean(data.error)} onClick={()=>setCursors(value=>[...value,page!.next_cursor!])}>Próximos movimentos</button></nav>}
    {page&&expanded&&<Coverage scope={page.scope} as_of={page.as_of}/>}
    {!readOnly&&<footer className="cash-drawer-footer"><span>Dinheiro esperado na gaveta</span><strong className="cash-amount">{money(session.expected_by_method.cash)}</strong><p>Valor físico esperado, separado de Pix e cartões.</p><button id="cash-close-button" className="sales-primary" disabled={actionsDisabled||!client.context?.permissions.includes('cash.close')} onClick={onCloseCash}><AppIcon name="check" size={18}/>Conferir e fechar</button></footer>}
  </section>;
}
