import { redirect } from "next/navigation";
import { BrandMark, Card, cx, buttonClass } from "@/components/ui";
import { safeNext, type LoginError } from "@/lib/auth/google";
import { authConfig } from "@/lib/auth/session";

export const metadata = { title: "Connexion" };
export const dynamic = "force-dynamic";

const ERRORS: Record<LoginError, string> = {
  refuse: "Ce compte Google n'est pas autorisé.",
  annule: "Connexion annulée.",
  expire: "Connexion expirée, recommencer.",
  google: "Google n'a pas pu confirmer la connexion.",
};

function GoogleLogo() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 7l7.4 5.7c4.3-4 6.9-9.9 6.9-17.2z" />
      <path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.6 10.7l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
    </svg>
  );
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ suite?: string; erreur?: string }> }) {
  if (authConfig().mode !== "enforced") redirect("/");
  const { suite, erreur } = await searchParams;
  const message = erreur && erreur in ERRORS ? ERRORS[erreur as LoginError] : null;
  const href = `/api/auth/google?suite=${encodeURIComponent(safeNext(suite))}`;
  return (
    <main className="flex min-h-screen items-center justify-center px-5">
      <div className="soft-pop w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center gap-4">
          <BrandMark size="lg" />
          <h1 className="text-3xl font-semibold tracking-tight">SoloLMNP</h1>
        </div>
        <Card className="space-y-4 p-6">
          {/* Navigation complète : la route lance une redirection vers Google. */}
          <a href={href} className={cx(buttonClass("primary"), "h-11 w-full")}>
            <GoogleLogo /> Continuer avec Google
          </a>
          {message ? (
            <p role="alert" className="text-center text-sm text-negative">
              {message}
            </p>
          ) : null}
        </Card>
      </div>
    </main>
  );
}
