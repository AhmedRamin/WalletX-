import type { Config } from "tailwindcss";

/**
 * Tailwind is installed as the CSS pipeline, but the UI is written with the
 * small semantic classes in app/globals.css on purpose: the design is a plain
 * 2005-era admin panel, not a utility-class dashboard.
 */
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: { extend: {} },
  plugins: [],
};

export default config;
