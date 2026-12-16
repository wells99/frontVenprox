import { useEffect, useEffectEvent, useState } from "react";
export function useData<T>(
  load: () => Promise<T>,
  key: string | number,
  options: { keepPreviousData?: boolean; enabled?: boolean } = {},
) {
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
        if (active) setState({ key, version, data });
      })
      .catch((e: unknown) => {
        if (active)
          setState(previous=>({
            key,
            version,
            ...((options.keepPreviousData||previous.key===key)&&previous.data?{data:previous.data}:{}),
            error: e instanceof Error ? e.message : "Consulta indisponível.",
          }));
      });
    return () => {
      active = false;
    };
  }, [key, version, options.keepPreviousData, options.enabled]);
  if (options.enabled === false) return { data: undefined, error: undefined, loading: false, reload: () => refresh(n=>n+1) };
  return state.key === key && state.version === version
    ? { ...state, loading: false, reload: () => refresh((n) => n + 1) }
    : {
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
