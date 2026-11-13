# DocX Editor

Edit Microsoft Word (`.docx`) documents directly in your Mendix app. The widget reads the
`FileDocument` in context, renders it in a full word-processor UI (menu, toolbar, rulers, real page
layout and pagination), and uploads the edited document straight back to that same `FileDocument`.

No server-side conversion, no external service. Built on the
[docx-editor.dev](https://github.com/eigenpal/docx-editor) engine by EigenPal.

## Typical usage scenario

- **Reading and writing of word documents** — let a user open a generated `.docx` contract, make corrections in
  the browser and save it back to the record, without downloading it to Word and re-uploading.
- **Reviewing with tracked changes** — put the widget in *Suggesting* mode so reviewers' edits are
  recorded as tracked changes with their name, then accept or reject them in a later step.
- **Read-only document preview** — use *View* mode to show a `.docx` with faithful page layout
  instead of a converted HTML or PDF approximation.
- **Template-based authoring** — point **Template URL** at a `.docx` template so a new, still-empty
  `FileDocument` opens pre-filled, then save to store the finished document on the record.

## Features and limitations

### Features

- Full WYSIWYG editing of `.docx` with real page layout and pagination
- Three modes: **Edit**, **View** (read-only) and **Suggesting** (tracked changes)
- Comments and tracked changes attributed to a configurable **Author**
- Right-to-left scripts and CJK text 
- Light, dark and system theming; the toolbar and rulers can each be hidden
- Reads and writes the `FileDocument` directly through Mendix's uploadable file property, so
  entity access rules and read-only data views are respected
- Optional auto-save after every edit, for layouts without a toolbar
- Fully self-contained: the engine and its WebAssembly ship in the `.mpk`, so no CDN is contacted

### Limitations

- Requires **Mendix Studio Pro 11.8 or higher** (earlier versions have no uploadable file property).
- The widget adds about **2 MB** of static assets (engine + WebAssembly) to your app. They are
  downloaded once, on first use of the widget, and then cached by the browser.
- **Auto-save on change** uploads the whole document on every edit. On large documents this is
  heavy; prefer the toolbar's **File > Save**.
- Marked as **not offline-capable**. The engine is fetched from your own app server the first time
  the widget is used, so an offline-first PWA would have to pre-cache it.
- When the **Document** property is read-only, the editor still accepts typing in *Edit* mode but
  cannot save; a message appears when a save is attempted. Use *View* mode for read-only records.
- Pagination can differ slightly from desktop Word for fonts that are not available to the browser,
  because line breaking depends on real font metrics.

## Dependencies

- Mendix Studio Pro **11.8.0** or higher
- A `System.FileDocument` entity (or a specialization of it) to hold the document
- A modern browser with WebAssembly support (current Chrome, Edge, Firefox or Safari)
- No Marketplace modules, no Java dependencies, and no internet access at runtime

## Installation

1. Download the widget from the Mendix Marketplace into your app.
2. The widget ships its editor engine as two extra static files (`engine.mjs` and `harfbuzz.wasm`) inside the `.mpk`. They are deployed with the widget automatically — no manual copying needed.

## Configuration

1. Create (or reuse) an entity that specializes `System.FileDocument`.
2. Place the widget inside a **data view** on that entity.
3. Set the **Document** property to that file.
4. Add an optionally **On save** microflow that **commits** the object. The file contents are already uploaded by the time it runs.
5. Make sure the user's role has **write access** to the entity, otherwise the widget cannot save.

### Properties

#### Document

| Property     | Type          | Description                                                                                                            |
| ------------ | ------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Mode         | Enumeration   | `Edit`, `View` (read-only) or `Suggesting` (tracked changes). Can be changed at runtime.                               |
| Author       | Text template | Name recorded on new comments, replies and tracked changes.                                                            |

#### Appearance

| Property              | Type        | Default | Description                                  |
| --------------------- | ----------- | ------- | -------------------------------------------- |
| Height                | String      | `600px` | CSS height of the editor container.          |
| Color mode            | Enumeration | System  | Light, dark, or follow the operating system. |
| Show toolbar and menu | Boolean     | Yes     | Show the menu bar, toolbar and title.        |
| Show rulers           | Boolean     | Yes     | Show the horizontal and vertical rulers.     |

#### Events

| Property            | Type    | Description                                                                                               |
| ------------------- | ------- | ----------------------------------------------------------------------------------------------------------- |
| Auto-save on change | Boolean | Upload after every edit. Off by default. Loading a document never triggers it.                            |
| On save             | Action  | Runs **only after** the document has actually been uploaded to the `FileDocument`. Commit the object here. |
| On change           | Action  | Runs after each user edit. Useful to flag unsaved changes. Loading a document does not trigger it.        |

### Saving

Nothing is saved automatically unless you ask for it. A save happens when:

- the user chooses **File > Save** in the editor (requires **Show toolbar and menu**), or
- **Auto-save on change** is enabled.

In both cases the widget serializes the document, uploads it to the `FileDocument`, and only then
runs **On save**. If the **Document** property is unbound or read-only, nothing is uploaded, **On
save** does not run, and the user sees a message explaining why.

## Security

- **Nothing leaves your environment.** Documents are parsed, laid out and saved entirely in the
  browser. The widget contacts no external service and no CDN — its only requests are same-origin,
  to load `engine.mjs` and `harfbuzz.wasm` from your own app and to read/write the `FileDocument`
  through the Mendix file handler.
- **No telemetry or analytics** is included or collected.
- **External references inside a document are never fetched.** The widget does not enable the
  engine's optional external-fetch hook, so externally linked images and other
  `TargetMode="External"` relationships are resolved but never retrieved. A malicious `.docx`
  therefore cannot turn your users into tracking pixels or reach internal hosts.
- **Active content is sanitized.** `javascript:`, `vbscript:` and `data:` URLs, inline event
  handlers, SVG script vectors and XML external-entity (XXE) constructs are rejected. Hyperlinks
  render with `rel="noopener noreferrer"`.
- **No `eval`.** The engine is loaded as an external, same-origin ES module, so neither
  `unsafe-eval` nor `unsafe-inline` is required.
- **No browser storage.** Nothing is written to `localStorage`, `sessionStorage`, IndexedDB or
  cookies, and no camera, microphone or location APIs are used.
- **Sandboxed WebAssembly.** `harfbuzz.wasm` performs text shaping only. It imports five Emscripten
  runtime functions and has no filesystem or network capability.
- **Mendix access rules apply.** The document is fetched with the user's own session, and the widget
  cannot save while the **Document** property is read-only.

### Content Security Policy

If your app sets a CSP, allow:

- `script-src 'self'` — to load `engine.mjs`
- `'wasm-unsafe-eval'` — required by Chrome to compile WebAssembly

## Known bugs

- In *Edit* mode on a read-only **Document** property, typing is allowed but saving is not. The
  failure is reported only when a save is attempted. Use *View* mode for read-only records.
- The widget locates its engine assets from the URL it was served from. In unusual hosting setups (a
  rewritten or proxied `/widgets/` path) the lookup can fail; set **Engine asset base URL** to the
  folder containing `engine.mjs` to fix it.
- Documents relying on fonts the browser cannot resolve may paginate slightly differently from
  desktop Word.

## Frequently Asked Questions

**Which entity do I need?**
Any entity that specializes `System.FileDocument`. The widget uses Mendix's uploadable file
property, so it reads and writes that object's file contents directly.

**Does it send my documents to an external service?**
No. Parsing, layout and saving all happen in the browser, and the engine is served from your own
app. Nothing leaves the Mendix environment.

**Why is the widget package around 2 MB?**
It embeds a complete Word layout engine plus a WebAssembly text-shaping module. These are downloaded
once per browser and then cached.

**Can I start from a template?**
Yes. Set **Template URL** to a `.docx`. It is used only while the `FileDocument` is still empty, and
saving always writes to the `FileDocument`.

**Can I use it in an offline app?**
Not out of the box. The widget is marked as not offline-capable because the engine is loaded on
first use.

**Is it compatible with the Mendix React Client?**
Yes. It is a React pluggable widget and does not require the Dojo client.

## Release notes

### 1.0.0

- Initial release: edit, view and suggesting modes, reading from and writing to the `FileDocument`
  in context, optional template URL, theming, and configurable toolbar and rulers.

## License

Apache-2.0. Copyright Lowcodeconnect 2026.

The widget embeds the following third-party components:

| Component                                             | License    |
| ----------------------------------------------------- | ---------- |
| `@docx-editor.dev/core`, `/react`, `/i18n` (EigenPal) | Apache-2.0 |
| HarfBuzz (text shaping, compiled to WebAssembly)      | MIT        |
| React, React DOM                                      | MIT        |
| `@radix-ui/react-select`, `clsx`                      | MIT        |
| `class-variance-authority`                            | Apache-2.0 |

The EigenPal *Pro* packages (collaboration, tracked-changes services, PDF export, automation API)
are **not** included and are not required.

---

## Development and contribution

This widget is mainly created with AI. Please send your bug requests to mendix@lowcodeconnect.nl instead of giving bad reviews. 