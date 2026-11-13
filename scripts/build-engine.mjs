/**
 * Bundles the DocX Editor engine island (engine/entry.tsx) into a self-contained
 * native ES module, including its own React/ReactDOM. The docx-editor.dev core
 * uses top-level await + WebAssembly, so it must be a native ESM loaded at runtime
 * rather than part of Mendix's AMD widget bundle.
 *
 * Output: dist/engine/engine.mjs and dist/engine/harfbuzz.wasm
 */
import { build } from "esbuild";
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const outDir = join(root, "dist", "engine");
mkdirSync(outDir, { recursive: true });

const wasmPath = join(root, "node_modules", "@docx-editor.dev", "core", "dist", "harfbuzz.wasm");

/**
 * Keep `new URL("harfbuzz.wasm", import.meta.url)` intact so the engine resolves
 * the wasm next to engine.mjs at runtime. Without this esbuild tries to resolve
 * the bare "harfbuzz.wasm" specifier as a package and fails.
 */
const keepWasmExternal = {
    name: "harfbuzz-wasm-external",
    setup(b) {
        b.onResolve({ filter: /(^|[\\/])harfbuzz\.wasm$/ }, () => ({ path: "harfbuzz.wasm", external: true }));
    }
};

await build({
    entryPoints: [join(root, "engine", "entry.tsx")],
    outfile: join(outDir, "engine.mjs"),
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    splitting: false,
    minify: true,
    sourcemap: false,
    legalComments: "none",
    jsx: "automatic",
    // The editor CSS is inlined as a string and injected as a <style> at runtime.
    loader: { ".css": "text" },
    plugins: [keepWasmExternal],
    logLevel: "info"
});

copyFileSync(wasmPath, join(outDir, "harfbuzz.wasm"));

console.log("[build-engine] Engine island written to dist/engine/ (engine.mjs + harfbuzz.wasm)");
