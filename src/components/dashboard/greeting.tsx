"use client";

/**
 * Time-of-day greeting. Client-side so it follows the device clock — on the
 * server this always read as the deploy region's hour.
 */
export function Greeting() {
  const h = new Date().getHours();
  const text = h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  return <p className="text-sm text-muted-foreground">{text}</p>;
}
