import Link from "next/link";
import { redirect } from "next/navigation";

import { getActor } from "@/auth/require-role";
import { logoutAction } from "@/auth/actions";
import { Button } from "@/ui/components/button";

/**
 * Authenticated application shell: navigation for the five functional areas.
 *
 * Authentication is enforced here so that every page in this route group inherits it,
 * rather than relying on each page to remember (constitution, Principle I).
 */
const navigation = [
  { href: "/classifiers", label: "Классификаторы" },
  { href: "/templates", label: "Шаблоны ТО" },
  { href: "/parameters", label: "Параметры" },
  { href: "/plans", label: "Планы ТО" },
  { href: "/settings/roles", label: "Организация" },
];

export default async function AppLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const actor = await getActor();

  if (!actor) {
    redirect("/login");
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-3">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold">ТОиР</span>
            <span className="text-xs text-muted-foreground">Задание 3.2</span>
          </div>

          <nav aria-label="Основная навигация" className="flex flex-wrap gap-1">
            {navigation.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-3">
            <span className="text-sm text-muted-foreground">{actor.displayName}</span>
            <form action={logoutAction}>
              <Button type="submit" variant="outline" size="sm">
                Выйти
              </Button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">{children}</main>
    </div>
  );
}
