"use client";

import { useState } from "react";
import { Sparkles, RefreshCw, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function SuggestionWidget() {
  const [location, setLocation] = useState("");
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function fetchSuggestion() {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (location.trim()) params.set("location", location.trim());
      const res = await fetch(`/api/suggest?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Couldn't generate a suggestion.");
        setSuggestion(null);
      } else {
        setSuggestion(json.suggestion);
      }
    } catch {
      setError("Network error while generating a suggestion.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <MapPin className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="Your location (optional)"
            className="pl-9"
            onKeyDown={(e) => e.key === "Enter" && fetchSuggestion()}
          />
        </div>
        <Button onClick={fetchSuggestion} disabled={loading} size="icon" aria-label="Get suggestion">
          {loading ? (
            <RefreshCw className="size-4 animate-spin" />
          ) : suggestion ? (
            <RefreshCw className="size-4" />
          ) : (
            <Sparkles className="size-4" />
          )}
        </Button>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      {suggestion ? (
        <div className="flex gap-3 rounded-lg bg-primary/5 p-3">
          <Sparkles className="mt-0.5 size-4 shrink-0 text-primary" />
          <p className="text-sm leading-relaxed">{suggestion}</p>
        </div>
      ) : (
        !error && (
          <p className="text-sm text-muted-foreground">
            Get an AI meal idea tailored to your remaining macros and time of day.
          </p>
        )
      )}
    </div>
  );
}
