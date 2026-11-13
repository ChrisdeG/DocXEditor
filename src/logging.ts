/**
 * Widget logging.
 *
 * Everything the widget would otherwise show in a banner goes here: the browser
 * console, and the Mendix client logger (`mx.logger`) so the message also shows up
 * in the Mendix console with the app's configured log level.
 */

const PREFIX = "DocXEditor";

interface MendixLogger {
    debug?: (...args: unknown[]) => void;
    info?: (...args: unknown[]) => void;
    warn?: (...args: unknown[]) => void;
    error?: (...args: unknown[]) => void;
}

interface GlobalWithMx {
    mx?: { logger?: MendixLogger };
}

function mendixLogger(): MendixLogger | undefined {
    if (typeof window === "undefined") {
        return undefined;
    }
    return (window as unknown as GlobalWithMx).mx?.logger;
}

function emit(level: "info" | "warn" | "error", message: string, detail?: unknown): void {
    const line = `${PREFIX}: ${message}`;

    // Browser console.
    if (detail === undefined) {
        console[level](line);
    } else {
        console[level](line, detail);
    }

    // Mendix client logger — present at runtime, absent in the Studio Pro preview
    // and in tests, so it is always feature-detected.
    const logger = mendixLogger();
    const log = logger && logger[level];
    if (logger && typeof log === "function") {
        if (detail === undefined) {
            log.call(logger, line);
        } else {
            log.call(logger, line, detail);
        }
    }
}

export function logInfo(message: string, detail?: unknown): void {
    emit("info", message, detail);
}

export function logWarning(message: string, detail?: unknown): void {
    emit("warn", message, detail);
}

export function logError(message: string, detail?: unknown): void {
    emit("error", message, detail);
}
