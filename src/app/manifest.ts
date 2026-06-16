import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Plate — AI Meal Tracker",
    short_name: "Plate",
    description:
      "Snap a photo, let AI estimate the macros. Frictionless meal logging backed by Google Sheets.",
    start_url: "/",
    display: "standalone",
    background_color: "#0f1a14",
    theme_color: "#16a34a",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/apple-icon",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  };
}
