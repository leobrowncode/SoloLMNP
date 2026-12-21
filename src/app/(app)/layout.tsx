import Link from "next/link";
import { logout } from "@/app/actions/auth";
import { LogoutIcon } from "@/components/icons";
import { Nav } from "@/components/nav";
import { Badge, BrandMark, InfoTip } from "@/components/ui";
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
    // clip et non hidden : une info-bulle cachée près du bord droit n'élargit plus la page, et l'en-tête reste collant.
    <div className="min-h-screen overflow-x-clip">
      {demo || auth.mode === "open" ? (
        <div className="flex items-center justify-center gap-2 bg-warning-soft px-4 py-1.5 text-xs text-warning">
          <span className="font-medium">{demo ? "Mode démo" : "Accès sans connexion"}</span>
          <InfoTip>
            {demo
              ? "Aucune base Neon n'est branchée (DATABASE_URL absente) : les données de la colocation de Mérignac sont chargées dans une base en mémoire et repartent de zéro à chaque redémarrage du serveur."
              : null}
            {auth.mode === "open" ? ` Connexion désactivée hors production tant que ${auth.missing.join(", ")} ${auth.missing.length > 1 ? "ne sont pas définis" : "n'est pas défini"}.` : null}
          </InfoTip>
        </div>
      ) : null}
      <header className="sticky top-0 z-30 bg-canvas/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3 sm:px-6 lg:flex-nowrap">
          <Link href="/" className="order-1 flex min-w-0 shrink-0 items-center gap-2.5 rounded-full">
            <BrandMark />
            <span className="flex min-w-0 flex-col leading-tight">
              <span className="text-[15px] font-semibold tracking-tight text-ink">SoloLMNP</span>
              {workspace ? <span className="hidden truncate text-xs text-ink-3 sm:block">{workspace.property.name}</span> : null}
            </span>
          </Link>
          <div className="order-3 w-full min-w-0 lg:order-2 lg:flex lg:w-auto lg:flex-1 lg:justify-center">
            <Nav />
          </div>
          <div className="order-2 ml-auto flex shrink-0 items-center gap-2 lg:order-3 lg:ml-0">
            {workspace ? (
              <>
                <YearSwitcher years={workspace.years.map((item) => ({ id: item.id, year: item.year }))} current={workspace.year.id} />
                <Badge tone={STATUS_TONE[workspace.year.status as keyof typeof STATUS_TONE] ?? "neutral"} className="h-6 px-2.5">
                  {STATUS_LABELS[workspace.year.status]}
                </Badge>
              </>
            ) : null}
            {auth.mode === "enforced" ? (
              <form action={logout}>
                <button type="submit" aria-label="Se déconnecter" title="Se déconnecter" className="inline-flex size-9 items-center justify-center rounded-full bg-card text-ink-3 shadow-soft transition-colors hover:text-ink">
                  <LogoutIcon size={16} />
                </button>
              </form>
            ) : null}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 pt-6 pb-16 sm:px-6">{children}</main>
    </div>
  );
}
