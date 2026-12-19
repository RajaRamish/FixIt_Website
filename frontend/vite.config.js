import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    allowedHosts: [
      "sb-41cb4d65inr4.vercel.run",
      "sb-279ajuhz26de.vercel.run",
    ],
  },
});
