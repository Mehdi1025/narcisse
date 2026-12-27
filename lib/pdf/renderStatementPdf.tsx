import { renderToBuffer } from "@react-pdf/renderer";
import { StatementPdfDocument, type StatementPdfData } from "./statementDocument";

export async function renderStatementPdf(data: StatementPdfData): Promise<Buffer> {
  const buf = await renderToBuffer(<StatementPdfDocument data={data} />);
  return Buffer.from(buf);
}