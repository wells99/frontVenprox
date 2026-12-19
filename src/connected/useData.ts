import { useEffect, useEffectEvent, useRef, useState } from "react";
import {useFeedback} from './useFeedback';
export function useData<T>(
  load: () => Promise<T>,
  key: string | number,
  options: { keepPreviousData?: boolean; enabled?: boolean } = {},
) {
  const feedback=useFeedback(),finishFeedback=feedback.finish,manual=useRef(false);
  const execute = useEffectEvent(load),
    [version, refresh] = useState(0),
    [state, setState] = useState<{
      key?: string | number;
      version?: number;
      data?: T;
      error?: string;
    }>({});
  useEffect(() => {
    if (options.enabled === false) return;
    let active = true;
    execute()
      .then((data) => {
        if (active) {setState({ key, version, data });if(manual.current){manual.current=false;finishFeedback('Consulta atualizada.');}}
      })
      .catch((e: unknown) => {
        if (active) {
          setState(previous=>({
            key,
            version,
            ...((options.keepPreviousData||previous.key===key)&&previous.data?{data:previous.data}:{}),
            error: e instanceof Error ? e.message : "Consulta indisponível.",
          }));
          if(manual.current){manual.current=false;finishFeedback(e instanceof Error?e.message:'Não foi possível atualizar a consulta.');}
        }
      });
    return () => {
      active = false;
    };
  }, [key, version, options.keepPreviousData, options.enabled,finishFeedback]);
  const loading=options.enabled!==false&&(state.key!==key||state.version!==version);
  const manualRefresh=()=>{if(options.enabled===false||loading||!feedback.begin('Atualizando consulta…'))return;manual.current=true;refresh(n=>n+1);};
  const controls={refresh:manualRefresh,refreshMessage:feedback.message,refreshDisabled:options.enabled===false||loading||feedback.busy};
  if (options.enabled === false) return { ...controls,data: undefined, error: undefined, loading: false, reload: () => refresh(n=>n+1) };
  return state.key === key && state.version === version
    ? { ...controls,...state, loading: false, reload: () => refresh((n) => n + 1) }
    : {
        ...controls,
        // Refresh the same query without unmounting its table or resetting scroll.
        data: options.keepPreviousData || state.key === key ? state.data : undefined,
        error: undefined,
        loading: true,
        reload: () => refresh((n) => n + 1),
      };
}

export function useDebouncedValue<T>(value: T, delay = 150) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}
