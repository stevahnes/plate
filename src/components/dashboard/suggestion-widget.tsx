"use client";

import { useState } from "react";
import { Sparkles, RefreshCw, MapPin, LocateFixed } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Markdown } from "@/components/markdown";

interface SuggestionResult {
  headline: string;
  suggestion: string;
  remaining: {
    calories: number;
    protein_g: number;
  };
  timeOfDay: string;
}

export function SuggestionWidget() {
  const [location, setLocation] = useState("");
  const [result, setResult] = useState<SuggestionResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Reverse-geocode the browser's coordinates into a city via a keyless API. */
  function detectLocation() {
    if (!("geolocation" in navigator)) {
      setError("Geolocation isn't available in this browser.");
      return;
    }
    setLocating(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude } = pos.coords;
          const res = await fetch(
            `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=en`,
          );
          const json = await res.json();
          const place = [json.city || json.locality, json.principalSubdivision]
            .filter(Boolean)
            .join(", ");
          setLocation(
            place || `${latitude.toFixed(2)}, ${longitude.toFixed(2)}`,
          );
        } catch {
          setError("Couldn't look up your location name.");
        } finally {
          setLocating(false);
        }
      },
      () => {
        setError("Location permission denied.");
        setLocating(false);
      },
      { timeout: 8000 },
    );
  }

  async function fetchSuggestion() {
    setLoading(true);
    setError(null);
    try {
      const now = new Date();
      const params = new URLSearchParams();
      if (location.trim()) params.set("location", location.trim());
      params.set("hour", String(now.getHours()));
      params.set(
        "localTime",
        now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }),
      );
      // The route buckets today's meals by local day; only the browser knows the zone.
      params.set("tz", Intl.DateTimeFormat().resolvedOptions().timeZone);
      const res = await fetch(`/api/suggest?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Couldn't generate a suggestion.");
        setResult(null);
      } else {
        setResult(json);
      }
    } catch {
      setError("Network error while generating a suggestion.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card>
      <CardContent className="space-y-3 p-5">
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <MapPin className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Your location (optional)"
              className="pl-9 pr-9"
              onKeyDown={(e) => e.key === "Enter" && fetchSuggestion()}
            />
            <button
              type="button"
              onClick={detectLocation}
              disabled={locating}
              aria-label="Use my current location"
              className="absolute right-1 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <LocateFixed
                className={locating ? "size-4 animate-pulse" : "size-4"}
              />
            </button>
          </div>
          <Button
            onClick={fetchSuggestion}
            disabled={loading}
            size="icon"
            aria-label="Get suggestion"
          >
            {loading ? (
              <RefreshCw className="size-4 animate-spin" />
            ) : result ? (
              <RefreshCw className="size-4" />
            ) : (
              <Sparkles className="size-4" />
            )}
          </Button>
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        {result ? (
          <div className="bg-brand-soft space-y-2 rounded-lg border border-primary/20 p-3">
            <div className="flex items-center gap-2">
              <Sparkles className="size-4 shrink-0 text-primary" />
              <p className="text-sm font-semibold">{result.headline}</p>
            </div>
            <Markdown>{result.suggestion}</Markdown>
            <div className="flex flex-wrap gap-1.5 pt-1">
              <Chip>{result.timeOfDay}</Chip>
              <Chip>
                {result.remaining.calories > 0
                  ? `${result.remaining.calories} kcal to ceiling`
                  : result.remaining.calories < 0
                    ? `${Math.abs(result.remaining.calories)} kcal over`
                    : "calories on target"}
              </Chip>
              {result.remaining.protein_g > 0 && (
                <Chip>{result.remaining.protein_g}g protein to floor</Chip>
              )}
            </div>
          </div>
        ) : (
          !error && (
            <p className="text-sm text-muted-foreground">
              Get an AI meal idea that factors in your location, the time of
              day, and what you&apos;ve already eaten.
            </p>
          )
        )}
      </CardContent>
    </Card>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-full bg-background px-2 py-0.5 text-[11px] font-medium text-muted-foreground ring-1 ring-border">
      {children}
    </span>
  );
}
