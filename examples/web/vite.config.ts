import path from "path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      // Every @automerge/automerge import gets the slim build, whose wasm
      // main.tsx loads as a file. The other builds inline it as base64
      {
        find: /^@automerge\/automerge$/,
        replacement: "@automerge/automerge/slim",
      },
      {
        find: "@",
        replacement: path.resolve(import.meta.dirname, "./src"),
      },
      // Shim the Node "ws" package: @automerge/react re-exports the (unused
      // in the browser) WebSocketServerAdapter, which imports "ws" statically.
      // See src/shims/ws.ts. Same approach as the keyhive-todo-app-demo.
      {
        find: "ws",
        replacement: path.resolve(import.meta.dirname, "./src/shims/ws.ts"),
      },
    ],
  },
})
