# Folio

Open **client/index.html** in a modern desktop browser. It includes the complete application, styles, language grammars and third-party notices. No installation, account, database, backend or network connection is needed for solo editing.

## Using a pad

- Use **+** to create a pad. Choose **Folio** to reopen a local pad. Click your guest name to rename yourself.
- Notes renders sanitized Markdown. Code highlights JavaScript, TypeScript, Python, C++, JSON and Markdown. Both modes edit the same document.
- Use the folder to import a text file. Download or Ctrl/Cmd+S saves the current text, including offline edits.
- The browser stores pad history in localStorage. Clearing site data, using private browsing, moving the HTML file or changing origins can make saved work unavailable. Local file storage and communication between file tabs vary by browser. Download valuable work regularly. If storage fills, the footer tells you to download a copy.

## Collaboration

For reliable tab sharing, serve the single HTML file at a consistent HTTPS address or on localhost. For example, run `python3 -m http.server 5173 --bind 127.0.0.1 --directory client` from the project root and open http://127.0.0.1:5173. This only serves files. It does not store edits. For static hosting upload just index.html.

1. Same browser profile and origin: open the link from **Share → Copy same-browser link** in another tab. Tabs use BroadcastChannel and browser storage.
2. Separate devices: both people open Folio. The host chooses **Share → Create device invite** and sends the full invite privately. Keep the host dialog open. Invite and reply codes contain network connection details.
3. The guest chooses **Share → I have an invite**, pastes the invite and opens the matching pad if prompted. With a hosted URL the guest can open the invite directly. Choose **Generate reply** and send the reply back.
4. The host pastes the reply and clicks **Connect**. Keep both pages open. Repeat with a fresh invite for each additional peer or after a disconnected session. Peers exchanging history must be online together. There is no cloud copy or always-on room.

WebRTC uses a public Google STUN endpoint for network discovery during pairing. There is no TURN relay. Some networks block direct connections. Edits travel between browsers over data channels. A peer receives the full edit history, including deleted content. Share pads with trusted collaborators. Start a new pad with a clean text export if earlier history should stay private.

## Source and build

From client/ use Node 22 and npm install, then npm run build. The output is client/index.html. npm run dev builds once and serves that file on loopback. Run node merge.test.mjs for the three merge checks.

This version uses React, Lucide and esbuild with a native text editor, Highlight.js 11.11.1, Marked 16.4.0 and DOMPurify 3.2.7. The last three libraries and licenses are under vendor/. document.js implements a replicated sequence of inserted characters, deletion markers and deterministic metadata updates. peer.js handles tab messages and direct WebRTC connections. The full log is retained and replayed on edits. This design suits short notes and code snippets. Large documents and long histories can slow editing or exceed browser storage limits.
