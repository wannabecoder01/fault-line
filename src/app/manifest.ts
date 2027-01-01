import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Fault Line — HYROX Race Prep",
    short_name: "Fault Line",
    description:
      "Train every HYROX station against official standards. 1% better everyday.",
    start_url: "/",
    display: "standalone",
    background_color: "#f7f7f4",
    theme_color: "#141413",
    orientation: "portrait",
    icons: [
      {
        src: "/icon",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/apple-icon",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  };
}
