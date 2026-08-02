"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Home, NotebookPen, Target, TrendingUp, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Where "/add" should return to after a save. Read at click time from
 * `window.location` so the full URL — including a `?date=` on the daily log — is
 * captured. Deliberately not `useSearchParams`: this component sits in the root
 * layout, where that hook would tie the production build to every route staying
 * dynamically rendered.
 */
export function addMealHref(): string {
  const here = window.location.pathname + window.location.search;
  if (here.startsWith("/add")) return "/add";
  return `/add?from=${encodeURIComponent(here)}`;
}

const NAV_ITEMS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/log", label: "Daily Log", icon: NotebookPen },
  { href: "/trends", label: "Trends", icon: TrendingUp },
  { href: "/goals", label: "Goals", icon: Target },
] as const;

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname.startsWith(href);
}

export function SidebarNav() {
  const pathname = usePathname();
  return (
    <nav className="flex flex-col gap-1">
      {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
        const active = isActive(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              active
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:bg-accent hover:text-foreground"
            )}
          >
            <Icon className="size-[18px]" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

export function MobileNav({ isEditor }: { isEditor: boolean }) {
  const pathname = usePathname();
  const router = useRouter();

  // Read-only viewers get a plain 4-tab bar; editors get the central
  // "+" FAB as the single, thumb-reachable way to log a meal.
  if (!isEditor) {
    return (
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 backdrop-blur lg:hidden">
        <div className="mx-auto grid max-w-md grid-cols-4 items-center px-2 pb-[env(safe-area-inset-bottom)]">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => (
            <MobileItem key={href} href={href} label={label} Icon={Icon} active={isActive(pathname, href)} />
          ))}
        </div>
      </nav>
    );
  }

  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 backdrop-blur lg:hidden">
      <div className="mx-auto grid max-w-md grid-cols-5 items-center px-2 pb-[env(safe-area-inset-bottom)]">
        {NAV_ITEMS.slice(0, 2).map(({ href, label, icon: Icon }) => (
          <MobileItem key={href} href={href} label={label} Icon={Icon} active={isActive(pathname, href)} />
        ))}

        <button
          type="button"
          onClick={() => router.push(addMealHref())}
          aria-label="Log a meal"
          className="mx-auto -mt-5 flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/30 transition-transform active:scale-95"
        >
          <Plus className="size-7" />
        </button>

        {NAV_ITEMS.slice(2).map(({ href, label, icon: Icon }) => (
          <MobileItem key={href} href={href} label={label} Icon={Icon} active={isActive(pathname, href)} />
        ))}
      </div>
    </nav>
  );
}

function MobileItem({
  href,
  label,
  Icon,
  active,
}: {
  href: string;
  label: string;
  Icon: React.ElementType;
  active: boolean;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "flex flex-col items-center gap-1 py-2 text-[10px] font-medium transition-colors",
        active ? "text-primary" : "text-muted-foreground"
      )}
    >
      <Icon className="size-5" />
      {label}
    </Link>
  );
}
