import { redirect } from "next/navigation";
import { Card, CardHeader } from "@/components/ui";
import { getWorkspace } from "@/lib/workspace";
import { SetupForm } from "./setup-form";

export const metadata = { title: "Nouveau dossier" };

export default async function WelcomePage() {
  if (await getWorkspace()) redirect("/");
  return (
    <div className="mx-auto max-w-xl">
      <Card>
        <CardHeader title="Nouveau dossier LMNP" info="Création du bien et du premier exercice suivi. Les reports d'ouverture (stock 39 C, déficits, immobilisations existantes) se saisissent ensuite dans Paramètres et Immobilisations." />
        <SetupForm defaultYear={new Date().getFullYear()} />
      </Card>
    </div>
  );
}
