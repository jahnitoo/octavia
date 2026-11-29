import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

// Build en un seul fichier HTML autonome (comme Octavia.html d'origine),
// déployable tel quel sur GitHub Pages ou ouvrable en local.
export default defineConfig({
  base: "./",
  plugins: [react(), viteSingleFile()],
});
