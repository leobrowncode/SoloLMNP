import { redirect } from "next/navigation";
import { authConfig } from "@/lib/auth/session";
import { LoginForm } from "./login-form";

export const metadata = { title: "Connexion" };
export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ suite?: string }> }) {
  if (authConfig().mode !== "enforced") redirect("/");
  const { suite } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center px-5">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center text-lg font-semibold tracking-tight">SoloLMNP</div>
        <LoginForm next={suite ?? "/"} />
      </div>
    </main>
  );
}
