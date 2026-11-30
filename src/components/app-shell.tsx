"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Salad, Plus, LogOut } from "lucide-react";
import { SidebarNav, MobileNav, addMealHref } from "@/components/nav";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme-toggle";
import { lock } from "@/app/actions/auth";

export function AppShell({
  children,
  isEditor,
}: {
  children: React.ReactNode;
  isEditor: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();

  // The unlock screen renders without app chrome.
  if (pathname === "/unlock") {
    return <main className="min-h-full">{children}</main>;
  }

  return (
    <div className="flex min-h-full">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r bg-card p-4 lg:flex">
        <Link href="/" className="mb-6 flex items-center gap-2 px-2">
          <span className="bg-brand shadow-glow flex size-9 items-center justify-center rounded-lg text-primary-foreground">
            <Salad className="size-5" />
          </span>
          <div className="leading-tight">
            <p className="font-semibold">Plate</p>
            <p className="text-xs text-muted-foreground">AI Meal Tracker</p>
          </div>
        </Link>

        <SidebarNav />

        <div className="mt-auto space-y-1">
          {isEditor && (
            <Button className="w-full" size="lg" onClick={() => router.push(addMealHref())}>
              <Plus className="size-5" />
              Quick Log
            </Button>
          )}
          <div className="flex items-center justify-between gap-2 px-1 py-1">
            <span className="text-xs font-medium text-muted-foreground">Theme</span>
            <ThemeToggle />
          </div>
          <form action={lock}>
            <button
              type="submit"
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <LogOut className="size-[18px]" />
              Log out
            </button>
          </form>
        </div>
      </aside>

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar with sticky Quick Log CTA */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b bg-background/90 px-4 py-3 backdrop-blur lg:hidden">
          <Link href="/" className="flex items-center gap-2">
            <span className="bg-brand shadow-glow flex size-8 items-center justify-center rounded-lg text-primary-foreground">
              <Salad className="size-[18px]" />
            </span>
            <span className="font-semibold">Plate</span>
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <form action={lock}>
              <button
                type="submit"
                aria-label="Log out"
                className="flex size-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <LogOut className="size-[18px]" />
              </button>
            </form>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-28 pt-5 lg:px-8 lg:pb-10 lg:pt-8">
          {children}
        </main>

        <MobileNav isEditor={isEditor} />
      </div>
    </div>
  );
}
