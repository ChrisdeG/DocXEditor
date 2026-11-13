import { ReactElement } from "react";
import { EditableFileValue, ValueStatus } from "mendix";

import { DocXEditorContainerProps } from "../typings/DocXEditorProps";
import { DocxEditorView } from "./components/DocxEditorView";
import { ColorMode, EditorMode } from "./island/engineLoader";

import "./ui/DocXEditor.css";

function runAction(action?: { canExecute: boolean; isExecuting: boolean; execute: () => void }): void {
    if (action && action.canExecute && !action.isExecuting) {
        action.execute();
    }
}

/** A file property is usable once it is Available and not read-only. */
function isWritable(file?: EditableFileValue): boolean {
    return !!file && file.status === ValueStatus.Available && !file.readOnly;
}

export function DocXEditor(props: DocXEditorContainerProps): ReactElement {
    const {
        class: className,
        style,
        tabIndex,
        document: documentFile,
        documentUrl,
        mode,
        author,
        height,
        colorMode,
        showChrome,
        showRulers,
        autoSaveOnChange,
        onSaveAction,
        onChangeAction
    } = props;

    // EditableFileValue reads as a FileValue ({ uri, name }) and is written as a browser File.
    const fileValue = documentFile && documentFile.status === ValueStatus.Available ? documentFile.value : undefined;

    const urlValue = documentUrl && documentUrl.status === ValueStatus.Available ? documentUrl.value : undefined;

    const authorValue = author && author.status === ValueStatus.Available ? author.value : undefined;

    return (
        <div
            className={`docxeditor-widget ${className ?? ""}`.trim()}
            style={{ height: height || "600px", ...style }}
            tabIndex={tabIndex}
        >
            <DocxEditorView
                fileUri={fileValue?.uri}
                fileName={fileValue?.name}
                canWriteBack={isWritable(documentFile)}
                documentUrl={urlValue}
                mode={mode as EditorMode}
                author={authorValue}
                colorMode={colorMode as ColorMode}
                showChrome={showChrome}
                showRulers={showRulers}
                autoSaveOnChange={autoSaveOnChange}
                onFile={file => {
                    if (isWritable(documentFile)) {
                        documentFile!.setValue(file);
                    }
                }}
                onSaveAction={() => runAction(onSaveAction)}
                onChangeAction={() => runAction(onChangeAction)}
            />
        </div>
    );
}
