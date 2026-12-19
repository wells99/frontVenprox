import {useFeedback,useNotice} from './useFeedback';
import {useCallback,useEffect,useEffectEvent,useRef,useState} from 'react';
import type {Client} from '../services/client';
import {ServiceError} from '../services/client';
import type {Page,Session,Totals} from '../services/models';
import {cents,formatMoney as money} from '../services/models';
import {cashChanges,cashMethods,cashMethodNames,cashOperator,cashTime} from '../services/cash-state';
import {AppIcon} from '../ui/AppIcon';
import {Coverage,FormDialog,Load,QueryStatus} from './shared';
import {useData} from './useData';
import {CashRanking,PaymentBalances,SummaryMetrics,type CashSummary} from './CashAnalytics';
import {CashMovements,type CashClosure} from './CashMovements';

type SessionResult={session:Session|null;scope?:string;as_of?:string};
type Preview={session_version:number;previous_device_seq:string;expected_by_method:Totals};
type Action={kind:'opening'}|{kind:'supply'|'withdrawal';session:Session}|{kind:'closing';session:Session;preview:Preview};
const currency=(amount:number)=>(amount/100).toFixed(2).replace('.',',');
function validSession(client:Client,session:Session,id?:string){
  if(id&&session.id!==id||client.local&&session.device_id!==client.context?.device_id)throw new ServiceError('CASH_SESSION_MISMATCH');
  return session;
}
function useCashRefresh(client:Client){
  const [revision,setRevision]=useState(0),[online,setOnline]=useState(typeof navigator==='undefined'||navigator.onLine);
  const refresh=useEffectEvent(()=>setRevision(value=>value+1));
  useEffect(()=>{
    const unsubscribe=client.subscribeMutations(type=>{if(cashChanges.has(type))refresh();});
    const focus=()=>{if(!document.hidden)refresh();};
    const network=()=>{setOnline(navigator.onLine);refresh();};
    const timer=window.setInterval(focus,30000);
    window.addEventListener('focus',focus);document.addEventListener('visibilitychange',focus);
    window.addEventListener('online',network);window.addEventListener('offline',network);
    return ()=>{unsubscribe();window.clearInterval(timer);window.removeEventListener('focus',focus);document.removeEventListener('visibilitychange',focus);window.removeEventListener('online',network);window.removeEventListener('offline',network);};
  },[client]);
  return {revision,online,refresh:()=>setRevision(value=>value+1)};
}
function HistorySales({session}:{session:Session}){
  return <><strong className="cash-amount">{session.gross_sales_cents===undefined?'Indisponível':money(session.gross_sales_cents)}</strong>{session.sale_count!==undefined&&<small>{session.sale_count} {session.sale_count===1?'venda':'vendas'}</small>}</>;
}
function CashHistory({client,revision,initialSession,origin,onSettled,onLoadingChange}:{client:Client;revision:number;initialSession?:string;origin?:string;onSettled?:(revision:number,error?:string)=>void;onLoadingChange?:(loading:boolean)=>void}){
  const [ending,setEnding]=useState(false);
  const [selected,setSelected]=useState(initialSession),[cursors,setCursors]=useState<(string|undefined)[]>([undefined]);
  const after=cursors.at(-1);
  const list=useData(async()=>{const result=await client.call<Page<Session>>('cash.listSessions',{query:{limit:20,...(after?{after}:{})}});result.items.forEach(session=>validSession(client,session));return result;},'cash-history:'+after+':'+revision,{keepPreviousData:true});
  const details=useData(async()=>{
    const result=await client.call<SessionResult>('cash.getSession',{id:selected});
    if(!result.session)throw new ServiceError('CASH_SESSION_MISMATCH');
    validSession(client,result.session,selected);
    const closure=result.session.status==='closed'?await client.call<{closure:CashClosure|null}>('query.closure',{id:selected}):undefined;
    return {...result,closure:closure?.closure};
  },'cash-history-session:'+selected+':'+revision,{enabled:Boolean(selected),keepPreviousData:true});
  useEffect(()=>{onLoadingChange?.(list.loading||details.loading);if(!list.loading&&!details.loading)onSettled?.(revision,list.error??details.error);},[revision,list.loading,list.error,details.loading,details.error,onSettled,onLoadingChange]);
  const detail=details.data?.session?.id===selected?details.data:undefined;
  return <div className="cash-history">
    <section className="cash-panel">
      <header className="cash-panel-heading"><div><span className="cash-eyebrow">Sessões deste caixa</span><h2>Caixas anteriores</h2></div><AppIcon name="cash"/></header>
      <p className="cash-panel-hint">Vendas brutas de cada sessão, da abertura ao fechamento, inclusive após a meia-noite. O dinheiro esperado na gaveta aparece como informação complementar.</p>
      <p className="cash-panel-hint">Selecione uma sessão para consultar os detalhes. As ações de operação ficam em Caixa atual.</p>
      <Load {...list}/>
      {list.data&&<>
        <div className="cash-history-table-wrap"><table className="real-table"><thead><tr><th>Sessão / operador</th><th>Terminal</th><th>Abertura / fechamento</th><th>Estado</th><th>Vendas brutas do caixa</th><th>Dinheiro esperado na gaveta</th></tr></thead>
          <tbody>{list.data.items.map(session=><tr key={session.id} aria-selected={selected===session.id}>
            <td><button className="sales-text-button" disabled={list.loading} onClick={()=>setSelected(session.id)}>{session.id.slice(0,8)}</button><small>{session.operator_name??cashOperator(session.operator_id,client.context?.user_id,client.label)}</small></td>
            <td>{session.device_id===client.context?.device_id?client.deviceCode||session.device_id.slice(0,8):session.device_id.slice(0,8)}</td>
            <td className="cash-history-period"><span>Aberto em {cashTime(session.opened_at,session.time_zone)}</span>{session.last_movement_at&&<small>Último movimento: {cashTime(session.last_movement_at,session.time_zone)}</small>}<small>{session.status==='open'?'Ainda aberto':session.closed_at?'Fechado em '+cashTime(session.closed_at,session.time_zone):'Fechamento não informado'}</small></td>
            <td>{session.status==='open'?'Aberto':session.exceptional_closed_at?'Encerrado excepcionalmente':'Fechado'}</td>
            <td className="cash-history-gross"><HistorySales session={session}/></td>
            <td className="cash-history-cash">{money(session.expected_by_method.cash)}</td>
          </tr>)}</tbody>
        </table></div>
        {!list.data.items.length&&!list.loading&&!list.error&&<p>Nenhuma sessão registrada nesta consulta.</p>}
        <nav className="cash-book-pagination" aria-label="Paginação dos caixas anteriores"><button className="sales-secondary" disabled={cursors.length===1||list.loading||Boolean(list.error)} onClick={()=>setCursors(value=>value.slice(0,-1))}>Sessões anteriores</button><span>Página {cursors.length}</span><button className="sales-secondary" disabled={!list.data.next_cursor||list.loading||Boolean(list.error)} onClick={()=>setCursors(value=>[...value,list.data!.next_cursor!])}>Próximas sessões</button></nav>
        <Coverage scope={list.data.scope} as_of={list.data.as_of}/>
      </>}
    </section>
    {selected&&<>
      <Load loading={details.loading&&!detail} error={details.error} reload={details.reload}/>
      {detail?.session&&<section className="cash-history-detail"><div className="cash-panel">
        <h2>Sessão {detail.session.id.slice(0,8)} · {detail.session.status==='closed'?'Fechada':'Aberta'}</h2>
        <p>Abertura em {cashTime(detail.session.opened_at,detail.session.time_zone)} · {detail.session.operator_name??cashOperator(detail.session.operator_id,client.context?.user_id,client.label)}</p>
        {detail.session.status==='closed'&&<p>{detail.session.closed_at?'Fechamento em '+cashTime(detail.session.closed_at,detail.session.time_zone):'Fechamento não informado'}</p>}
        {detail.session.exceptional_closed_at&&<p>Encerramento excepcional por {detail.session.exceptional_closed_by} em {cashTime(detail.session.exceptional_closed_at,detail.session.time_zone)}. Motivo: {detail.session.exceptional_close_reason}. Não houve contagem declarada pelo operador; diferenças não foram inventadas.</p>}
        {client.local&&client.context?.permissions.includes('users.manage')&&detail.session.status==='open'&&<button className="sales-secondary" onClick={()=>setEnding(true)}>Encerrar excepcionalmente como administrador</button>}
        {ending&&<FormDialog title="Encerramento excepcional" description="A responsabilidade original e os movimentos serão preservados. Esta ação não informa contagem do funcionário nem calcula uma diferença sem conferência." fields={[{key:'reason',label:'Justificativa do administrador',maxLength:500}]} onClose={()=>setEnding(false)} onSubmit={async values=>{await client.mutate('cash.terminate',{input:{session_id:detail.session!.id,expected_version:detail.session!.version,reason:values.reason}},'cash-terminate:'+detail.session!.id);setEnding(false);list.reload();details.reload();}}/>}
        <QueryStatus loading={details.loading} stale={Boolean(details.error)} loadingText="Atualizando esta sessão…" staleText="Mostrando a última consulta desta sessão."/>
        <div className="cash-history-sales"><h3>Vendas brutas do caixa</h3><HistorySales session={detail.session}/><p>Total vendido nesta sessão, antes de restituições. Recebimentos de fiado ficam separados.</p></div>
        <h3>Saldos registrados da sessão</h3><dl className="cash-history-balances">{cashMethods.map(method=><div key={method}><dt>{method==='cash'?'Dinheiro esperado na gaveta':cashMethodNames[method]}</dt><dd>{money(detail.session!.expected_by_method[method])}</dd></div>)}</dl>
        {detail.closure?<><h3>Fechamento preservado</h3><div className="cash-history-table-wrap"><table className="real-table"><thead><tr><th>Meio</th><th>Esperado</th><th>Contado</th><th>Diferença</th></tr></thead><tbody>{cashMethods.map(method=><tr key={method}><th>{cashMethodNames[method]}</th><td>{money(detail.closure!.expected_by_method[method])}</td><td>{money(detail.closure!.counted_by_method[method])}</td><td>{money(detail.closure!.difference_by_method[method])}</td></tr>)}</tbody></table></div></>:detail.session.status==='closed'?<p>O fechamento desta sessão não está disponível nesta consulta.</p>:<p>Esta sessão ainda está aberta. Esta área é somente de consulta.</p>}
      </div><CashMovements key={detail.session.id+':'+(origin??'')} client={client} session={detail.session} revision={revision} initialOrigin={initialSession===detail.session.id?origin:undefined} readOnly/></section>}
    </>}
  </div>;
}

