import { readOffice, exportOffice, pages, divider } from "./office.js";
import {
  Presentation,
  FileUp,
  Users,
  FileDown,
  LayoutGrid,
} from "lucide-react";
import React, { useState, useRef, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  Layers,
  Plus,
  Share2,
  Download,
  Code2,
  NotebookPen,
  Eye,
  EyeOff,
  ChevronDown,
  Copy,
  X,
  FolderOpen,
  FileText,
  Check,
} from "lucide-react";
import { Pad } from "./document.js";
import { connect, token, roomURL } from "./peer.js";
import { marked } from "./vendor/marked/lib/marked.esm.js";
import clean from "./vendor/dompurify/dist/purify.es.mjs";
import hl from "./vendor/highlight.js/lib/core.js";
import javascript from "./vendor/highlight.js/lib/languages/javascript.js";
import typescript from "./vendor/highlight.js/lib/languages/typescript.js";
import cpp from "./vendor/highlight.js/lib/languages/cpp.js";
import python from "./vendor/highlight.js/lib/languages/python.js";
import json from "./vendor/highlight.js/lib/languages/json.js";
import markdown from "./vendor/highlight.js/lib/languages/markdown.js";
for (const [name, grammar] of Object.entries({
  javascript,
  typescript,
  cpp,
  python,
  json,
  markdown,
}))
  hl.registerLanguage(name, grammar);
const labels = {
  javascript: "JavaScript",
  typescript: "TypeScript",
  python: "Python",
  cpp: "C++",
  json: "JSON",
  markdown: "Markdown",
};
const extensions = {
  javascript: "js",
  typescript: "ts",
  cpp: "cpp",
  python: "py",
  json: "json",
  markdown: "md",
};
const actor = token(),
  prefix = "folio.v1.";
let [id, mode] = location.hash.slice(1).split("/");
let live = mode === "live" && /^[a-f0-9]{24}$/.test(id);
let saved = true,
  historyLog = [],
  recent = {};
try {
  recent = JSON.parse(localStorage.getItem("folio.list") || "{}");
  if (!/^[a-f0-9]{24}$/.test(id)) id = localStorage.getItem("folio.last");
} catch {
  saved = false;
}
if (!/^[a-f0-9]{24}$/.test(id)) id = token();
function cleanURL() {
  try {
    history.replaceState(null, "", "#" + id);
  } catch {}
}
function rememberLive() {
  try {
    localStorage.setItem("folio.live." + id, "1");
  } catch {}
}
if (live) rememberLive();
else {
  try {
    live = localStorage.getItem("folio.live." + id) === "1";
  } catch {}
  if (live) history.replaceState(null, "", "#" + id + "/live");
  else cleanURL();
}
window.onhashchange = () => location.reload();
try {
  historyLog = JSON.parse(localStorage.getItem(prefix + id) || "[]");
} catch {
  saved = false;
}
const doc = new Pad(actor, historyLog);
let me = "Guest " + actor.slice(0, 4),
  refresh = () => {},
  status = "",
  anchor = "",
  caret = null;
