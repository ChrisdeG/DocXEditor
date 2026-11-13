/**
 * Loads the DocX Editor engine island at runtime.
 *
 * The engine (engine.mjs) is a native ES module shipped alongside the widget.
 * It is injected as a <script type="module"> — a same-origin external module
 * script, which is CSP-friendly (no eval, no inline) and supports the top-level
 * await / WebAssembly the editor core requires. On execution it registers its
 * API on window.__DOCX_EDITOR_ENGINE__.
 */

export type EditorMode = "edit" | "view" | "suggesting";
export type ColorMode = "system" | "light" | "dark";

/**
 * Subset of the engine's DocumentChange. `source` is set for replacement events
 * (load/refresh/recovery) and absent for real user edits.
 */
export interface EngineDocumentChange {
    readonly source?: "load" | "refresh" | "recovery";
    readonly revision: number;
}

/**
 * A font problem the packaged chrome would otherwise show in a banner above the
 * document. The engine hides that banner and reports the problem here instead.
 */
export interface EngineFontWarning {
    /** `substitution`: families the document asks for that are not available.
     *  `load-error`: a font source the editor could not admit. */
    readonly kind: "substitution" | "load-error";
    readonly message: string;
    readonly families?: readonly string[];
    readonly code?: string;
}

export interface EngineProps {
    document: Uint8Array;
    mode: EditorMode;
    author?: string;
    colorMode: ColorMode;
    chrome: boolean;
    rulers: boolean;
    onSave?: () => void;
    onChange?: (change: EngineDocumentChange) => void;
    onFontWarning?: (warning: EngineFontWarning) => void;
}

export interface EngineHandle {
    update: (props: Partial<EngineProps>) => void;
    save: () => Promise<ArrayBuffer | null>;
    focus: () => void;
    destroy: () => void;
}

export interface DocxEngine {
    mount: (container: HTMLElement, props: EngineProps) => EngineHandle;
    version: string;
}

const WIDGET_ASSET_PATH = "lowcodeconnect/docxeditor/";
const ENGINE_FILE = "engine.mjs";
const READY_EVENT = "docx-editor-engine-ready";
const SCRIPT_MARKER = "data-docx-editor-engine";

interface GlobalWithEngine {
    __DOCX_EDITOR_ENGINE__?: DocxEngine;
    require?: { toUrl?: (id: string) => string };
    mx?: { remoteUrl?: string; appInfo?: { remoteUrl?: string } };
}

function getGlobal(): GlobalWithEngine {
    return window as unknown as GlobalWithEngine;
}

function stripToDirectory(url: string): string {
    const noQuery = url.split(/[?#]/)[0];
    const slash = noQuery.lastIndexOf("/");
    return slash === -1 ? "" : noQuery.slice(0, slash + 1);
}

/** Resolve the absolute URL of engine.mjs. */
function resolveEngineUrl(): string {
    const globals = getGlobal();

    // 1) Mendix/Dojo AMD loader knows where widget resources live.
    const req = globals.require;
    if (req && typeof req.toUrl === "function") {
        try {
            const url = req.toUrl(WIDGET_ASSET_PATH + ENGINE_FILE);
            if (url) {
                return url;
            }
        } catch {
            /* fall through */
        }
    }

    // 2) Derive from the widget's own loaded script tag.
    const scripts = Array.from(document.getElementsByTagName("script"));
    for (const script of scripts) {
        if (/lowcodeconnect\/docxeditor\/DocXEditor\.(js|mjs)/i.test(script.src)) {
            return stripToDirectory(script.src) + ENGINE_FILE;
        }
    }

    // 3) Build from the Mendix runtime URL.
    const mx = globals.mx;
    const remote = (mx && (mx.remoteUrl || (mx.appInfo && mx.appInfo.remoteUrl))) || "";
    const normalized = remote.endsWith("/") || remote === "" ? remote : remote + "/";
    return normalized + "widgets/" + WIDGET_ASSET_PATH + ENGINE_FILE;
}

let enginePromise: Promise<DocxEngine> | null = null;

export function loadEngine(): Promise<DocxEngine> {
    const globals = getGlobal();
    if (globals.__DOCX_EDITOR_ENGINE__) {
        return Promise.resolve(globals.__DOCX_EDITOR_ENGINE__);
    }
    if (enginePromise) {
        return enginePromise;
    }

    enginePromise = new Promise<DocxEngine>((resolve, reject) => {
        const settle = (): boolean => {
            const engine = getGlobal().__DOCX_EDITOR_ENGINE__;
            if (engine) {
                resolve(engine);
                return true;
            }
            return false;
        };

        const onReady = (): void => {
            settle();
        };
        window.addEventListener(READY_EVENT, onReady, { once: true });

        if (document.querySelector(`script[${SCRIPT_MARKER}]`)) {
            // Another widget instance is already loading it; wait for the event.
            return;
        }

        let url: string;
        try {
            url = resolveEngineUrl();
        } catch (error) {
            reject(error instanceof Error ? error : new Error(String(error)));
            return;
        }

        const script = document.createElement("script");
        script.type = "module";
        script.src = url;
        script.setAttribute(SCRIPT_MARKER, "true");
        script.addEventListener("load", () => {
            // Module executed; if it registered synchronously we can resolve now.
            if (!settle()) {
                // Give the ready event a tick in case of ordering differences.
                setTimeout(() => {
                    if (!settle()) {
                        reject(new Error("DocX Editor engine loaded but did not register its API."));
                    }
                }, 0);
            }
        });
        script.addEventListener("error", () => {
            enginePromise = null;
            reject(new Error(`Failed to load the DocX Editor engine from ${url}.`));
        });
        document.head.appendChild(script);
    });

    return enginePromise;
}
