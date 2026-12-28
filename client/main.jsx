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
import { connect, token, roomURL, parseCode } from "./peer.js";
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
let [id, invitation] = location.hash.slice(1).split("/invite/");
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
if (!invitation) cleanURL();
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
    save();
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
    if (msg.hello) transport.send({ log: doc.history(), name: me, anchor });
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
    save();
    transport.send({ log: [op], name: me });
    refresh();
  }
}
function presence() {
  transport.send({ name: me, anchor });
}
save();
transport.send({ hello: true, name: me });
setInterval(() => {
  for (const [key, user] of users)
    if (Date.now() - user.time > 20000) users.delete(key);
  presence();
  refresh();
}, 6000);
window.addEventListener("pagehide", () => transport.send({ left: true }));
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
function Pair({ close }) {
  const [input, setInput] = useState(invitation || ""),
    [out, setOut] = useState(""),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState(""),
    [phase, setPhase] = useState(invitation ? "join" : "start");
  async function go(create) {
    setBusy(true);
    setMsg("");
    status = "";
    try {
      const data = create ? null : parseCode(input);
      if (data?.type === "offer" && data.room !== id) {
        location.href =
          roomURL(data.room) +
          "/invite/" +
          input.trim().split("/invite/").pop();
        return;
      }
      const result = await transport.pair(data);
      setOut(result);
      setInput("");
      setPhase(create ? "invite" : result ? "reply" : "waiting");
      invitation = "";
      cleanURL();
    } catch {
      setMsg(
        "Could not use this code. Check the full text or create a new invite.",
      );
    } finally {
      setBusy(false);
    }
  }
  const startSharing = async () => {
    setBusy(true); setMsg("");
    try { await transport.pair(null); setPhase("waiting"); setOut(""); }
    catch { setMsg("Could not start a peer connection. Check the browser connection."); }
    finally { setBusy(false); }
  };
  async function copy(value) {
    try {
      await navigator.clipboard.writeText(value);
      setMsg("Copied to clipboard");
    } catch {
      setMsg("Select the text and copy it manually.");
    }
  }
  return (
    <>
      <h2>Share this pad</h2>
      <p>
        Share this link. Anyone who opens it can join while the pad is open.
        Both browsers must stay online. No account or database is used.
      </p>
      {phase === "start" && (
        <>
          <button className="primary wide" disabled={busy} onClick={startSharing}>
            Start sharing this pad
          </button>
          <button className="wide" onClick={() => copy(roomURL(id))}>
            <Copy />
            Copy pad link
          </button>
          <button
            className="primary wide"
            disabled={busy}
            onClick={() => go(true)}
          >
            Manual connection invite
          </button>
          <button className="wide" onClick={() => setPhase("join")}>
            I have an invite
          </button>
        </>
      )}
      {out && (
        <>
          <label>
            {phase === "invite"
              ? "1. Send this invite privately"
              : "Send this reply to the host"}
          </label>
          <textarea readOnly onFocus={(e) => e.target.select()} value={out} />
          <button onClick={() => copy(out)}>
            <Copy />
            Copy {phase === "invite" ? "invite" : "reply"}
          </button>
        </>
      )}
      {["invite", "join"].includes(phase) && (
        <>
          <label>
            {phase === "invite"
              ? "2. Paste their reply"
              : "Paste the invitation"}
          </label>
          <textarea value={input} onChange={(e) => setInput(e.target.value)} />
          <button
            className="primary wide"
            disabled={busy || !input}
            onClick={() => go(false)}
          >
            {phase === "invite" ? "Connect" : "Generate reply"}
          </button>
        </>
      )}
      <p aria-live="polite">
        {busy
          ? "Preparing connection…"
          : status || msg || (phase === "waiting" ? "Connecting…" : "")}
      </p>
      {status === "Connected" && <button onClick={close}>Done</button>}
    </>
  );
}
function App() {
  const [, tick] = useState(0);
  refresh = () => tick((n) => n + 1);
  const [panel, setPanel] = useState(invitation ? "share" : ""),
    [preview, setPreview] = useState(true);
  const cursors = useRef(null),
    editor = useRef(null),
    paint = useRef(null),
    lines = useRef(null),
    dialog = useRef(null);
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
    () => hl.highlight(body, { language: lang, ignoreIllegals: true }).value,
    [body, lang],
  );
  const notes = React.useMemo(
    () => (!code && preview ? renderNotes(body) : ""),
    [body, code, preview],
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
    presence();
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
  function importFile(e) {
    const file = e.target.files[0];
    if (!file) return;
    if (body && !confirm("Replace the shared pad with this file?")) return;
    file.text().then((text) => {
      const suffix = file.name.split(".").pop();
      const match = Object.keys(extensions).find(
        (k) => extensions[k] === suffix,
      );
      change(file.name.replace(/\.[^.]+$/, ""), "title");
      change(match || "markdown", "lang");
      change(match && match !== "markdown" ? "code" : "notes", "mode");
      change(text.replace(/\r\n?/g, "\n"));
    });
    e.target.value = "";
  }
  return (
    <main>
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
            status = "";
            setPanel("share");
          }}
        >
          <Share2 />
          Share
        </button>
      </header>
      <nav>
        <div className="switch">
          <button aria-pressed={!code} onClick={() => change("notes", "mode")}>
            <NotebookPen />
            Notes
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
          <FolderOpen />
          <input hidden type="file" onChange={importFile} />
        </label>
        <button
          onClick={() => download(lang)}
          aria-label="Download"
          title="Download"
        >
          <Download />
        </button>
      </nav>
      <section>
        <div className="pane">
          <h3>
            {labels[lang]}{" "}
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
                wrap="off"
                id="editor"
                aria-label="Pad editor"
                ref={editor}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                value={body}
                onScroll={scroll}
                onSelect={selection}
                placeholder={code ? "Start coding…" : "Write your notes here…"}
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
                    download(lang);
                  }
                }}
              />
            </div>
          </div>
        </div>
        {!code && preview && (
          <div className="pane">
            <h3>Preview</h3>
            {body ? (
              <article dangerouslySetInnerHTML={{ __html: notes }} />
            ) : (
              <article className="blank">
                <FileText />
                <b>Markdown preview</b>
                <p>Headings, lists and code will appear here as you type.</p>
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
              Saved in browser
            </>
          ) : (
            "Not saved · Download a copy"
          )}
        </span>
        <span>{users.size + 1} here</span>
        <span className="space" />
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
