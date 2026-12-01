// The site's three Vite builds in one process (Vite and its plugins load once): the client, the
// order and booking pages' own script (`--mode utility`), and the server render bundle that
// scripts/prerender.mjs renders the pages with. Same settings as running them one by one:
//   vite build && vite build --mode utility && vite build --ssr src/entry-server.tsx --outDir dist-ssr
import { build } from "vite";

const quiet = { logLevel: "warn" };
await build({ ...quiet });
await build({ ...quiet, mode: "utility" });
await build({ ...quiet, build: { ssr: "src/entry-server.tsx", outDir: "dist-ssr" } });
