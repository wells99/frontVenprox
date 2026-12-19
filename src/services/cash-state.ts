import type {CashMovement,Method} from './models';

export const cashMethods=['cash','pix','debit','credit'] as const;
export const cashMethodNames={cash:'Dinheiro',pix:'Pix',debit:'Débito',credit:'Crédito'} as const;
export const cashMovementNames:Record<CashMovement['kind'],string>={opening:'Abertura',supply:'Suprimento',withdrawal:'Sangria',sale:'Venda',refund:'Restituição',credit_receipt:'Recebimento de fiado',credit_reversal:'Reversão de recebimento de fiado'};
export const cashChanges=new Set(['cash.terminate','cash.authorizeMovement','cash.open','cash.registerSupply','cash.registerWithdrawal','cash.close','sales.complete','sales.completeCredit','sales.reverse','credit.record']);
export function cashMovementQuery(sessionId:string,options:{expanded:boolean;after?:string;kind?:string;method?:string;origin?:string}){
  return {id:sessionId,query:{order:'recent',limit:options.expanded?25:5,
    ...(options.expanded&&options.after?{after:options.after}:{}),
    ...(options.expanded&&options.kind?{kind:options.kind}:{}),
    ...(options.expanded&&options.method?{method:options.method}:{}),
    ...(options.expanded&&options.origin?{origin_id:options.origin}:{}),
  }};
}
export function cashOperator(id:string|undefined,currentId:string|undefined,name:string){
  return id&&id===currentId&&name.trim()?name:id?'Operador · '+id.slice(0,8):'Operador não informado';
}
export function cashTime(instant:string,timeZone:string){
  try{return new Intl.DateTimeFormat('pt-BR',{timeZone,dateStyle:'short',timeStyle:'short'}).format(new Date(instant));}
  catch{return instant+' · fuso não disponível';}
}
export function cashSaleId(movement:CashMovement){return movement.kind==='sale'?movement.origin_id:undefined;}
export const isCashMethod=(method:string):method is Method=>cashMethods.some(item=>item===method);
