"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Home,
  NotebookPen,
  Target,
  TrendingUp,
  CalendarRange,
  Plus,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useIsClient } from "@/components/client-only";
import { completedWeekStart } from "@/lib/weekly";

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
  { href: "/weekly", label: "Weekly", icon: CalendarRange },
  { href: "/trends", label: "Trends", icon: TrendingUp },
  { href: "/goals", label: "Goals", icon: Target },
] as const;

const SEEN_KEY = "plate:lastSeenWeeklyReview";

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname.startsWith(href);
}

function thisWeek(): string | null {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return completedWeekStart(new Date(), tz);
  } catch {
    return null;
  }
}

/**
 * True when a new week's review is available to read but hasn't been opened yet.
 * Purely date + localStorage driven (no server round-trip): each Monday a fresh
 * completed week appears, and the dot clears once /weekly is visited. Computed
 * during render (after mount) with a write-only effect to record "seen".
 */
function useWeeklyBadge(pathname: string): boolean {
  const isClient = useIsClient();
  const onWeekly = pathname.startsWith("/weekly");
  const week = isClient ? thisWeek() : null;

  // Record the latest-seen week when the user is on /weekly (side effect only —
  // no setState, so it doesn't trip the effect lint rule).
  useEffect(() => {
    if (!isClient || !onWeekly || !week) return;
    try {
      localStorage.setItem(SEEN_KEY, week);
    } catch {
      /* ignore private-mode / blocked storage */
    }
  }, [isClient, onWeekly, week]);

  if (!isClient || !week || onWeekly) return false;
  try {
    return localStorage.getItem(SEEN_KEY) !== week;
  } catch {
    return false;
  }
}

export function SidebarNav() {
  const pathname = usePathname();
  const weeklyBadge = useWeeklyBadge(pathname);

  return (
    <nav className="flex flex-col gap-1">
      {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
        const active = isActive(pathname, href);
        const badge = href === "/weekly" && weeklyBadge;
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
            <span className="relative flex">
              <Icon className="size-[18px]" />
              {badge && (
                <span className="absolute -right-1 -top-1 size-2 rounded-full bg-primary ring-2 ring-card" />
              )}
            </span>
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
  const weeklyBadge = useWeeklyBadge(pathname);

  // Read-only viewers get a plain tab bar; editors get the central "+" FAB as
  // the single, thumb-reachable way to log a meal.
  if (!isEditor) {
    return (
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 backdrop-blur lg:hidden">
        <div className="mx-auto grid max-w-lg grid-cols-5 items-center px-2 pb-[env(safe-area-inset-bottom)]">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => (
            <MobileItem
              key={href}
              href={href}
              label={label}
              Icon={Icon}
              active={isActive(pathname, href)}
              badge={href === "/weekly" && weeklyBadge}
            />
          ))}
        </div>
      </nav>
    );
  }

  // 5 nav items + the FAB → 6 columns: 3 on the left, FAB, 2 on the right.
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 backdrop-blur lg:hidden">
      <div className="mx-auto grid max-w-lg grid-cols-6 items-center px-2 pb-[env(safe-area-inset-bottom)]">
        {NAV_ITEMS.slice(0, 3).map(({ href, label, icon: Icon }) => (
          <MobileItem
            key={href}
            href={href}
            label={label}
            Icon={Icon}
            active={isActive(pathname, href)}
            badge={href === "/weekly" && weeklyBadge}
          />
        ))}

        <button
          type="button"
          onClick={() => router.push(addMealHref())}
          aria-label="Log a meal"
          className="mx-auto -mt-5 flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/30 transition-transform active:scale-95"
        >
          <Plus className="size-7" />
        </button>

        {NAV_ITEMS.slice(3).map(({ href, label, icon: Icon }) => (
          <MobileItem
            key={href}
            href={href}
            label={label}
            Icon={Icon}
            active={isActive(pathname, href)}
            badge={href === "/weekly" && weeklyBadge}
          />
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
  badge = false,
}: {
  href: string;
  label: string;
  Icon: React.ElementType;
  active: boolean;
  badge?: boolean;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "flex flex-col items-center gap-1 py-2 text-[10px] font-medium transition-colors",
        active ? "text-primary" : "text-muted-foreground"
      )}
    >
      <span className="relative flex">
        <Icon className="size-5" />
        {badge && (
          <span className="absolute -right-1 -top-1 size-2 rounded-full bg-primary ring-2 ring-card" />
        )}
      </span>
      {label}
    </Link>
  );
}
