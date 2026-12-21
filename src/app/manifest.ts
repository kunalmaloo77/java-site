import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "CineBook Prep: Java 25 & Spring Boot 4.2",
    short_name: "CineBook",
    description: "Java 25 and Spring Boot 4.2 learning and interview prep.",
    start_url: "/",
    display: "standalone",
    background_color: "#1a1d22",
    theme_color: "#1a1d22",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
