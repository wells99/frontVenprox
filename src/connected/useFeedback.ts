import {useCallback,useEffect,useRef,useState} from 'react';

export const feedbackDuration=5000;
export function useFeedback(){
  const [message,setMessage]=useState(''),[busy,setBusy]=useState(false),locked=useRef(false),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const clear=useCallback(()=>{clearTimeout(timer.current);timer.current=undefined;locked.current=false;setBusy(false);setMessage('');},[]);
  const begin=useCallback((text:string)=>{if(locked.current)return false;locked.current=true;clearTimeout(timer.current);setBusy(true);setMessage(text);return true;},[]);
  const finish=useCallback((text:string)=>{clearTimeout(timer.current);if(!text){clear();return;}locked.current=true;setBusy(true);setMessage(text);timer.current=setTimeout(clear,feedbackDuration);},[clear]);
  useEffect(()=>()=>{clearTimeout(timer.current);locked.current=false;},[]);
  return {message,busy,begin,finish,clear};
}
export function useNotice(){const feedback=useFeedback();return [feedback.message,feedback.finish] as const;}
