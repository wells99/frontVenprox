import { useEffect, useRef, useState, type ReactNode } from "react";
import { DemoDialog } from "../features/sales/DemoDialog";
import { formatTime } from "../services/models";
export function Load({
  loading,
  error,
  reload,
}: {
  loading: boolean;
  error?: string;
  reload: () => void;
}) {
  return loading ? (
    <p role="status">Carregando dados…</p>
  ) : error ? (
    <div role="alert" className="real-error">
      <p>{error}</p>
      <button onClick={reload}>Tentar novamente</button>
    </div>
  ) : null;
}
export function Coverage({ scope, as_of }: { scope?: string; as_of?: string }) {
  return (
    <p className="real-coverage">
      {scope === "local_terminal"
        ? "Dados deste terminal"
        : scope === "server_received"
          ? "Recebido pela loja — pode haver operações ainda nos terminais"
          : "Abrangência não informada"}
      {as_of ? " · Consultado em " + formatTime(as_of) : ""}
    </p>
  );
}
export type Field = {
  key: string;
  label: string;
  value?: string;
  type?: string;
  options?: { value: string; label: string }[];
  optional?: boolean;
  autoComplete?: string;
  digitsOnly?: boolean;
  selectOnFocus?: boolean;
};
export function FormDialog({
  title,
  fields,
  onSubmit,
  onClose,
  description,
  preview,
}: {
  title: string;
  fields: Field[];
  onSubmit: (values: Record<string, string>) => Promise<void>;
  onClose: () => void;
  description?: string;
  preview?: (values:Record<string,string>)=>ReactNode;
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
      Object.fromEntries(fields.map((f) => [f.key, f.value ?? f.options?.[0]?.value ?? ""])),
    ),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    lock = useRef(false);
  const focus = useRef(document.activeElement as HTMLElement | null);
  useEffect(
    () => () => {
      requestAnimationFrame(() => focus.current?.focus());
    },
    [],
  );
  return (
    <DemoDialog title={title} eyebrow="Venprox" onClose={onClose} locked={busy}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (lock.current) return;
          lock.current = true;
          setBusy(true);
          setError("");
          void onSubmit(values)
            .then(onClose)
            .catch((e: unknown) =>
              setError(
                e instanceof Error ? e.message : "Não foi possível salvar.",
              ),
            )
            .finally(() => {
              lock.current = false;
              setBusy(false);
            });
        }}
      >
        <div className="sale-dialog-body real-form">
          {description && <p>{description}</p>}
          {fields.map((field, index) => (
            <label key={field.key}>
              {field.label}
              {field.options ? (
                <select
                  aria-label={field.label}
                  data-initial-focus={index === 0 ? "" : undefined}
                  disabled={busy}
                  required={!field.optional}
                  value={values[field.key]}
                  onChange={(e) =>
                    setValues({ ...values, [field.key]: e.target.value })
                  }
                >
                  {field.options.map((o) => (
                    <option value={o.value} key={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  aria-label={field.label}
                  data-initial-focus={index === 0 ? "" : undefined}
                  disabled={busy}
                  required={!field.optional}
                  type={field.type ?? "text"}
                  value={values[field.key]}
                  onChange={(e) =>
                    setValues({ ...values, [field.key]: field.digitsOnly ? e.target.value.replace(/[^0-9]/g, "") : e.target.value })
                  }
                  onFocus={field.selectOnFocus ? (e) => e.currentTarget.select() : undefined}
                  inputMode={field.digitsOnly ? "numeric" : undefined}
                  autoComplete={field.autoComplete}
                  maxLength={field.type === "password" ? 128 : 500}
                />
              )}
            </label>
          ))}
          {error && (
            <p className="real-error" role="alert">
              {error}
            </p>
          )}
          {preview&&<div className="form-preview">{preview(values)}</div>}
          {busy && <p role="status">Salvando neste terminal…</p>}
        </div>
        <footer>
          <button
            type="button"
            className="sales-secondary"
            disabled={busy}
            onClick={onClose}
          >
            Voltar
          </button>
          <button className="sales-primary" disabled={busy}>
            Confirmar
          </button>
        </footer>
      </form>
    </DemoDialog>
  );
}
