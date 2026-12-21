import Link from "next/link";
import { logout } from "@/app/actions/auth";
import { GearIcon, LogoutIcon } from "@/components/icons";
import { Nav } from "@/components/nav";
import { Badge, InfoTip } from "@/components/ui";
import { YearSwitcher } from "@/components/year-switcher";
import { authConfig } from "@/lib/auth/session";
import { isDemo } from "@/lib/db/client";
import { getWorkspace, STATUS_LABELS } from "@/lib/workspace";

export const dynamic = "force-dynamic";

const STATUS_TONE = { brouillon: "neutral", verifie: "accent", declare: "positive" } as const;

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const workspace = await getWorkspace();
  const auth = authConfig();
  const demo = isDemo();
  return (
    <div className="min-h-screen">
      {demo || auth.mode === "open" ? (
        <div className="flex items-center justify-center gap-2 border-b border-[#f1e0b8] bg-warning-soft px-4 py-1.5 text-xs text-warning">
          <span className="font-medium">{demo ? "Mode démo" : "Accès sans connexion"}</span>
          <InfoTip>
            {demo
              ? "Aucune base Neon n'est branchée (DATABASE_URL absente) : les données de la colocation de Mérignac sont chargées dans une base en mémoire et repartent de zéro à chaque redémarrage du serveur."
              : null}
            {auth.mode === "open" ? ` Connexion désactivée hors production tant que ${auth.missing.join(", ")} ${auth.missing.length > 1 ? "ne sont pas définis" : "n'est pas défini"}.` : null}
          </InfoTip>
        </div>
      ) : null}
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 pt-3">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="text-[15px] font-semibold tracking-tight text-ink">SoloLMNP</span>
            {workspace ? <span className="hidden text-sm text-ink-3 sm:inline">{workspace.property.name}</span> : null}
          </Link>
          <div className="flex items-center gap-2.5">
            {workspace ? (
              <>
                <YearSwitcher years={workspace.years.map((item) => ({ id: item.id, year: item.year }))} current={workspace.year.id} />
                <Badge tone={STATUS_TONE[workspace.year.status as keyof typeof STATUS_TONE] ?? "neutral"}>{STATUS_LABELS[workspace.year.status]}</Badge>
              </>
            ) : null}
            <Link href="/parametres" aria-label="Paramètres du bien et de l'exercice" title="Paramètres" className="rounded-card p-1.5 text-ink-3 hover:bg-canvas hover:text-ink">
              <GearIcon size={17} />
            </Link>
            {auth.mode === "enforced" ? (
              <form action={logout}>
                <button type="submit" aria-label="Se déconnecter" title="Se déconnecter" className="rounded-card p-1.5 text-ink-3 hover:bg-canvas hover:text-ink">
                  <LogoutIcon size={17} />
                </button>
              </form>
            ) : null}
          </div>
        </div>
        <div className="mx-auto max-w-6xl px-3">
          <Nav />
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 py-8">{children}</main>
    </div>
  );
}
