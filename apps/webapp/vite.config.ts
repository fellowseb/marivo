import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    watch: {
      // Source files can be modified from outside the dev server's mount
      // namespace (agent tooling / portal filesystem), where inotify events
      // never reach chokidar — modules then go stale until a full restart.
      // Polling works regardless of the underlying filesystem.
      usePolling: true,
      interval: 200,
    },
  },
});
