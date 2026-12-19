export const csvStateLabel=(state:string)=>({staging:'Em simulação',ready:'Pronto para revisão',applying:'Aplicando',completed:'Concluído',preview:'Prontas para aplicar',applied:'Aplicadas',rejected:'Rejeitadas',conflict:'Em conflito',awaiting_send:'Aguardando envio',received:'Recebida pela central',local_unchanged:'Sem alteração local'}[state]??state);
const messages:Record<string,string>={
 READY:'Linha válida para confirmação.',APPLIED:'Produto gravado.',UNCHANGED:'Produto já cadastrado com os mesmos dados. Nada foi alterado.',
 INVALID_CSV_ACTIVE:'O campo ativo deve ser sim ou nao. true/false não fazem parte do modelo.',
 INVALID_CSV_UNIT:'Unidade inválida. Use unit, kg, g, liter, milliliter, box ou pack. Para unidade/peça use unit; para caixa use box.',
 INVALID_PRODUCT_VALUE:'Confira a unidade e os valores de venda e custo. Use as unidades do modelo e valores sem separador de milhar.',
 INVALID_CSV_MONEY:'Preço ou custo inválido. Informe reais como 12,50, sem R$ nem separador de milhar.',
 INVALID_CSV_QUANTITY:'Estoque inicial inválido. Informe quantidade positiva, com até três casas decimais; unit, box e pack exigem inteiros.',
 IMPORT_STOCK_CONFIRMATION_REQUIRED:'O CSV contém estoque_inicial. Marque Solicitar estoque inicial e inicie outro lote, ou deixe essa coluna vazia para importar só os cadastros.',
 IMPORT_STOCK_ALREADY_MOVED:'Este produto já tem movimentação de estoque. O saldo inicial não pode substituir os movimentos existentes.',
 IMPORT_PRODUCT_EXISTS:'Este código já existe com dados diferentes. Exporte o catálogo e use Atualização com versão para revisar esse produto.',
 IMPORT_INACTIVE_EXISTS:'Este código pertence a um produto inativo. Revise uma atualização com ID e versão; a importação não o reativa automaticamente.',
 IMPORT_DUPLICATE_IN_FILE:'Código interno, código de barras ou ID de origem repetido neste arquivo. Corrija as linhas duplicadas.',
 BARCODE_IN_USE:'Código de barras já usado por outro produto, inclusive inativo. Confira o cadastro existente.',
 PRODUCT_CODE_IN_USE:'Código interno já usado por outro produto.',
 VERSION_CONFLICT:'O produto mudou desde a exportação ou simulação. Exporte novamente e revise a versão.',
 IMPORT_IDENTITY_CONFLICT:'ID, código interno e ID de origem apontam para produtos diferentes. Confira a identificação.',
 IMPORT_FOREIGN_PRODUCT:'O ID informado não foi encontrado nesta loja.',
 IMPORT_REQUIRED_FIELDS:'Novo produto exige codigo_interno, nome, unidade e preco_venda.',
 PRODUCT_CODE_REQUIRED:'Informe codigo_interno.',
 INVALID_BARCODE:'Use até 10 códigos de barras, somente números, separados por |. Preserve os zeros iniciais.',
 CATEGORY_UNAVAILABLE:'A categoria informada não existe ou está inativa.',
 IMPORT_CATEGORY_AMBIGUOUS:'Há mais de uma categoria com esse nome. Informe categoria_id.',
 UNIT_HAS_MOVEMENTS:'A unidade de um produto que já tem movimentos não pode ser alterada.',
 PERMISSION_DENIED:'Seu usuário não possui a permissão necessária para esta linha.',
 INVALID_TEXT:'Nome ou código vazio, longo demais ou com caracteres inválidos.',
};
export function csvRowExplanation(row:{code:string;raw:Record<string,string>}){
 const main=messages[row.code]??'Não foi possível aplicar esta linha. Confira os dados; use o código abaixo ao solicitar suporte.';
 const hints:string[]=[];
 if(row.code!=='READY'&&row.code!=='APPLIED'&&row.code!=='UNCHANGED'){
  if(row.raw.unidade&&!['unit','kg','g','liter','milliliter','box','pack'].includes(row.raw.unidade)&&row.code!=='INVALID_CSV_UNIT')hints.push(`Unidade recebida: ${row.raw.unidade}. Use uma unidade do modelo, como unit ou box.`);
  if(row.raw.ativo&&!['sim','nao'].includes(row.raw.ativo)&&row.code!=='INVALID_CSV_ACTIVE')hints.push(`Ativo recebido: ${row.raw.ativo}. Use sim ou nao.`);
 }
 return [main,...hints].join(' ');
}
