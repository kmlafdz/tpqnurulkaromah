import path from "path"
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Custom plugin to externalize jspdf and jspdf-autotable in both dev and prod
const externalizePlugin = () => {
  return {
    name: 'externalize-pdf',
    resolveId(id: string) {
      if (id === 'jspdf' || id === 'jspdf-autotable') {
        return { id, external: true };
      }
      return null;
    }
  };
};

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), externalizePlugin()],
  server: {
    host: true,
    port: 5173
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  optimizeDeps: {
    exclude: ['jspdf', 'jspdf-autotable']
  },
  build: {
    rollupOptions: {
      external: ['jspdf', 'jspdf-autotable']
    }
  }
})
