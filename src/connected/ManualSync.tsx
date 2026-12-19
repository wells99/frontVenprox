import { useEffect, useRef } from "react";
import {useFeedback} from './useFeedback';
import type { Client } from "../services/client";
import { syncManually } from "../services/manual-sync";
import { syncCycleMessage } from '../services/settings-state';
export function ManualSync({
  client,
  onFinished,
  disabled=false,
  onBusyChange,
}: {
  client: Client;
  onFinished: () => void;
  disabled?:boolean;
  onBusyChange?:(busy:boolean)=>void;
}) {
  const feedback=useFeedback(),busy=feedback.busy,message=feedback.message,
    controller = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(()=>{onBusyChange?.(busy);},[busy,onBusyChange]);
  useEffect(()=>()=>onBusyChange?.(false),[onBusyChange]);
  if (!client.local) return null;
  return (
    <div className="real-manual-sync">
      <button
        disabled={busy||disabled}
        onClick={() => {
          if (disabled||!feedback.begin('Envio manual solicitado. Aguarde a resposta; a central pode levar até dois minutos.')) return;
          const control = new AbortController();
          controller.current = control;
          void syncManually(client, control.signal)
            .then((status) => {
              if (!control.signal.aborted) {
                onFinished();
                feedback.finish(
                  syncCycleMessage(status,client.visiblePending().length),
                );
              }
            })
            .catch((error: unknown) => {
              if (!control.signal.aborted) {
                onFinished();
                feedback.finish(
                  error instanceof Error
                    ? error.message
                    : "Não foi possível confirmar o envio.",
                );
              }
            });
        }}
      >
        Enviar e atualizar agora
      </button>
      {message && <p role="status">{message}</p>}
    </div>
  );
}
