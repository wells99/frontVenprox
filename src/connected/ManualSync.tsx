import { useEffect, useRef, useState } from "react";
import type { Client } from "../services/client";
import { syncManually } from "../services/manual-sync";
export function ManualSync({
  client,
  onFinished,
}: {
  client: Client;
  onFinished: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    controller = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => controller.current?.abort(), []);
  if (!client.local) return null;
  return (
    <div className="real-manual-sync">
      <button
        disabled={busy}
        onClick={() => {
          if (busy) return;
          const control = new AbortController();
          controller.current = control;
          setBusy(true);
          setMessage(
            "Envio manual solicitado. A agenda automática mantém sua configuração.",
          );
          void syncManually(client, control.signal)
            .then((status) => {
              if (!control.signal.aborted) {
                onFinished();
                setMessage(
                  status.pending
                    ? "Ciclo concluído. Ainda há operações pendentes; envie novamente."
                    : "Envio concluído. Catálogo atualizado.",
                );
              }
            })
            .catch((error: unknown) => {
              if (!control.signal.aborted) {
                onFinished();
                setMessage(
                  error instanceof Error
                    ? error.message
                    : "Não foi possível confirmar o envio.",
                );
              }
            })
            .finally(() => {
              if (!control.signal.aborted) setBusy(false);
            });
        }}
      >
        Enviar e atualizar agora
      </button>
      {message && <p role="status">{message}</p>}
    </div>
  );
}
