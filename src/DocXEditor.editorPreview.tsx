import { ReactElement } from "react";
import { DocXEditorPreviewProps } from "../typings/DocXEditorProps";

export function preview(props: DocXEditorPreviewProps): ReactElement {
    const height = props.height || "600px";
    return (
        <div className="docxeditor-widget docxeditor-preview" style={{ height }}>
            <div className="docxeditor-preview-toolbar">
                <span className="docxeditor-preview-dot" />
                <span className="docxeditor-preview-dot" />
                <span className="docxeditor-preview-dot" />
                <span className="docxeditor-preview-title">DocX Editor</span>
            </div>
            <div className="docxeditor-preview-page">
                <span className="docxeditor-preview-line" style={{ width: "60%" }} />
                <span className="docxeditor-preview-line" style={{ width: "90%" }} />
                <span className="docxeditor-preview-line" style={{ width: "85%" }} />
                <span className="docxeditor-preview-line" style={{ width: "70%" }} />
                <span className="docxeditor-preview-line" style={{ width: "40%" }} />
            </div>
        </div>
    );
}

export function getPreviewCss(): string {
    return require("./ui/DocXEditor.css");
}
