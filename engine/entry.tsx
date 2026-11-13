/**
 * DocX Editor engine island.
 *
 * This file is bundled on its own (see scripts/build-engine.mjs) into a native
 * ES module (engine.mjs) together with its own copy of React/ReactDOM and the
 * docx-editor.dev editor. It is loaded at runtime by the Mendix widget via a
 * <script type="module"> tag, because the editor core uses top-level await and
 * WebAssembly, which cannot live inside Mendix's AMD widget bundle.
 *
 * It registers a small imperative API on window so the AMD widget can drive it
 * without sharing a React instance (the editor runs in its own ReactDOM root).
 */
import { createElement, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { DocxEditor, useEditorState, type DocxEditorRef } from "@docx-editor.dev/react";
// Inlined as a string (see esbuild loader config) — the editor CSS has no
// external asset references, so a <style> tag is safe and keeps the island to
// two shipped files (engine.mjs + harfbuzz.wasm).
import editorCss from "@docx-editor.dev/core/styles/editor.css";

export type EditorMode = "edit" | "view" | "suggesting";
export type ColorMode = "system" | "light" | "dark";

/**
 * Subset of the engine's DocumentChange that the widget needs.
 * `source` is set for replacement events (load/refresh/recovery) and is
 * absent for real user edits, which is how we tell them apart.
 */
export interface EngineDocumentChange {
    readonly source?: "load" | "refresh" | "recovery";
    readonly revision: number;
}

/**
 * A font problem the packaged chrome would otherwise show in a banner. The widget
 * logs these instead of putting them on screen.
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

const STYLE_ID = "docx-editor-engine-styles";

/**
 * Chrome string overrides. Blanking `titleBar.untitled` removes the "Untitled"
 * document name from the title bar: the widget has no document-title concept, so
 * the placeholder was noise. Keys left out fall back to the English catalogue.
 * Held as a module constant because the chrome memoizes its labels on identity.
 */
const CHROME_I18N = { titleBar: { untitled: "" } };

/**
 * The packaged font-compatibility notice is reported through `onFontWarning`
 * instead of being shown above the document, so it never pushes the page down or
 * asks the user to dismiss it.
 */
const CHROME_OVERRIDES_CSS = `
.docx-font-notice { display: none !important; }
`;

function ensureStyles(): void {
    if (typeof document === "undefined" || document.getElementById(STYLE_ID)) {
        return;
    }
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = (editorCss as unknown as string) + CHROME_OVERRIDES_CSS;
    document.head.appendChild(style);
}

/**
 * Reports the editor's unavailable font families — the same state the hidden
 * notice renders from — and nothing else. Mounted as a child of the editor so it
 * sits inside the editor context; it renders no DOM.
 */
function FontSubstitutionReporter(props: { report: (warning: EngineFontWarning) => void }): null {
    const { report } = props;
    // Joined so the selector result is comparable by identity: the array is a new
    // reference on every snapshot, the joined list only changes when the set does.
    const joined = useEditorState(snapshot => (snapshot.fontSubstitutions ?? []).join(", "));

    useEffect(() => {
        if (joined.length === 0) {
            return;
        }
        report({
            kind: "substitution",
            families: joined.split(", "),
            message: `Some fonts in this document aren't available, so substitutes are shown: ${joined}`
        });
    }, [joined, report]);

    return null;
}

function mount(container: HTMLElement, initial: EngineProps): EngineHandle {
    ensureStyles();

    const root: Root = createRoot(container);
    let current = initial;
    let editorRef: DocxEditorRef | null = null;

    // Stable identity across renders: the reporter's effect must not re-fire
    // just because the widget handed us a new callback.
    const report = (warning: EngineFontWarning): void => {
        current.onFontWarning?.(warning);
    };

    const onFontError = (error: { code?: string; message?: string; request?: { family?: string } }): void => {
        report({
            kind: "load-error",
            code: error?.code,
            families: error?.request?.family ? [error.request.family] : undefined,
            message: error?.message ?? "A font could not be loaded."
        });
    };

    const render = (): void => {
        root.render(
            createElement(DocxEditor, {
                ref: (instance: DocxEditorRef | null) => {
                    editorRef = instance;
                },
                document: current.document,
                mode: current.mode,
                author: current.author,
                colorMode: current.colorMode,
                chrome: current.chrome,
                rulers: current.rulers,
                i18n: CHROME_I18N,
                onSave: current.onSave,
                onChange: current.onChange,
                onFontError,
                children: createElement(FontSubstitutionReporter, { report })
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
            } as any)
        );
    };

    render();

    return {
        update(props: Partial<EngineProps>): void {
            current = { ...current, ...props };
            render();
        },
        save(): Promise<ArrayBuffer | null> {
            return editorRef ? editorRef.save() : Promise.resolve(null);
        },
        focus(): void {
            editorRef?.focus();
        },
        destroy(): void {
            root.unmount();
        }
    };
}

const engine: DocxEngine = { mount, version: "2.35.0" };

// Register for the AMD widget to pick up.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(window as any).__DOCX_EDITOR_ENGINE__ = engine;
try {
    window.dispatchEvent(new CustomEvent("docx-editor-engine-ready"));
} catch {
    /* CustomEvent unavailable — the widget also polls on script load. */
}
