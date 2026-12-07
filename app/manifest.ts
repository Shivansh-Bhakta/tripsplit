import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "TripSplit · Group travel planner",
    short_name: "TripSplit",
    start_url: "/",
    display: "standalone",
    background_color: "#faf9f6",
    theme_color: "#282375",
    icons: [192, 512].map((size) => ({
      src: "/icon-" + size + ".png",
      sizes: size + "x" + size,
      type: "image/png",
    })),
  };
}
