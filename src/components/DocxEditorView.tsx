import { ReactElement, useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
    ColorMode,
    EditorMode,
    EngineDocumentChange,
    EngineFontWarning,
    EngineHandle,
    loadEngine
} from "../island/engineLoader";
import { logWarning } from "../logging";

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const FALLBACK_NAME = "document.docx";
/** Safety net so a save that never changes the file URI cannot suppress a later reload forever. */
const SUPPRESS_TTL_MS = 15000;

export interface DocxEditorViewProps {
    /** Mendix file handler URI of the bound FileDocument's contents, if it has a file. */
    fileUri?: string;
    /** Current file name of the FileDocument, reused when writing back. */
    fileName?: string;
    /** Whether the file property is bound, available and writable. */
    canWriteBack: boolean;
    /** Fallback template URL, used only while the FileDocument has no file. */
    documentUrl?: string;
    mode: EditorMode;
    author?: string;
    colorMode: ColorMode;
    showChrome: boolean;
    showRulers: boolean;
    autoSaveOnChange: boolean;
    /** Upload the edited document back to the FileDocument. */
    onFile: (file: File) => void;
    /** Fire the configured on-save Mendix action. */
    onSaveAction?: () => void;
    /** Fire the configured on-change Mendix action. */
    onChangeAction?: () => void;
}

type DocState =
    | { status: "empty" }
    | { status: "loading" }
    | { status: "ready"; bytes: Uint8Array }
    | { status: "error"; message: string };

type EngineState = "idle" | "ready" | "error";

/** Why a save attempt did or did not reach the FileDocument. */
type SaveOutcome = "saved" | "not-writable" | "no-document";

const NOT_WRITABLE_MESSAGE = "The document could not be saved: the Document property is not set, or it is read-only.";

const EMPTY: DocState = { status: "empty" };
const LOADING: DocState = { status: "loading" };

