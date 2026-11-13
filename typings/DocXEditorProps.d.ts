/**
 * This file was generated from DocXEditor.xml
 * WARNING: All changes made to this file will be overwritten
 * @author Mendix Widgets Framework Team
 */
import { ActionValue, DynamicValue, EditableFileValue } from "mendix";
import { CSSProperties } from "react";

export type ModeEnum = "edit" | "view" | "suggesting";

export type ColorModeEnum = "system" | "light" | "dark";

export interface DocXEditorContainerProps {
    name: string;
    class: string;
    style?: CSSProperties;
    tabIndex?: number;
    document?: EditableFileValue;
    documentUrl?: DynamicValue<string>;
    mode: ModeEnum;
    author?: DynamicValue<string>;
    height: string;
    colorMode: ColorModeEnum;
    showChrome: boolean;
    showRulers: boolean;
    autoSaveOnChange: boolean;
    onSaveAction?: ActionValue;
    onChangeAction?: ActionValue;
}

export interface DocXEditorPreviewProps {
    /**
     * @deprecated Deprecated since version 9.18.0. Please use class property instead.
     */
    className: string;
    class: string;
    style: string;
    styleObject?: CSSProperties;
    readOnly: boolean;
    renderMode: "design" | "xray" | "structure";
    translate: (text: string) => string;
    document: string;
    documentUrl: string;
    mode: ModeEnum;
    author: string;
    height: string;
    colorMode: ColorModeEnum;
    showChrome: boolean;
    showRulers: boolean;
    autoSaveOnChange: boolean;
    onSaveAction: {} | null;
    onChangeAction: {} | null;
}
