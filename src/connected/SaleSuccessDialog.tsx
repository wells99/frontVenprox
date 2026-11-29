import { DemoDialog } from "../features/sales/DemoDialog";
import { formatMoney, type Sale } from "../services/models";

export function SaleSuccessDialog({
  sale,
  onClose,
  onNewSale,
  onReceipt,
}: {
  sale: Sale;
  onClose: () => void;
  onNewSale: () => void;
  onReceipt: () => void;
}) {
  return (
    <DemoDialog
      title="Venda feita com sucesso!!"
      eyebrow="Pagamento confirmado · venda gravada"
      onClose={onClose}
    >
      <div className="sale-dialog-body">
        <p>
          Venda {sale.number} · {formatMoney(sale.total_cents)}
        </p>
        <p>Venda feita com sucesso!!</p>
      </div>
      <footer className="connected-sale-success-actions">
        <button data-initial-focus className="sales-primary" onClick={onNewSale}>
          Iniciar nova venda
        </button>
        <button onClick={onReceipt}>Comprovante não fiscal</button>
        <button onClick={onClose}>Voltar ao histórico</button>
      </footer>
    </DemoDialog>
  );
}