export function CashView({client,route}:{client:Client;route:string}){
  const linked=route.startsWith('/caixa/movimentos/'),[tab,setTab]=useState<'current'|'history'>(!client.local||linked?'history':'current');
  const [action,setAction]=useState<Action>(),[actionError,setActionError]=useState(''),[notice,setNotice]=useNotice(),[preparing,setPreparing]=useState(false);
  const {revision,online,refresh}=useCashRefresh(client),previewRequest=useRef(0),openingForSale=useRef(false),focusAfter=useRef(false);
  const data=useData(async()=>{const result=await client.call<SessionResult>('cash.getCurrent');if(result.session){validSession(client,result.session);if(result.session.status!=='open')throw new ServiceError('CASH_SESSION_MISMATCH');}return result;},'cash-current:'+revision,{enabled:client.local&&tab==='current',keepPreviousData:true});
  const feedback=useFeedback(),finishFeedback=feedback.finish,manualRevision=useRef<number|undefined>(undefined),[historyLoading,setHistoryLoading]=useState(false);
  const current=data.data?.session,disabled=data.loading||Boolean(data.error)||preparing,activeSession=useRef(current?.id);
  const pendingOpening=client.visiblePending().find(item=>item.type==='cash.open');
  const pendingOpeningInput=pendingOpening?.body.input as {opening_cents:number;business_date:string}|undefined;
  async function resolveOpening(){
    if(!pendingOpening||preparing)return;setPreparing(true);setActionError('');
    try{const result=await client.resolveCashOpening(pendingOpening);setAction(undefined);setNotice(result.opening_status==='confirmed'?'A abertura anterior já estava confirmada. O caixa foi recuperado sem repetir a operação.':'A tentativa anterior foi cancelada sem abrir caixa. Informe o valor desejado para uma nova abertura.');refresh();}
    catch(error){setActionError(error instanceof Error?error.message:'Não foi possível conferir a tentativa. Ela continua preservada.');}
    finally{setPreparing(false);}
  }
  const summaryData=useData(async()=>{const result=await client.call<CashSummary>('query.cashSummary',{id:current!.id});validSession(client,result.session,current!.id);return result;},'cash-summary:'+current?.id+':'+current?.version+':'+revision,{enabled:Boolean(current)&&tab==='current',keepPreviousData:true});
  const summary=summaryData.data?.session.id===current?.id&&summaryData.data?.session.version===current?.version?summaryData.data:undefined;
  const settleRefresh=useCallback((value:number,error?:string)=>{if(manualRevision.current===undefined||value<manualRevision.current)return;manualRevision.current=undefined;finishFeedback(error??'Consulta atualizada.');},[finishFeedback]);
  useEffect(()=>{if(tab==='current'&&!data.loading&&!summaryData.loading)settleRefresh(revision,data.error??summaryData.error);},[tab,revision,data.loading,data.error,summaryData.loading,summaryData.error,settleRefresh]);
  const refreshDisabled=feedback.busy||(tab==='current'?(data.loading||summaryData.loading):historyLoading);
  const manualRefresh=()=>{if(refreshDisabled||!feedback.begin('Atualizando consulta…'))return;manualRevision.current=revision+1;refresh();};
  const activeAction=action&&action.kind!=='opening'&&action.session.id!==current?.id?undefined:action;
  const expiredAction=Boolean(action&&action.kind!=='opening'&&data.data&&!data.loading&&action.session.id!==current?.id);
  const opening=!disabled&&data.data?.session===null&&Boolean(client.context?.permissions.includes('cash.open'))&&(activeAction?.kind==='opening'||route.startsWith('/caixa/abertura'));
  useEffect(()=>{activeSession.current=current?.id;},[current?.id]);
  useEffect(()=>()=>{previewRequest.current++;},[]);
  useEffect(()=>{
    if(focusAfter.current&&!data.loading&&!activeAction){focusAfter.current=false;requestAnimationFrame(()=>document.getElementById('cash-title')?.focus());}
  },[data.loading,activeAction]);
  function changeTab(value:'current'|'history'){previewRequest.current++;setPreparing(false);setAction(undefined);setActionError('');setTab(value);}
  async function requireCurrent(id:string){const fresh=await client.call<SessionResult>('cash.getCurrent');if(!fresh.session||fresh.session.id!==id||fresh.session.status!=='open')throw new ServiceError('CASH_SESSION_CLOSED');validSession(client,fresh.session,id);}
  async function closePreview(){
    if(!current||disabled)return;const session=current,request=++previewRequest.current;setPreparing(true);setActionError('');
    try{const result=await client.call<{preview:Preview}>('cash.previewClose',{session_id:session.id});if(request===previewRequest.current&&activeSession.current===session.id)setAction({kind:'closing',session,preview:result.preview});}
    catch(error){if(request===previewRequest.current)setActionError(error instanceof Error?error.message:'Não foi possível consultar a prévia.');}
    finally{if(request===previewRequest.current)setPreparing(false);}
  }
  const prepareExitClose=useEffectEvent(()=>{void closePreview();});
  useEffect(()=>{if(route.includes('fechar-e-sair=sim')&&current?.id&&!disabled&&!action)queueMicrotask(()=>prepareExitClose());},[route,current?.id,disabled,action]);
  function openAction(kind:'supply'|'withdrawal'){if(current&&!disabled){setActionError('');setAction({kind,session:current});}}
  return <section className="real-page operational-cash cash-overview">{client.remember<{id:string}>('cash-authorized-attempt')&&<p className="real-notice">Há um movimento autorizado com resultado a conferir. <button className="sales-secondary" onClick={()=>{const prior=client.remember<{id:string}>('cash-authorized-attempt');if(prior)void client.call('cash.getAuthorizedResult',{intention_id:prior.id}).then(()=>{client.forget('cash-authorized-attempt');setNotice('Movimento confirmado. A mesma tentativa não será repetida.');refresh();}).catch((e:Error)=>setActionError(e.message));}}>Conferir tentativa autorizada</button></p>}<header className="real-heading"><div><h1 id="cash-title" tabIndex={-1}>Caixa</h1><p className="operational-section-description">Seu caixa, os meios de pagamento e o movimento desta sessão.</p></div><button className="sales-secondary" disabled={refreshDisabled} onClick={manualRefresh}>Atualizar</button></header>
    <QueryStatus loading={false} refreshMessage={feedback.message}/><nav className="cash-tabs" aria-label="Seções do caixa"><button aria-pressed={tab==='current'} disabled={!client.local} onClick={()=>changeTab('current')}>Caixa atual</button><button aria-pressed={tab==='history'} onClick={()=>changeTab('history')}>Caixas anteriores</button></nav>
    {!online&&<p className="cash-offline" role="status">Sem conexão de rede detectada. {client.local?'O caixa continua usando os dados locais deste terminal.':'As consultas dependem do contato com a loja.'}</p>}
    {notice&&<p className="real-notice" role="status">{notice}</p>}{actionError&&<p className="real-error" role="alert">{actionError}</p>}{expiredAction&&<p className="cash-stale" role="status">A sessão do caixa mudou. Confira o Caixa atual antes de continuar.</p>}
    {pendingOpening&&<section className="real-notice" role="status"><h2>Abertura anterior aguardando conferência</h2><p>Existe uma tentativa de abertura{pendingOpeningInput?' de '+money(pendingOpeningInput.opening_cents)+' em '+pendingOpeningInput.business_date:''}. Confira antes de informar outro valor. Se ela já foi gravada, o caixa será recuperado. Se não foi, a tentativa será cancelada sem abrir caixa.</p><button className="sales-secondary" disabled={preparing||data.loading} onClick={()=>void resolveOpening()}>{preparing?'Conferindo tentativa…':'Conferir e liberar tentativa anterior'}</button></section>}
    {tab==='current'?<><Load loading={data.loading||summaryData.loading} error={data.error} reload={refresh} refresh={manualRefresh} refreshDisabled={refreshDisabled} loadingText="Atualizando o caixa… Aguarde para operar." stale={Boolean(data.data&&(data.error||summaryData.error))} staleText="Mostrando a última consulta do caixa. Atualize antes de operar."/>{data.data&&<>
      <Coverage scope={data.data.scope} as_of={data.data.as_of}/>
      <div className="cash-dashboard"><div className="cash-overview-column"><section className="cash-panel cash-current-summary" aria-labelledby="cash-current-title"><header className="cash-panel-heading"><div><span className="cash-eyebrow">{client.deviceCode||'Terminal '+(client.context?.device_id?.slice(0,8)??'local')}</span><h2 id="cash-current-title">Meu caixa · acumulado desde a abertura</h2></div><span className={'cash-state '+(current?'is-open':'is-closed')}>{current?'Aberto':'Fechado'}</span></header>
        {current?<><dl className="cash-session-meta"><div><dt>Operador da abertura</dt><dd>{cashOperator(current.operator_id,client.context?.user_id,client.label)}</dd></div><div><dt>Aberto em</dt><dd>{cashTime(current.opened_at,current.time_zone)}</dd></div><div><dt>Dinheiro inicial</dt><dd>{money(current.opening_cents)}</dd></div></dl><SummaryMetrics summary={summary} session={current}/><div className="cash-current-actions"><button id="cash-supply-button" className="sales-secondary" disabled={disabled} title={client.context?.permissions.includes('cash.adjust')?undefined:'Solicitar autorização do gerente'} onClick={()=>openAction('supply')}><AppIcon name="add" size={17}/>Suprimento</button><button id="cash-withdrawal-button" className="sales-secondary" disabled={disabled} title={client.context?.permissions.includes('cash.adjust')?undefined:'Solicitar autorização do gerente'} onClick={()=>openAction('withdrawal')}><AppIcon name="arrowLeft" size={17}/>Sangria</button>{(client.context?.permissions.includes('credit.receive')||client.context?.permissions.includes('credit.manage'))&&client.context.permissions.includes('catalog.read')&&<a className={'sales-secondary'+(disabled?' is-disabled':'')} aria-disabled={disabled} href={disabled?undefined:'#/clientes'}><AppIcon name="customers" size={17}/>Receber fiado</a>}</div><p className="cash-panel-hint">Para receber fiado, selecione o cliente e registre o pagamento no caixa.</p><p className="cash-sync-status">{current.pending_sync?'Há movimentos desta sessão aguardando envio.':'Nenhuma pendência de envio informada para esta sessão.'}</p><details className="cash-session-identifiers"><summary>Identificação da sessão</summary><p>Sessão: <code>{current.id}</code></p><p>Terminal: <code>{current.device_id}</code></p><p>Data comercial: {current.business_date.split('-').reverse().join('/')} · {current.time_zone}</p></details></>:<div className="cash-empty cash-closed"><AppIcon name="cash" size={34}/><h3>Você não possui caixa aberto neste terminal</h3><p>Informe o dinheiro que já está na gaveta antes de iniciar as vendas.</p><button id="open-cash-button" className="sales-primary" disabled={disabled||!client.context?.permissions.includes('cash.open')} onClick={()=>setAction({kind:'opening'})}>Abrir caixa</button></div>}
      </section>{client.context?.permissions.includes('cash.adjust')&&<CashRanking client={client} revision={revision} online={online}/>}</div><div className="cash-overview-column"><PaymentBalances session={current??undefined} summary={summary}/>{summaryData.error&&<p className="cash-stale" role="status">{summaryData.error} Atualize para conferir os totais.</p>}</div><div className="cash-overview-column cash-movements-column">{current?<CashMovements key={current.id} client={client} session={current} revision={revision} actionsDisabled={disabled} onCloseCash={()=>void closePreview()}/>:<section className="cash-panel"><header className="cash-panel-heading"><h2>Movimentações recentes</h2><AppIcon name="reports"/></header><div className="cash-book-empty">Os movimentos e a conferência aparecem quando houver um caixa aberto.</div></section>}{preparing&&<p role="status">Consultando a prévia de fechamento…</p>}</div></div>
    </>}</>:<><p className="cash-panel-hint">{client.local?'Sessões deste terminal.':'A abertura, os movimentos e o fechamento são realizados no terminal Windows.'}</p><CashHistory onSettled={settleRefresh} onLoadingChange={setHistoryLoading} client={client} revision={revision} initialSession={linked?route.split('/')[3]:undefined} origin={linked?route.split('/')[4]:undefined}/></>}
    {opening&&client.local&&!pendingOpening&&<FormDialog title="Abrir caixa" fields={[{key:'amount',label:'Dinheiro inicial (R$)',value:'0,00',selectOnFocus:true}]} onClose={()=>{setAction(undefined);window.location.hash=route.includes('retorno=venda')?openingForSale.current?'/vendas/nova':'/vendas':'/caixa';openingForSale.current=false;}} onSubmit={async values=>{const time_zone=Intl.DateTimeFormat().resolvedOptions().timeZone,business_date=new Intl.DateTimeFormat('en-CA',{timeZone:time_zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());await client.mutate('cash.open',{input:{opening_cents:cents(values.amount),business_date,time_zone}},'cash-open');openingForSale.current=route.includes('retorno=venda');focusAfter.current=!openingForSale.current;setNotice('Caixa aberto neste terminal.');}}/>}
    {activeAction&&(activeAction.kind==='supply'||activeAction.kind==='withdrawal')&&<FormDialog title={activeAction.kind==='supply'?'Suprimento':'Sangria'} description="Confira operação, valor, sessão e motivo. Se necessário, solicite autorização do gerente para esta operação. O usuário conectado continuará o mesmo." fields={[{key:'amount',label:'Valor em dinheiro (R$)'},{key:'reason',label:'Motivo'},...(!client.context?.permissions.includes('cash.adjust')?[{key:'manager_login',label:'Login do gerente',autoComplete:'off'},{key:'manager_password',label:'Senha do gerente',type:'password',autoComplete:'off'},{key:'authorization_mode',label:'Autorização',value:'online',options:[{value:'online',label:'Online'},{value:'offline',label:'Offline com autorização local válida'}]}]:[])]} onClose={()=>setAction(undefined)} onSubmit={async values=>{await requireCurrent(activeAction.session.id);const input={session_id:activeAction.session.id,amount_cents:cents(values.amount),reason:values.reason};if(client.context?.permissions.includes('cash.adjust'))await client.mutate(activeAction.kind==='supply'?'cash.registerSupply':'cash.registerWithdrawal',{input},'cash-movement');else{const prior=client.remember<{id:string;kind:string;input:typeof input}>('cash-authorized-attempt');if(prior&&(prior.kind!==activeAction.kind||JSON.stringify(prior.input)!==JSON.stringify(input)))throw new Error('Há uma autorização com resultado incerto. Confira os movimentos e repita os mesmos valores antes de iniciar outra tentativa.');const intention_id=prior?.id??crypto.randomUUID();client.remember('cash-authorized-attempt',{id:intention_id,kind:activeAction.kind,input});try{await client.call('cash.authorizeMovement',{intention_id,kind:activeAction.kind,input,login:values.manager_login,password:values.manager_password,offline:values.authorization_mode==='offline'});client.forget('cash-authorized-attempt');}catch(e){if(e instanceof ServiceError&&['INVALID_CREDENTIALS','INVALID_OFFLINE_CREDENTIALS','OFFLINE_AUTHORIZATION_EXPIRED','CASH_MANAGER_AUTHORIZATION_EXPIRED','PERMISSION_DENIED','INSUFFICIENT_CASH','CASH_SESSION_REQUIRED','CASH_SESSION_CLOSED','INVALID_CASH_AMOUNT','REASON_REQUIRED','CASH_AUTHORIZATION_INVALID'].includes(e.code))client.forget('cash-authorized-attempt');throw e;}}setNotice((activeAction.kind==='supply'?'Suprimento registrado':'Sangria registrada')+' nesta sessão.');}}/>}
    {activeAction?.kind==='closing'&&<FormDialog title="Conferência e fechamento" description="Confira os valores contados em cada meio. Qualquer diferença exige uma justificativa." fields={[...cashMethods.map(method=>({key:method,label:cashMethodNames[method]+' contado (R$)',value:currency(activeAction.preview.expected_by_method[method])})),{key:'reason',label:'Motivo da diferença (se houver)',optional:true}]} preview={values=><div className="cash-closing-preview"><h3>Prévia da conferência</h3>{cashMethods.map(method=>{let counted;try{counted=cents(values[method]);}catch{/* Incomplete input does not count as zero. */}const expected=activeAction.preview.expected_by_method[method];return <div key={method}><strong>{cashMethodNames[method]}</strong><span>Esperado {money(expected)}</span><span>Diferença {counted===undefined?'não conferida':!Number.isSafeInteger(counted-expected)?'fora da faixa suportada':money(counted-expected)}</span></div>;})}</div>} onClose={()=>{setAction(undefined);if(window.location.hash.includes('fechar-e-sair=sim'))window.location.hash='/caixa';}} onSubmit={async values=>{await requireCurrent(activeAction.session.id);const counted=Object.fromEntries(cashMethods.map(method=>[method,cents(values[method])]));if(cashMethods.some(method=>!Number.isSafeInteger(counted[method]-activeAction.preview.expected_by_method[method])))throw new Error('A diferença ultrapassa a faixa suportada. Confira os valores contados.');if(cashMethods.some(method=>counted[method]!==activeAction.preview.expected_by_method[method])&&!values.reason.trim())throw new Error('Informe o motivo da diferença de conferência.');await client.mutate('cash.close',{input:{session_id:activeAction.session.id,expected_version:activeAction.preview.session_version,expected_device_seq:activeAction.preview.previous_device_seq,counted_by_method:counted,reason:values.reason.trim()||null}},'cash-close:'+activeAction.session.id);focusAfter.current=true;setNotice('Caixa fechado. A conferência foi preservada em Caixas anteriores.');if(route.includes('fechar-e-sair=sim')){await client.logout();window.location.hash='/vendas';}}}/>}
  </section>;
}
