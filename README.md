# PymSpace

[Open PymSpace](https://ghanapayeng.github.io/Real-Time-Collaborative-Notes-Code-Pad/)

A browser workspace with a slide filmstrip, editable document and code studio. Choose a studio to focus it. Click its tab again to return to the three-pane layout. On narrow screens the tabs switch between studios. Use the sun or moon for theme, the half-filled circle for low effects, and Ctrl/Cmd + K for commands.

Choose PymSpace to create a blank workspace, open the example or revisit a local workspace. Share provides a workspace code and link. To join, paste the code in PymSpace → Join with code or open the full shared link. The code is the complete workspace identifier. Anyone with it can edit and see prior content. Keep a peer online. Changes are cached in browser storage, so export important work before clearing site data. Use the current version in all tabs.

## Editing and export

- Notes supports rich text, lists, inline images and tables. Export PDF uses browser printing. Word and Markdown downloads contain text without the rich layout.
- Slides supports text editing, duplication, reordering, backgrounds, layout presets and presentation view. Shape tools insert symbols. DOCX, PPTX and legacy PPT import extract text. PPTX export rebuilds a simple deck.
- Source tabs support syntax highlighting and ZIP export. JavaScript and Python run on demand in an isolated browser worker. Python loads Pyodide from jsDelivr. C, C++ and Java support optional online compilation with Wandbox. Run online asks before transmitting the selected source and stdin. This requires internet access and availability of the third-party service. Use Main.java with a public Main class for Java.
- Collaboration uses WebRTC and encrypted MQTT relay messages. The broker and optional Office runtimes require network access. There is no persistent cloud database or centralized access control.

## Build

Open client/index.html for local editing. In client/ run npm install and npm run build with Node 22. Commit the rebuilt client/index.html for GitHub Pages. The root page redirects to client/ while preserving shared fragments.
