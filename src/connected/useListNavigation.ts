import { useEffect } from 'react';

// Selection never confirms a business operation. Only existing detail/edit controls open.
export function useListNavigation() {
  useEffect(()=>{
    const rowFor=(target:EventTarget|null)=>target instanceof Element?target.closest<HTMLTableRowElement>('tbody tr'):null;
    const select=(row:HTMLTableRowElement,focus:boolean)=>{
      const table=row.closest('table');
      table?.classList.add('has-list-selection');
      table?.querySelectorAll('[data-list-selected]').forEach(item=>item.removeAttribute('data-list-selected'));
      row.dataset.listSelected='true';row.tabIndex=0;
      if(focus)row.focus({preventScroll:true});
      row.scrollIntoView({block:'nearest'});
    };
    const open=(row:HTMLTableRowElement)=>{
      const action=Array.from(row.querySelectorAll<HTMLElement>('a,button')).find(item=>!item.matches(':disabled')&&(item.hasAttribute('data-row-open')||/^(Editar|Abrir|Ver |Detalh|Entrada ou contagem)/i.test(item.getAttribute('aria-label')??item.textContent?.trim()??'')));
      if(action)action.click();else {const details=row.querySelector('details');if(details)details.open=!details.open;}
    };
    const click=(event:MouseEvent)=>{const row=rowFor(event.target);if(row)select(row,!(event.target as Element).closest('input,select,textarea,button,a,summary'))};
    const double=(event:MouseEvent)=>{const row=rowFor(event.target);if(row&&!(event.target as Element).closest('input,select,textarea,button,a,summary')){event.preventDefault();open(row)}};
    const key=(event:KeyboardEvent)=>{
      if(event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey)return;
      const row=rowFor(event.target);if(!row||(event.target as Element).closest('input,select,textarea,[contenteditable=true]'))return;
      if(event.key==='ArrowDown'||event.key==='ArrowUp'){
        event.preventDefault();event.stopPropagation();
        const rows=Array.from(row.parentElement?.querySelectorAll<HTMLTableRowElement>('tr')??[]);
        select(rows[Math.max(0,Math.min(rows.length-1,rows.indexOf(row)+(event.key==='ArrowDown'?1:-1)))],true);
      }else if(event.target===row&&event.key==='Enter'){event.preventDefault();open(row)}
    };
    document.addEventListener('click',click);document.addEventListener('dblclick',double);document.addEventListener('keydown',key);
    return()=>{document.removeEventListener('click',click);document.removeEventListener('dblclick',double);document.removeEventListener('keydown',key)};
  },[]);
}
