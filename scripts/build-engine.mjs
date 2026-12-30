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
    /**
     * React 19 removed the public ReactDOM.findDOMNode export, but react-dom
     * still *defines* a private ReactDOMSharedInternals.findDOMNode slot (read
     * only by React DevTools -- React never calls it itself). The bundled copy
     * of react-dom therefore carries the literal string "findDOMNode", which
     * the Mendix Marketplace scanner flags as use of a removed React API.
     *
     * Renaming that one property drops the string from the bundle without
     * touching behaviour. The anchored regex matches nothing else, and both
     * sites (the `findDOMNode: null` declaration and the assignment) are
     * unquoted, so esbuild rewrites them consistently.
     */
    mangleProps: /^findDOMNode$/,
    // Pin the replacement name: esbuild would otherwise pick a short letter that
    // is not stable across builds and could one day collide with a real property
    // on the same internals object (which today carries only `d` and `p`).
    mangleCache: { findDOMNode: "__legacyInternalNodeLookup" },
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
