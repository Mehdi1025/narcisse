import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { LEGAL } from "@/content/legal";
import { legalField, vendeurAttentionLine } from "@/lib/legal/display";

export type StatementPdfLine = {
  performed_at: string;
  service_name: string;
  base_cents: number;
  rate: number;
  commission_cents: number;
};

export type StatementPdfData = {
  workerName: string;
  periodLabel: string;
  lines: StatementPdfLine[];
  total_base_cents: number;
  total_commission_cents: number;
  status: string;
};

const styles = StyleSheet.create({
  page: { padding: 40, fontSize: 10, fontFamily: "Helvetica" },
  title: { fontSize: 14, marginBottom: 8 },
  meta: { marginBottom: 16, color: "#444" },
  row: { flexDirection: "row", borderBottomWidth: 0.5, borderColor: "#ccc", paddingVertical: 4 },
  head: { fontWeight: "bold", backgroundColor: "#f5f5f5" },
  colDate: { width: "18%" },
  colService: { width: "32%" },
  colBase: { width: "14%", textAlign: "right" },
  colRate: { width: "12%", textAlign: "right" },
  colComm: { width: "14%", textAlign: "right" },
  footer: { marginTop: 24, fontSize: 8, color: "#666" },
});

function eur(cents: number) {
  return `${(cents / 100).toFixed(2)} €`;
}

export function StatementPdfDocument({ data }: { data: StatementPdfData }) {
  const header = vendeurAttentionLine();
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <Text style={styles.title}>Relevé de commissions — {data.workerName}</Text>
        <Text style={styles.meta}>
          {header} · Période : {data.periodLabel} · Statut : {data.status}
        </Text>
        <Text style={styles.meta}>{legalField(LEGAL.exploitant.siege)}</Text>

        <View style={[styles.row, styles.head]}>
          <Text style={styles.colDate}>Date</Text>
          <Text style={styles.colService}>Prestation</Text>
          <Text style={styles.colBase}>Base TTC</Text>
          <Text style={styles.colRate}>Taux</Text>
          <Text style={styles.colComm}>Commission</Text>
        </View>
        {data.lines.map((line, i) => (
          <View key={i} style={styles.row}>
            <Text style={styles.colDate}>{line.performed_at.slice(0, 10)}</Text>
            <Text style={styles.colService}>{line.service_name}</Text>
            <Text style={styles.colBase}>{eur(line.base_cents)}</Text>
            <Text style={styles.colRate}>{Number(line.rate).toFixed(2)} %</Text>
            <Text style={styles.colComm}>{eur(line.commission_cents)}</Text>
          </View>
        ))}
        <View style={[styles.row, styles.head, { marginTop: 8 }]}>
          <Text style={styles.colDate} />
          <Text style={styles.colService}>Total</Text>
          <Text style={styles.colBase}>{eur(data.total_base_cents)}</Text>
          <Text style={styles.colRate} />
          <Text style={styles.colComm}>{eur(data.total_commission_cents)}</Text>
        </View>
        <Text style={styles.footer}>
          Document récapitulatif. La prestataire établit sa facture sur cette base.
        </Text>
      </Page>
    </Document>
  );
}