try {
  me = localStorage.getItem("folio.name") || me;
} catch {}
const users = new Map();
let timer;
function scheduleSave() {
  if (!timer)
    timer = setTimeout(() => {
      timer = null;
      save();
      refresh();
    }, 250);
}
function save() {
  try {
    localStorage.setItem(prefix + id, JSON.stringify(doc.history()));
    recent = {
      ...JSON.parse(localStorage.getItem("folio.list") || "{}"),
      [id]: { title: doc.meta.title || "Untitled pad", time: Date.now() },
    };
    localStorage.setItem("folio.list", JSON.stringify(recent));
    localStorage.setItem("folio.last", id);
    saved = true;
  } catch {
    saved = false;
  }
}
function merge(data) {
  const el = document.querySelector("#editor");
  const mark = doc.ids[(el?.selectionStart || 0) - 1];
  const end = doc.ids[(el?.selectionEnd || 0) - 1];
  if (doc.merge(data)) {
    if (document.activeElement === el && el)
      caret = [mark, end].map((key) =>
        key ? Math.max(0, doc.ids.indexOf(key) + 1) : 0,
      );
    scheduleSave();
    refresh();
  }
}
window.addEventListener("storage", (e) => {
  if (e.key === prefix + id && e.newValue) merge(JSON.parse(e.newValue));
});
const transport = connect(
  id,
  actor,
  (msg) => {
    if (msg.hello || msg.request === actor)
      transport.send({ log: doc.history(), name: me, anchor, to: msg.actor });
    if (msg.to && msg.to !== actor) return;
    if (msg.revision && msg.revision !== doc.revision) {
      const before = doc.revision;
      setTimeout(() => {
        if (before === doc.revision) transport.send({ request: msg.actor });
      }, 500);
    }
    if (Array.isArray(msg.log)) merge(msg.log);
    if (msg.left) users.delete(msg.actor);
    else if (typeof msg.name === "string")
      users.set(msg.actor, {
        name: msg.name.slice(0, 24),
        time: Date.now(),
        anchor: msg.anchor,
      });
    refresh();
  },
  (message) => {
    status = message;
    refresh();
  },
);
function change(text, field) {
  const op = doc.edit(text, field);
  if (op) {
    scheduleSave();
    transport.send({ log: [op], name: me });
    refresh();
  }
}
function presence(check = false) {
  transport.send({
    name: me,
    anchor,
    revision: check ? doc.revision : undefined,
  });
}
save();
transport.send({ hello: true, name: me });
setInterval(() => {
  for (const [key, user] of users)
    if (Date.now() - user.time > 20000) users.delete(key);
  presence(true);
  refresh();
}, 4000);
window.addEventListener("pagehide", () => {
  save();
  transport.send({ left: true });
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) save();
  else transport.send({ hello: true, name: me });
});
window.addEventListener("pageshow", () =>
  transport.send({ hello: true, name: me }),
);
function download(lang) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([doc.body], { type: "text/plain;charset=utf-8" }),
  );
  link.download =
    (doc.meta.title || "Untitled").replace(/[^\w -]/g, "_").slice(0, 80) +
    "." +
    extensions[lang];
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
}
function renderNotes(body) {
  const fragment = clean.sanitize(marked.parse(body), {
    RETURN_DOM_FRAGMENT: true,
    ALLOWED_TAGS:
      "p h1 h2 h3 h4 h5 h6 br hr strong b em del ul ol li blockquote pre code table thead tbody tr td th a input".split(
        " ",
      ),
    ALLOWED_ATTR: ["href", "checked", "disabled", "type"],
  });
  for (const box of fragment.querySelectorAll("input")) {
    box.type = "checkbox";
    box.disabled = true;
  }
  for (const link of fragment.querySelectorAll("a")) {
    if (!/^https?:\/\//i.test(link.getAttribute("href")))
      link.removeAttribute("href");
    else {
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    }
  }
  const wrap = document.createElement("div");
  wrap.append(fragment);
  return wrap.innerHTML;
}
if (live) transport.start();
function Pair() {
  const [msg, setMsg] = useState("");
  const url = roomURL(id) + "/live";
  if (!live)
    return (
      <>
        <h2>Share this pad</h2>
        <p>
          Open Folio on GitHub Pages to share across devices. Download your
          local pad and import it there first.
        </p>
      </>
    );
  return (
    <>
      <h2>Share this pad</h2>
      <p>
        Anyone with this link can edit and receive the full history, including
        deleted text. Keep this tab open until they connect.
      </p>
      <textarea
        aria-label="Pad link"
        readOnly
        value={url}
        onFocus={(e) => e.target.select()}
      />
      <button
        className="primary wide"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setMsg("Copied");
          } catch {
            setMsg("Select the link and copy it manually.");
          }
        }}
      >
        <Copy />
        Copy pad link
      </button>
      <p aria-live="polite">
        {msg} {status}
      </p>
    </>
  );
}
function App() {
  const [, tick] = useState(0);
  refresh = () => tick((n) => n + 1);
  const [panel, setPanel] = useState(""),
    [preview, setPreview] = useState(true);
  const selectionTimer = useRef(null);
  const cursors = useRef(null),
    editor = useRef(null),
    paint = useRef(null),
    lines = useRef(null),
    dialog = useRef(null);
  const slides = doc.meta.mode === "slides",
    word = doc.meta.mode === "word",
    office = slides || word;
  const [notice, setNotice] = useState("");
  const code = doc.meta.mode === "code",
    lang =
      code && Object.hasOwn(labels, doc.meta.lang)
        ? doc.meta.lang
        : code
          ? "javascript"
          : "markdown";
  const body = doc.body,
    peers = [...users.entries()];
  const html = React.useMemo(
    () =>
      office
        ? ""
        : hl.highlight(body, { language: lang, ignoreIllegals: true }).value,
    [body, lang, office],
  );
  const notes = React.useMemo(
    () => (!code && !office && preview ? renderNotes(body) : ""),
    [body, code, preview, office],
  );
  function scroll() {
    const el = editor.current;
    paint.current.scrollTop = el.scrollTop;
    paint.current.scrollLeft = el.scrollLeft;
    lines.current.scrollTop = el.scrollTop;
    cursors.current.style.transform =
      "translate(" + -el.scrollLeft + "px," + -el.scrollTop + "px)";
  }
  useLayoutEffect(() => {
    if (caret) {
      editor.current.setSelectionRange(...caret);
      caret = null;
    }
    scroll();
    if (panel && !dialog.current.open) dialog.current.showModal();
    if (!panel) dialog.current.close();
  });
  function selection(e) {
    anchor = doc.ids[e.target.selectionEnd - 1] || "";
    clearTimeout(selectionTimer.current);
    selectionTimer.current = setTimeout(() => presence(), 90);
  }
  function name() {
    const value = prompt("Display name", me)?.trim().slice(0, 24);
    if (value) {
      me = value;
      try {
        localStorage.setItem("folio.name", me);
      } catch {}
      presence();
      refresh();
    }
  }
  async function importFile(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    setNotice("Reading " + file.name + "…");
    try {
      const ext = file.name.split(".").pop().toLowerCase();
      const isOffice = ["docx", "pptx", "ppt"].includes(ext);
      if (
        !isOffice &&
        !["txt", "md", "ts", "cpp", "py", "js", "json"].includes(ext)
      )
        throw Error(
          "Choose DOCX, PPT, PPTX, Markdown, text or a supported code file.",
        );
      if (!isOffice && file.size > 500000)
        throw Error("Choose a smaller text file.");
      const content = (
        isOffice ? await readOffice(file, ext) : await file.text()
      ).replace(/\r\n?/g, "\n");
      if (!content.trim() || content.includes("\0"))
        throw Error("No editable text found. Try a text-based DOCX or PPTX.");
      if (content.length > 120000)
        throw Error("Import up to 120,000 characters at a time.");
      if (
        doc.body &&
        !confirm("Replace the shared text for everyone with " + file.name + "?")
      ) {
        setNotice("");
        return;
      }
      const lang =
        Object.keys(extensions).find((k) => extensions[k] === ext) ||
        "markdown";
      change(file.name.replace(/\.[^.]+$/, ""), "title");
      change(lang, "lang");
      change(
        isOffice
          ? ext === "docx"
            ? "word"
            : "slides"
          : lang === "markdown"
            ? "notes"
            : "code",
        "mode",
      );
      change(content);
      setPreview(true);
      setNotice(
        isOffice
          ? "Text imported. Exports use a new layout. Images and original styling are excluded."
          : "",
      );
    } catch (error) {
      setNotice("Import failed. " + error.message);
    }
  }
  async function saveFile() {
    if (!office) return download(lang);
    try {
      await exportOffice(
        body,
        (doc.meta.title || "Untitled").replace(/[^\w -]/g, "_").slice(0, 80),
        slides,
      );
    } catch (error) {
      setNotice("Export failed. " + error.message);
    }
  }
  return (
    <main className={office ? "office" : ""}>
      <header>
        <button className="brand" onClick={() => setPanel("pads")}>
          <Layers />
          Folio
          <ChevronDown />
        </button>
        <input
          aria-label="Pad title"
          value={doc.meta.title || ""}
          placeholder="Untitled pad"
          maxLength={80}
          onChange={(e) => change(e.target.value, "title")}
        />
        <button className="person" onClick={name} title="Change display name">
          <i />
          {me}
        </button>
        <a
          className="tool"
          href={"#" + token()}
          title="New pad"
          aria-label="New pad"
        >
          <Plus />
        </a>
        <button
          className="primary"
          onClick={() => {
            if (
              location.protocol === "https:" ||
              location.hostname === "localhost" ||
              location.hostname === "127.0.0.1"
            ) {
              live = true;
              rememberLive();
              history.replaceState(null, "", "#" + id + "/live");
              transport.start();
            }
            setPanel("share");
          }}
        >
          <Share2 />
          Share
        </button>
      </header>
      <nav>
        <div className="switch">
          <button
            aria-pressed={!code && !office}
            onClick={() => change("notes", "mode")}
          >
            <NotebookPen />
            Notes
          </button>
          <button aria-pressed={word} onClick={() => change("word", "mode")}>
            <FileText />
            Document
          </button>
          <button
            aria-pressed={slides}
            onClick={() => change("slides", "mode")}
          >
            <Presentation />
            Slides
          </button>
          <button aria-pressed={code} onClick={() => change("code", "mode")}>
            <Code2 />
            Code
          </button>
        </div>
        <span className="space" />
        {code ? (
          <select
            aria-label="Language"
            value={lang}
            onChange={(e) => change(e.target.value, "lang")}
          >
            {Object.entries(labels).map(([v, n]) => (
              <option value={v} key={v}>
                {n}
              </option>
            ))}
          </select>
        ) : (
          <button onClick={() => setPreview(!preview)}>
            {preview ? <EyeOff /> : <Eye />}Preview
          </button>
        )}
        <label className="tool" title="Import file">
          <FileUp /> Import
          <input
            hidden
            accept=".docx,.pptx,.ppt,.txt,.md,.js,.ts,.py,.cpp,.json"
            type="file"
            onChange={importFile}
          />
        </label>
        <button onClick={saveFile} aria-label="Download" title="Download">
          <Download /> {slides ? "PPTX" : word ? "DOCX" : "Export"}
        </button>
      </nav>
      {notice && (
        <div role="status" className="notice">
          {notice}
          <button onClick={() => setNotice("")}>
            <X />
          </button>
        </div>
      )}
      <section>
        <aside>
          <button onClick={() => setPanel("pads")}>
            <LayoutGrid />
            My pads
          </button>
          <h4>Recent</h4>
          {Object.entries(recent)
            .sort((a, b) => b[1].time - a[1].time)
            .slice(0, 6)
            .map(([key, r]) => (
              <a
                className={key === id ? "current" : ""}
                href={"#" + key}
                key={key}
              >
                <FileText />
                <span>
                  {key === id ? doc.meta.title || "Untitled pad" : r.title}
                </span>
              </a>
            ))}
          <div className="space" />
          <h4>People · {1 + peers.length}</h4>
          <button onClick={name}>
            <em>{me.slice(0, 1)}</em>
            {me} · You
          </button>
          {peers.map(([k, u]) => (
            <div className="guest" key={k}>
              <em>{u.name.slice(0, 1)}</em>
              {u.name}
            </div>
          ))}
        </aside>
        <div className="pane">
          <h3>
            {slides ? "Slide outline" : word ? "Document" : labels[lang]}{" "}
            <span>
              {peers.map(([key, u]) => (
                <small key={key}>
                  {u.name} · Ln{" "}
                  {
                    body.slice(0, doc.ids.indexOf(u.anchor) + 1).split("\n")
                      .length
                  }
                </small>
              ))}
            </span>
          </h3>
          {slides && (
            <div className="guide">
              Start each slide with a title. Separate slides with --- on its own
              line.
              <button
                onClick={() => {
                  change(body + divider + "New slide");
                  editor.current.focus();
                  editor.current.setSelectionRange(
                    doc.body.length,
                    doc.body.length,
                  );
                }}
              >
                <Plus />
                Slide
              </button>
            </div>
          )}
          <div className="work">
            <pre className="numbers" ref={lines}>
              {body
                .split("\n")
                .map((_, i) => i + 1)
                .join("\n")}
            </pre>
            <div className="sheet">
              <pre
                aria-hidden="true"
                ref={paint}
                dangerouslySetInnerHTML={{ __html: html + "\n" }}
              />
              <div className="cursors" ref={cursors} aria-hidden="true">
                {peers.map(([key, user]) => {
                  const offset = doc.ids.indexOf(user.anchor) + 1;
                  const before = body.slice(0, offset).split("\n");
                  return (
                    <span
                      key={key}
                      style={{
                        top: 20 + 24 * (before.length - 1),
                        color: ["#c69aff", "#8ce9c5", "#faba7b", "#71c8ff"][
                          parseInt(key.slice(-1), 16) % 4
                        ],
                      }}
                    >
                      <span className="measure">{before.at(-1)}</span>
                      <b title={user.name} />
                    </span>
                  );
                })}
              </div>
              <textarea
                wrap={office ? "soft" : "off"}
                id="editor"
                aria-label="Pad editor"
                ref={editor}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                value={body}
                onScroll={scroll}
                onSelect={selection}
                placeholder={
                  word
                    ? "Start writing your document…"
                    : slides
                      ? "Slide title and key points…"
                      : code
                        ? "Start coding…"
                        : "Write your notes here…"
                }
                onChange={(e) => {
                  change(e.target.value);
                  selection(e);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Tab" && !e.shiftKey && code) {
                    e.preventDefault();
                    const el = e.target;
                    el.setRangeText(
                      "  ",
                      el.selectionStart,
                      el.selectionEnd,
                      "end",
                    );
                    change(el.value);
                  }
                  if ((e.ctrlKey || e.metaKey) && e.key === "s") {
                    e.preventDefault();
                    saveFile();
                  }
                }}
              />
            </div>
          </div>
        </div>
        {!code && preview && (
          <div className="pane">
            <h3>{slides ? "Slide deck" : word ? "Page preview" : "Preview"}</h3>
            {slides && body ? (
              <article className="deck">
                {pages(body).map((page, i) => {
                  const [heading, ...rest] = page.split("\n");
                  return (
                    <div key={i} className="slide">
                      <small>SLIDE {String(i + 1).padStart(2, "0")}</small>
                      <h1>{heading}</h1>
                      {rest.join("\n")}
                    </div>
                  );
                })}
              </article>
            ) : word && body ? (
              <article className="paper">
                <div>{body}</div>
              </article>
            ) : body ? (
              <article dangerouslySetInnerHTML={{ __html: notes }} />
            ) : (
              <article className="blank">
                <FileText />
                <b>
                  {slides
                    ? "Build your deck"
                    : word
                      ? "Write together"
                      : "Start a shared pad"}
                </b>
                <p>Write here or import text from Word and PowerPoint.</p>
                <label className="tool upload">
                  <FileUp />
                  Import DOCX, PPTX or PPT
                  <input
                    type="file"
                    hidden
                    accept=".docx,.pptx,.ppt"
                    onChange={importFile}
                  />
                </label>
                <small>Text only · up to 25 MB</small>
              </article>
            )}
          </div>
        )}
      </section>
      <footer>
        <span className={saved ? "ok" : "error"}>
          {saved ? (
            <>
              <Check />
              {timer ? "Saving…" : "Saved in browser"}
            </>
          ) : (
            "Not saved · Download a copy"
          )}
        </span>
        <span>{users.size + 1} here</span>
        {live && <span>{status}</span>}
        <span className="space" />
        {body.trim() ? body.trim().split(/\s+/).length : 0} words ·{" "}
        {body.length} chars
      </footer>
      <dialog ref={dialog} onCancel={() => setPanel("")}>
        <button
          className="close"
          aria-label="Close"
          onClick={() => setPanel("")}
        >
          <X />
        </button>
        {panel === "share" ? (
          <Pair close={() => setPanel("")} />
        ) : panel === "pads" ? (
          <>
            <h2>Local pads</h2>
            <p>
              Saved in this browser profile. Download a copy before clearing
              site data.
            </p>
            <a href={"#" + token()} className="primary wide tool">
              <Plus />
              New pad
            </a>
            {Object.entries(recent)
              .sort((a, b) => b[1].time - a[1].time)
              .map(([key, r]) => (
                <a
                  className="row"
                  key={key}
                  onClick={() => setPanel("")}
                  href={"#" + key}
                >
                  <FileText />
                  {r.title}
                  <small>
                    {key === id
                      ? "Open"
                      : new Date(r.time).toLocaleDateString()}
                  </small>
                </a>
              ))}
          </>
        ) : null}
      </dialog>
    </main>
  );
}
createRoot(document.getElementById("root")).render(<App />);
