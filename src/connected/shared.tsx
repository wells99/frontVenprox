import { useEffect, useRef, useState, type ReactNode } from "react";
import { DemoDialog } from "../features/sales/DemoDialog";
import { formatTime } from "../services/models";
import { fieldLimit, formatPhone } from "../services/input-limits";
// Both alternatives reserve their wrapped height, even while the status is empty.
export function QueryStatus({loading, stale=false, loadingText="Atualizando dados…", staleText="Mostrando a última consulta. Tente atualizar novamente.",refreshMessage=''}: {loading:boolean; stale?:boolean; loadingText?:string; staleText?:string;refreshMessage?:string}) {
  return <div className="query-status-slot">
    <span className="query-status-size" aria-hidden="true" data-text={loadingText}/>
    <span className="query-status-size" aria-hidden="true" data-text={staleText}/>
    <span className="query-status-size" aria-hidden="true" data-text={refreshMessage}/>
    <p className={'query-status'+(stale?' is-stale':'')} role="status" aria-live="polite">{refreshMessage||(loading?loadingText:stale?staleText:'')}</p>
  </div>;
}
export function Load({
  loading,
  error,
  reload,
  refresh,
  refreshDisabled,
  refreshMessage,
  loadingText="Carregando dados…",
  stale=false,
  staleText="",
}: {
  loading: boolean;
  error?: string;
  reload: () => void;
  refresh?:()=>void;
  refreshDisabled?:boolean;
  refreshMessage?:string;
  loadingText?: string;
  stale?: boolean;
  staleText?: string;
}) {
  return <><QueryStatus loading={loading} stale={stale} loadingText={loadingText} staleText={staleText} refreshMessage={refreshMessage}/>{!loading && error ? (
    <div role="alert" className="real-error">
      <p>{error}</p>
      <button disabled={refreshDisabled} onClick={refresh??reload}>Tentar novamente</button>
    </div>
  ) : null}</>;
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
  maxLength?: number;
  mirrorFrom?: string;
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
      Object.fromEntries(fields.map((f) => [f.key, f.type === 'tel' ? formatPhone(f.value ?? '') : f.value ?? f.options?.[0]?.value ?? ""])),
    ),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    lock = useRef(false);
  const edited = useRef(new Set<string>());
  function change(field: Field, value: string) {
    edited.current.add(field.key);
    setValues(previous => {
      const next = { ...previous, [field.key]: value };
      for (const target of fields) if (target.mirrorFrom === field.key && !edited.current.has(target.key))
        next[target.key] = value.slice(0, target.maxLength ?? fieldLimit(target.key, target.type));
      return next;
    });
  }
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
          const submitted = Object.fromEntries(fields.map(field => [field.key, field.type === 'tel' ? values[field.key].replace(/\D/g, '') : values[field.key]]));
          void onSubmit(submitted)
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
                    change(field, e.target.value)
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
                    change(field, field.type === 'tel' ? formatPhone(e.target.value) : (field.digitsOnly ? e.target.value.replace(/[^0-9]/g, "") : e.target.value).slice(0, field.maxLength ?? fieldLimit(field.key, field.type)))
                  }
                  onFocus={field.selectOnFocus ? (e) => e.currentTarget.select() : undefined}
                  inputMode={field.digitsOnly ? "numeric" : undefined}
                  autoComplete={field.autoComplete}
                  maxLength={field.maxLength ?? fieldLimit(field.key, field.type)}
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
