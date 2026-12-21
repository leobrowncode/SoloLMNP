import { redirect } from "next/navigation";
import { answerAuthorization } from "@/app/actions/oauth";
import { buttonClass, Card, CardHeader } from "@/components/ui";
import { authConfig } from "@/lib/auth/session";
import { checkAuthorize } from "@/lib/mcp/oauth";
import { requestOrigin } from "@/lib/mcp/origin";

export const metadata = { title: "Autoriser un connecteur" };
export const dynamic = "force-dynamic";

const FIELDS = ["client_id", "redirect_uri", "response_type", "code_challenge", "code_challenge_method", "state", "resource", "scope"] as const;

export default async function AuthorizePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams;
  const params: Record<string, string> = {};
  for (const field of FIELDS) {
    const value = raw[field];
    if (typeof value === "string") params[field] = value;
  }
  const check = await checkAuthorize(params, await requestOrigin(), authConfig());
  if (!check.ok && check.redirect) redirect(check.redirect);

  return (
    <main className="flex min-h-screen items-center justify-center px-5">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center text-lg font-semibold tracking-tight">SoloLMNP</div>
        {check.ok ? (
          <Card>
            <CardHeader
              title={`Connecter ${check.request.client.name}`}
              info="Le client pourra lire le dossier, les calculs et la liasse, et enregistrer transactions et immobilisations des exercices non déclarés. Accès valable tant qu'il est utilisé au moins une fois par mois ; changer AUTH_SECRET révoque tous les accès."
            />
            <form action={answerAuthorization} className="space-y-4 p-5">
              {Object.entries(params).map(([name, value]) => (
                <input key={name} type="hidden" name={name} value={value} />
              ))}
              <p className="num truncate text-center text-xs text-ink-3">{new URL(check.request.redirectUri).host}</p>
              <div className="grid grid-cols-2 gap-2">
                <button type="submit" name="decision" value="refuser" className={buttonClass("secondary")}>
                  Refuser
                </button>
                <button type="submit" name="decision" value="autoriser" className={buttonClass("primary")}>
                  Autoriser
                </button>
              </div>
            </form>
          </Card>
        ) : (
          <Card className="p-6 text-center text-sm text-negative" role="alert">
            {check.error.error_description}
          </Card>
        )}
      </div>
    </main>
  );
}
