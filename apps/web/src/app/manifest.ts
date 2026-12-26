import type { MetadataRoute } from "next";

/** Lets phones and computers install the site as an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Cadence",
    short_name: "Cadence",
    description: "Classes, exam dates, notes, past papers, tasks and meetings for SRM KTR students.",
    start_url: "/today",
    display: "standalone",
    background_color: "#100f0e",
    theme_color: "#100f0e",
    icons: [
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Library", url: "/study" },
      { name: "Add a task", url: "/tasks?new=1" },
      { name: "Ask", url: "/assistant" },
    ],
  };
}
