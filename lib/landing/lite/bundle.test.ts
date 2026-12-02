import { build, type BuildOptions } from "esbuild";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { liteBuildOptions } from "../../../scripts/build-lite.mjs";

describe("script-light home page script", () => {
  it("builds, stays small and pulls in no framework", async () => {
    const out = await build({ ...(liteBuildOptions as BuildOptions), write: false, metafile: true });
    const code = out.outputFiles![0]!.contents;
    expect(gzipSync(code).length).toBeLessThan(10 * 1024);
    const inputs = Object.keys(out.metafile!.inputs);
    expect(inputs.some((p) => p.includes("node_modules"))).toBe(false);
    // Errors are reported (lib/observability/error-beacon.ts), and the reporter stays tiny.
    expect(new TextDecoder().decode(code)).toContain("/api/client-error");
    const beacon = out.metafile!.outputs[Object.keys(out.metafile!.outputs)[0]!]!.inputs["lib/observability/error-beacon.ts"];
    expect(beacon?.bytesInOutput).toBeLessThan(1024);
  }, 30_000);
});
