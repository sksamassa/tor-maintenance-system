import type { Metadata } from "next";

import { loginAction } from "@/auth/actions";
import { Button } from "@/ui/components/button";
import { FormField } from "@/ui/components/form";
import { Input } from "@/ui/components/input";

export const metadata: Metadata = {
  title: "Вход — ТОиР",
};

interface LoginPageProps {
  searchParams: Promise<{ error?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const hasError = params.error === "invalid";

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col justify-center gap-6 px-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Вход в систему</h1>
        <p className="text-sm text-muted-foreground">
          Управление техническим обслуживанием и ремонтом (ТОиР)
        </p>
      </div>

      <form action={loginAction} className="flex flex-col gap-4">
        <FormField htmlFor="email" label="Электронная почта" required>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            required
            aria-describedby={hasError ? "login-error" : undefined}
          />
        </FormField>

        <FormField htmlFor="password" label="Пароль" required>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            aria-describedby={hasError ? "login-error" : undefined}
          />
        </FormField>

        {hasError ? (
          <p id="login-error" role="alert" className="text-sm text-destructive">
            Неверная почта или пароль
          </p>
        ) : null}

        <Button type="submit">Войти</Button>
      </form>
    </main>
  );
}
