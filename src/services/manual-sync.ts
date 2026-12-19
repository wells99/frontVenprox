import type { Client } from "./client";
import type { Sync } from "./models";
export async function syncManually(
  client: Client,
  signal: AbortSignal,
): Promise<Sync> {
  await client.call("sync.requestRetry");
  const until = Date.now() + 180000;
  while (!signal.aborted && Date.now() < until) {
    const status = await client.call<
      Sync & { retry_requested_at: string | null }
    >("sync.getStatus");
    if (signal.aborted) throw new Error("Consulta interrompida.");
    const contacted = Boolean(
      status.retry_requested_at &&
      status.last_contact_at &&
      status.last_contact_at >= status.retry_requested_at,
    );
    if (status.phase === "idle" && contacted) return status;
    if (
      [
        "blocked",
        "upgrade_required",
        "recovery_required",
        "retry_wait",
      ].includes(status.phase) &&
      status.last_code
    )
      throw new Error(
        "O envio não terminou: " +
          status.last_code +
          ". As pendências foram preservadas.",
      );
    await new Promise<void>((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        signal.removeEventListener("abort", finish);
        resolve();
      };
      const timer = setTimeout(finish, 250);
      signal.addEventListener("abort", finish, { once: true });
    });
  }
  throw new Error(
    "A tentativa continua sem confirmação. Confira Envios e suporte antes de tentar novamente.",
  );
}
