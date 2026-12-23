import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

// Painel do dono (admin.myhealthid.com.br): app separado, sem rotas, sem PWA e sem a pasta public do app principal.
const FALLBACK_SUPABASE_URL = "https://zxulglbcxehqplxainmz.supabase.co";
const FALLBACK_SUPABASE_PUBLISHABLE_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inp4dWxnbGJjeGVocXBseGFpbm16Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODMwMzU5MDUsImV4cCI6MjA5ODYxMTkwNX0.F6QL6_gzGnUUF5VWloZFe1e29OQE9DTogZDPmTiWa4A";

// A hospedagem serve /index.html; o arquivo de entrada se chama index-admin.html só para não colidir com o do app principal.
function entradaComoIndex(): Plugin {
  return {
    name: "admin-entrada-como-index",
    enforce: "post",
    generateBundle(_opcoes, pacote) {
      const entrada = pacote["index-admin.html"];
      if (!entrada) return;
      delete pacote["index-admin.html"];
      entrada.fileName = "index.html";
      pacote["index.html"] = entrada;
    },
  };
}

export default defineConfig(() => ({
  server: { host: "::", port: 8082, hmr: { overlay: false } },
  publicDir: false as const,
  plugins: [react(), entradaComoIndex()],
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
  build: {
    outDir: "dist-admin",
    target: "esnext",
    cssMinify: true,
    rollupOptions: {
      input: { main: path.resolve(__dirname, "index-admin.html") },
    },
  },
  define: {
    "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(process.env.VITE_SUPABASE_URL || FALLBACK_SUPABASE_URL),
    "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(
      process.env.VITE_SUPABASE_PUBLISHABLE_KEY || FALLBACK_SUPABASE_PUBLISHABLE_KEY,
    ),
  },
}));
