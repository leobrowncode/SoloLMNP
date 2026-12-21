import { AlertIcon, CheckIcon, CrossIcon, DownloadIcon } from "@/components/icons";
import { Badge, buttonClass, Card, CardHeader, PageHeader, Row } from "@/components/ui";
import { formatEuros } from "@/lib/engine/money";
import { sha256 } from "@/lib/exports";
import { requireComputed } from "@/lib/workspace";
import { StatusControl } from "./status-control";

export const metadata = { title: "Export" };

function DownloadLink({ href, children, primary }: { href: string; children: React.ReactNode; primary?: boolean }) {
  return (
    <a href={href} className={buttonClass(primary ? "primary" : "secondary")} download>
      <DownloadIcon /> {children}
    </a>
  );
}

export default async function ExportPage() {
  const { workspace, result, error } = await requireComputed();
  if (!result) return <Card className="p-6 text-sm text-negative">Calcul impossible : {error}</Card>;
  const { report } = result.fec;
  const blocking = result.controls.filter((item) => item.severity === "error");
  const hash = await sha256(result.fec.content);

  return (
    <div className="space-y-4">
      <PageHeader title="Export" />

      <Card>
        <CardHeader
          title="Fichier des écritures comptables"
          info="FEC conforme à l'article A47 A-1 du LPF : 18 zones, séparateur tabulation, encodage UTF-8 sans BOM, fins de ligne CR LF, numérotation continue et chronologique, chaque écriture équilibrée. À remettre à l'administration en cas de contrôle et à joindre à la télétransmission si un organisme le demande."
          action={report.valid ? <Badge tone="positive"><CheckIcon size={11} /> Conforme</Badge> : <Badge tone="negative"><CrossIcon size={11} /> Non conforme</Badge>}
        />
        <div className="grid gap-6 p-5 lg:grid-cols-2">
          <div className="divide-y divide-line">
            <Row label="Fichier" value={<span className="num text-ink">{result.fec.filename}</span>} />
            <Row label="Écritures" value={<span className="num">{report.entryCount}</span>} />
            <Row label="Lignes" value={<span className="num">{report.lineCount}</span>} />
            <Row label="Total débit" value={<span className="num">{formatEuros(report.totalDebit)}</span>} />
            <Row label="Total crédit" value={<span className="num">{formatEuros(report.totalCredit)}</span>} />
            <Row label="SHA-256" info="Empreinte du fichier, reprise dans la notice descriptive." value={<span className="num block max-w-56 truncate text-xs text-ink-3" title={hash}>{hash}</span>} />
          </div>
          <div className="flex flex-col gap-3">
            <ul className="divide-y divide-card overflow-hidden rounded-soft-sm bg-canvas">
              {report.blocking.length === 0 && report.warnings.length === 0 ? (
                <li className="flex items-center gap-2.5 px-4 py-2.5 text-sm text-ink-2">
                  <CheckIcon size={15} className="text-positive" /> Contrôles A47 A-1 passés
                </li>
              ) : null}
              {report.blocking.map((issue, index) => (
                <li key={`b-${index}`} className="flex items-center gap-2.5 px-4 py-2.5 text-sm">
                  <CrossIcon size={15} className="shrink-0 text-negative" /> {issue.message}
                </li>
              ))}
              {report.warnings.map((issue, index) => (
                <li key={`w-${index}`} className="flex items-center gap-2.5 px-4 py-2.5 text-sm">
                  <AlertIcon size={15} className="shrink-0 text-warning" /> {issue.message}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              <DownloadLink href="/api/export/fec" primary>
                Télécharger le FEC
              </DownloadLink>
              <DownloadLink href="/api/export/description">Notice descriptive</DownloadLink>
            </div>
          </div>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader title="Liasse" info="Toutes les cases de la feuille de recopie au format CSV (séparateur point-virgule), montants arrondis et exacts." />
          <div className="p-5">
            <DownloadLink href="/api/export/liasse">liasse-{workspace.year.year}.csv</DownloadLink>
          </div>
        </Card>
        <Card>
          <CardHeader title="Sauvegarde" info="Copie JSON complète du dossier de l'exercice : bien, reports, immobilisations, transactions et règles." />
          <div className="p-5">
            <DownloadLink href="/api/export/dossier">sololmnp-{workspace.year.year}.json</DownloadLink>
          </div>
        </Card>
        <Card>
          <CardHeader title="Statut" info="Vérifié : relu, prêt à déclarer. Déclaré : liasse transmise. Indisponibles tant qu'un contrôle bloquant reste ouvert." />
          <div className="p-5">
            <StatusControl current={workspace.year.status} blocked={blocking.length > 0 || !report.valid} />
          </div>
        </Card>
      </div>
    </div>
  );
}
