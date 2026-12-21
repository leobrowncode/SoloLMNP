"use client";

import { useActionState } from "react";
import { login } from "@/app/actions/auth";
import { Button, Card, Field } from "@/components/ui";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(login, null);
  return (
    <Card className="p-6">
      <form action={action} className="space-y-4">
        <input type="hidden" name="suite" value={next} />
        <Field label="E-mail">
          <input
            key={state?.email}
            name="email"
            type="email"
            autoComplete="username"
            required
            autoFocus
            defaultValue={state?.email}
            className="field"
          />
        </Field>
        <Field label="Mot de passe">
          <input name="password" type="password" autoComplete="current-password" required className="field" />
        </Field>
        {state?.error ? <p role="alert" className="text-sm text-negative">{state.error}</p> : null}
        <Button type="submit" variant="primary" disabled={pending} className="w-full">
          Se connecter
        </Button>
      </form>
    </Card>
  );
}
