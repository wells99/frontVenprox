import { useRef, useState, type ReactNode } from 'react'
import { AppIcon, type IconName } from '../ui/AppIcon'
import { DemoDialog } from '../features/sales/DemoDialog'

export function PageHeading({title,description,actions,children}:{title:string;description?:string;actions?:ReactNode;children?:ReactNode}) {
  return <><header className="sales-header"><h1>{title}</h1>{children}</header>{(description||actions)&&<div className="sales-actions operational-actions">{description&&<p>{description}</p>}{actions}</div>}</>
}

export function EmptyState({title,description,icon='search',children}:{title:string;description:string;icon?:IconName;children?:ReactNode}) {
  return <div className="sales-empty"><AppIcon name={icon} size={38}/><h2>{title}</h2><p>{description}</p>{children}</div>
}

export function UpcomingFeature({name,description,children,className='sales-secondary'}:{name:string;description:string;children?:ReactNode;className?:string}) {
  const [open,setOpen]=useState(false)
  const trigger=useRef<HTMLButtonElement>(null)
  function close(){setOpen(false);requestAnimationFrame(()=>trigger.current?.focus())}
  return <><button ref={trigger} type="button" className={className} onClick={()=>setOpen(true)} aria-haspopup="dialog">{children??name}<span className="upcoming-badge">Em breve</span></button>{open&&<DemoDialog title={name} eyebrow="Recurso em preparação" onClose={close}><div className="sale-dialog-body"><p>{description}</p></div><footer><button data-initial-focus className="sales-primary" onClick={close}>Entendi</button></footer></DemoDialog>}</>
}
