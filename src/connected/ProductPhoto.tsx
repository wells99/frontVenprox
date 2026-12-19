import {useEffect,useState} from 'react';
import type {Client} from '../services/client';
import {DemoDialog} from '../features/sales/DemoDialog';

import {productPhotosChanged,refreshProductPhotos} from '../services/product-photos';
export function ProductPhoto({client,id,name,large=false}:{client:Client;id:string;name:string;large?:boolean}){
  const [photo,setPhoto]=useState<string|null>(null),[revision,setRevision]=useState(0);
  useEffect(()=>{const refresh=()=>setRevision(v=>v+1);window.addEventListener(productPhotosChanged,refresh);return()=>window.removeEventListener(productPhotosChanged,refresh);},[]);
  useEffect(()=>{let active=true;if(!client.local)return;void client.call<{data_url:string|null}>('media.get',{product_id:id}).then(value=>{if(active)setPhoto(value.data_url?.startsWith('data:image/jpeg;base64,')?value.data_url:null);}).catch(()=>{if(active)setPhoto(null);});return()=>{active=false;};},[client,id,revision]);
  if(!client.local)return null;
  return <span className={'product-photo'+(large?' is-large':'')}>{photo?<img src={photo} alt={'Foto de '+name}/>:<span aria-hidden="true">▧</span>}</span>;
}
export function ProductPhotoEditor({client,id,name,onClose}:{client:Client;id:string;name:string;onClose:()=>void}){
  const [busy,setBusy]=useState(false),[notice,setNotice]=useState('');
  return <DemoDialog title={'Foto de '+name} onClose={onClose}><div className="product-photo-editor"><ProductPhoto client={client} id={id} name={name} large/><p>Selecione uma foto JPG, PNG ou WebP de até 10 MB. Ela será ajustada para exibição no catálogo e salva na conta Google conectada.</p><button className="sales-primary" disabled={busy} onClick={()=>{setBusy(true);setNotice('');void client.call<{canceled?:boolean;pending?:boolean}>('media.upload',{product_id:id}).then(result=>{if(!result.canceled){refreshProductPhotos();setNotice(result.pending?'Foto salva neste computador. O envio ao Google Drive está pendente; confira a conexão em Configurações.':'Foto salva no Google Drive.');}}).catch((error:Error)=>setNotice(error.message)).finally(()=>setBusy(false));}}>Selecionar ou trocar foto</button>{busy&&<p role="status">Preparando e enviando foto…</p>}{notice&&<p role="status">{notice}</p>}</div><footer><button data-initial-focus disabled={busy} onClick={onClose}>Concluir</button></footer></DemoDialog>;
}