export function DocxEditorView(props: DocxEditorViewProps): ReactElement {
    const { fileUri, documentUrl, mode, author, colorMode, showChrome, showRulers } = props;

    const containerRef = useRef<HTMLDivElement>(null);
    const handleRef = useRef<EngineHandle | null>(null);
    const mountedBytesRef = useRef<Uint8Array | null>(null);
    // Bytes of our own most recent save, plus a one-shot flag, so the new file URI that
    // Mendix hands back after the upload does not reload and reset the editor.
    const savedBytesRef = useRef<Uint8Array | null>(null);
    const suppressNextSource = useRef(false);

    // Keep the latest callbacks/flags available to the stable handlers given to the engine.
    // The handlers only read this from editor events, i.e. always after a render.
    const latest = useRef(props);
    useEffect(() => {
        latest.current = props;
    });

    const [engineState, setEngineState] = useState<EngineState>("idle");
    const [engineError, setEngineError] = useState<string>();
    const [saveError, setSaveError] = useState<string>();

    // --- The document source: the bound FileDocument, else the template URL. ---
    const source = useMemo<string | undefined>(() => {
        if (fileUri && fileUri.length > 0) {
            return fileUri;
        }
        return documentUrl && documentUrl.length > 0 ? documentUrl : undefined;
    }, [fileUri, documentUrl]);

    const [fetched, setFetched] = useState<{ url: string; state: DocState } | null>(null);

    useEffect(() => {
        if (!source || (fetched && fetched.url === source)) {
            return;
        }

        // A URI change caused by our own upload: adopt it without refetching or reloading.
        const suppressed = suppressNextSource.current && savedBytesRef.current !== null;
        if (suppressed) {
            suppressNextSource.current = false;
        }

        let cancelled = false;
        const work: Promise<DocState> = suppressed
            ? Promise.resolve({ status: "ready", bytes: savedBytesRef.current as Uint8Array })
            : fetch(source, { credentials: "same-origin" })
                  .then(response => {
                      if (!response.ok) {
                          throw new Error(`Request failed with status ${response.status}`);
                      }
                      return response.arrayBuffer();
                  })
                  .then(buffer => ({ status: "ready", bytes: new Uint8Array(buffer) } as DocState));

        work.then(state => {
            if (!cancelled) {
                setFetched({ url: source, state });
            }
        }).catch((error: unknown) => {
            if (!cancelled) {
                const message = error instanceof Error ? error.message : String(error);
                setFetched({
                    url: source,
                    state: { status: "error", message: `Could not load the document: ${message}` }
                });
            }
        });

        return () => {
            cancelled = true;
        };
    }, [source, fetched]);

    const doc = useMemo<DocState>(() => {
        if (!source) {
            return EMPTY;
        }
        return fetched && fetched.url === source ? fetched.state : LOADING;
    }, [source, fetched]);

    // --- Serialize the editor's document and upload it back to the FileDocument. ---
    const serializeAndStore = useCallback(async (): Promise<SaveOutcome> => {
        const buffer = await handleRef.current?.save();
        if (!buffer) {
            return "no-document";
        }
        if (!latest.current.canWriteBack) {
            return "not-writable";
        }

        const bytes = new Uint8Array(buffer);
        // The editor already shows these bytes; record them so the echo is a no-op.
        mountedBytesRef.current = bytes;
        savedBytesRef.current = bytes;

        const current = latest.current.fileName;
        const name = current && /\.docx$/i.test(current) ? current : FALLBACK_NAME;

        suppressNextSource.current = true;
        window.setTimeout(() => {
            suppressNextSource.current = false;
        }, SUPPRESS_TTL_MS);

        latest.current.onFile(new File([bytes], name, { type: DOCX_MIME }));
        return "saved";
    }, []);

    /** Surface the outcome to the user; returns true when the document really was uploaded. */
    const applyOutcome = useCallback((outcome: SaveOutcome): boolean => {
        if (outcome === "saved") {
            setSaveError(undefined);
            return true;
        }
        if (outcome === "not-writable") {
            logWarning(NOT_WRITABLE_MESSAGE);
            setSaveError(NOT_WRITABLE_MESSAGE);
        }
        return false;
    }, []);

    const handleSave = useCallback(async (): Promise<void> => {
        // Only report a save that actually reached the FileDocument, so the
        // On save microflow never commits an object whose file did not change.
        if (applyOutcome(await serializeAndStore())) {
            latest.current.onSaveAction?.();
        }
    }, [serializeAndStore, applyOutcome]);

    /**
     * Font problems are logged rather than shown: the editor's own notice sat
     * above the document and had to be dismissed by hand on every open.
     */
    const handleFontWarning = useCallback((warning: EngineFontWarning): void => {
        logWarning(warning.message, {
            kind: warning.kind,
            ...(warning.families ? { families: warning.families } : {}),
            ...(warning.code ? { code: warning.code } : {})
        });
    }, []);

    const handleChange = useCallback(
        async (change: EngineDocumentChange): Promise<void> => {
            // `source` is set for replacement events (load/refresh/recovery). Those are not
            // user edits, so they must not trigger an upload or flag the entity as changed.
            if (change && change.source) {
                return;
            }
            if (latest.current.autoSaveOnChange && applyOutcome(await serializeAndStore())) {
                latest.current.onSaveAction?.();
            }
            latest.current.onChangeAction?.();
        },
        [serializeAndStore, applyOutcome]
    );

    // --- Mount the engine island once a document is ready; reload bytes when they change. ---
    useEffect(() => {
        if (doc.status !== "ready" || !containerRef.current) {
            return;
        }

        if (handleRef.current) {
            if (mountedBytesRef.current !== doc.bytes) {
                mountedBytesRef.current = doc.bytes;
                handleRef.current.update({ document: doc.bytes });
            }
            return;
        }

        let cancelled = false;
        const bytes = doc.bytes;
        loadEngine()
            .then(engine => {
                if (cancelled || !containerRef.current || handleRef.current) {
                    return;
                }
                handleRef.current = engine.mount(containerRef.current, {
                    document: bytes,
                    mode: latest.current.mode,
                    author: latest.current.author,
                    colorMode: latest.current.colorMode,
                    chrome: latest.current.showChrome,
                    rulers: latest.current.showRulers,
                    onSave: handleSave,
                    onChange: handleChange,
                    onFontWarning: handleFontWarning
                });
                mountedBytesRef.current = bytes;
                setEngineState("ready");
            })
            .catch((error: unknown) => {
                if (!cancelled) {
                    setEngineError(error instanceof Error ? error.message : String(error));
                    setEngineState("error");
                }
            });

        return () => {
            cancelled = true;
        };
    }, [doc, handleSave, handleChange, handleFontWarning]);

    // --- Push appearance changes into a mounted editor. ---
    useEffect(() => {
        handleRef.current?.update({
            mode,
            author,
            colorMode,
            chrome: showChrome,
            rulers: showRulers
        });
    }, [mode, author, colorMode, showChrome, showRulers]);

    // --- Tear down on unmount. ---
    useEffect(() => {
        return () => {
            handleRef.current?.destroy();
            handleRef.current = null;
        };
    }, []);

    const surfaceVisible = doc.status === "ready" && engineState === "ready";

    return (
        <div className="docxeditor-root">
            {doc.status === "empty" && (
                <div className="docxeditor-placeholder">
                    <span>No document yet. Upload a file to the FileDocument, or set a template URL.</span>
                </div>
            )}
            {doc.status === "loading" && (
                <div className="docxeditor-placeholder">
                    <span>Loading document…</span>
                </div>
            )}
            {doc.status === "error" && (
                <div className="docxeditor-placeholder docxeditor-error">
                    <span>{doc.message}</span>
                </div>
            )}
            {engineState === "error" && (
                <div className="docxeditor-placeholder docxeditor-error">
                    <span>{engineError ?? "The editor engine could not be loaded."}</span>
                </div>
            )}
            {doc.status === "ready" && engineState === "idle" && (
                <div className="docxeditor-placeholder">
                    <span>Loading editor…</span>
                </div>
            )}
            {saveError && (
                <div className="docxeditor-banner" role="alert">
                    {saveError}
                </div>
            )}
            <div
                ref={containerRef}
                className="docxeditor-surface"
                style={{ display: surfaceVisible ? "flex" : "none" }}
            />
        </div>
    );
}
