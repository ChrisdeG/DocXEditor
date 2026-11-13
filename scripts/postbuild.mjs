/**
 * Ships the engine island with the widget.
 *
 * The Mendix build only knows about the AMD/ESM widget bundle, so the engine
 * assets built by scripts/build-engine.mjs have to be added afterwards:
 *   1. into dist/tmp/widgets/<pkg>/   (the unpacked widget folder)
 *   2. into every dist/<version>/*.mpk  (what Studio Pro consumes)
 *   3. into the Mendix project's widgets/ and (if present) deployment folder
 *
 * They must sit next to DocXEditor.js, because the engine resolves its
 * WebAssembly via new URL("harfbuzz.wasm", import.meta.url).
 */
import AdmZip from "adm-zip";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

const version = pkg.version;
const packagePath = pkg.packagePath ?? "lowcodeconnect";
const widgetDirRel = `${packagePath}/${pkg.widgetName.toLowerCase()}`;

const engineDir = join(root, "dist", "engine");
const ENGINE_FILES = ["engine.mjs", "harfbuzz.wasm"];

if (!existsSync(engineDir)) {
    console.error("[postbuild] dist/engine is missing. Run `npm run build:engine` first.");
    process.exit(1);
}
for (const file of ENGINE_FILES) {
    if (!existsSync(join(engineDir, file))) {
        console.error(`[postbuild] Missing engine asset: ${file}. Run \`npm run build:engine\`.`);
        process.exit(1);
    }
}

function copyEngineInto(targetDir, label) {
    mkdirSync(targetDir, { recursive: true });
    for (const file of ENGINE_FILES) {
        copyFileSync(join(engineDir, file), join(targetDir, file));
    }
    console.log(`[postbuild] Copied engine assets -> ${label}`);
}

// 1. Unpacked widget folder.
const tmpWidgetDir = join(root, "dist", "tmp", "widgets", packagePath, pkg.widgetName.toLowerCase());
if (existsSync(join(root, "dist", "tmp", "widgets"))) {
    copyEngineInto(tmpWidgetDir, `dist/tmp/widgets/${widgetDirRel}/`);
}

// 2. Every mpk in dist/<version>/.
const mpkDir = join(root, "dist", version);
let mpkFiles = [];
if (existsSync(mpkDir)) {
    mpkFiles = readdirSync(mpkDir).filter(name => name.toLowerCase().endsWith(".mpk"));
}
if (mpkFiles.length === 0) {
    console.warn(`[postbuild] No .mpk found in dist/${version}/ — skipping package injection.`);
}
for (const name of mpkFiles) {
    const mpkPath = join(mpkDir, name);
    const zip = new AdmZip(mpkPath);
    for (const file of ENGINE_FILES) {
        // Replace any stale copy, then add the fresh one.
        const entryPath = `${widgetDirRel}/${file}`;
        if (zip.getEntry(entryPath)) {
            zip.deleteFile(entryPath);
        }
        zip.addLocalFile(join(engineDir, file), widgetDirRel);
    }
    zip.writeZip(mpkPath);
    console.log(`[postbuild] Injected engine assets into dist/${version}/${name}`);
}

// 3. The Mendix project (widgets/ for Studio Pro, deployment/ for a running app).
const projectPath = pkg.config?.projectPath;
if (projectPath) {
    const projectRoot = join(root, projectPath);

    const projectWidgets = join(projectRoot, "widgets");
    if (existsSync(projectWidgets)) {
        for (const name of mpkFiles) {
            copyFileSync(join(mpkDir, name), join(projectWidgets, name));
            console.log(`[postbuild] Copied ${name} -> ${projectWidgets}`);
        }
    }

    const deployed = join(projectRoot, "deployment", "web", "widgets", packagePath, pkg.widgetName.toLowerCase());
    if (existsSync(deployed)) {
        copyEngineInto(deployed, `deployment/web/widgets/${widgetDirRel}/`);
    }
}

console.log("[postbuild] Done.");
