# Folio

Open **client/index.html** in a modern desktop browser. It includes the complete application, styles, language grammars and third-party notices. No installation, account, database, backend or network connection is needed for solo editing.

## Using a pad

- Use **+** to create a pad. Choose **Folio** to reopen a local pad. Click your guest name to rename yourself.
- Notes renders sanitized Markdown. Code highlights JavaScript, TypeScript, Python, C++, JSON and Markdown. Both modes edit the same document.
- Use the folder to import a text file. Download or Ctrl/Cmd+S saves the current text, including offline edits.
- The browser stores pad history in localStorage. Clearing site data, using private browsing, moving the HTML file or changing origins can make saved work unavailable. Local file storage and communication between file tabs vary by browser. Download valuable work regularly. If storage fills, the footer tells you to download a copy.

## Documents and slides

Use Import to extract editable text from DOCX, PPTX or legacy PPT. Everyone in a shared pad can edit the same text. In Slides mode put --- on its own line between slides. The first line is the title. Export creates a fresh DOCX or PPTX. Original images, tables, animations, styling and exact slide layouts are not preserved. Legacy PPT extraction is best effort and can miss or reorder text. Keep original files. Import limits are 25 MB and 120,000 characters. Legacy PPT reading and PPTX export load CFB and PptxGenJS from jsDelivr.

Clear removes the characters visible to the editor. Concurrent additions can survive. Clearing does not erase the history. Update all open tabs before sharing with this version.

## Collaboration

For reliable tab sharing, serve the single HTML file at a consistent HTTPS address or on localhost. For example, run `python3 -m http.server 5173 --bind 127.0.0.1 --directory client` from the project root and open http://127.0.0.1:5173. This only serves files. It does not store edits. For static hosting upload just index.html.

Open [Folio on GitHub Pages](https://ghanapayeng.github.io/Real-Time-Collaborative-Notes-Code-Pad/). Choose **Share → Copy pad link**. A guest opens that URL to join automatically. Keep a browser with the pad open until the guest connects. Reopen the shared URL to reconnect. Local files and hosted pads have separate browser storage.

Anyone with the link can edit and receive all history, including deleted text. Only share with trusted collaborators. A new device needs an online peer with the document. There is no database or permanent cloud copy.

Live mode loads MQTT.js from jsDelivr and exchanges encrypted WebRTC setup messages through HiveMQ’s public broker. Google STUN helps peers connect. Edits use direct WebRTC channels when available. Encrypted messages can also pass through the public broker for fallback and history repair. Public services can be unavailable and some networks require a TURN relay, which is not configured.

## GitHub Pages

Publish from main at / (root). The root page forwards to client/ with the room fragment intact. Rebuild and commit client/index.html with source changes.

## Source and build

From client/ use Node 22 and npm install, then npm run build. The output is client/index.html. npm run dev builds once and serves that file on loopback. Run node merge.test.mjs for the three merge checks.

This version uses React, Lucide and esbuild with a native text editor, Highlight.js 11.11.1, Marked 16.4.0 and DOMPurify 3.2.7. The last three libraries and licenses are under vendor/. document.js implements a replicated sequence of inserted characters, deletion markers and deterministic metadata updates. peer.js handles tab messages and direct WebRTC connections. The full log is retained and replayed on edits. This design suits short notes and code snippets. Large documents and long histories can slow editing or exceed browser storage limits.
