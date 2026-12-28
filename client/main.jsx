import { javaSubmission } from "./compiler.js";
import { paginate, documentHTML, documentText } from "./pagination.js";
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
import { Workspace, sample } from "./workspace.js";
import { connect, token, roomURL } from "./peer.js";
import { marked } from "./vendor/marked/lib/marked.esm.js";
import clean from "./vendor/dompurify/dist/purify.es.mjs";
import hl from "./vendor/highlight.js/lib/core.js";
import javascript from "./vendor/highlight.js/lib/languages/javascript.js";
import typescript from "./vendor/highlight.js/lib/languages/typescript.js";
import c from "./vendor/highlight.js/lib/languages/c.js";
import java from "./vendor/highlight.js/lib/languages/java.js";
import cpp from "./vendor/highlight.js/lib/languages/cpp.js";
import python from "./vendor/highlight.js/lib/languages/python.js";
import json from "./vendor/highlight.js/lib/languages/json.js";
import markdown from "./vendor/highlight.js/lib/languages/markdown.js";
for (const [name, grammar] of Object.entries({
  javascript,
  typescript,
  c,
  java,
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
  c: "C",
  java: "Java",
  cpp: "C++",
  json: "JSON",
  markdown: "Markdown",
};
const extensions = {
  javascript: "js",
  typescript: "ts",
  c: "c",
  java: "java",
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
const doc = new Workspace(actor, historyLog);
if (
  !historyLog.length &&
  !live &&
  !mode &&
  !recent[id] &&
  !Object.keys(recent).length
) {
  doc.edit(sample.title, "title");
  doc.edit("yes", "rich");
  for (const [k, v] of Object.entries(sample))
    if (k !== "title") doc.edit(v, "", k);
}
let activeStudio = "Notes",
  me = "Guest " + actor.slice(0, 4),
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
  const el = document.activeElement?.matches("textarea[data-key]")
    ? document.activeElement
    : null;
  const part = doc.page(el?.dataset.key || "notes");
  const mark = part.ids[(el?.selectionStart || 0) - 1];
  const end = part.ids[(el?.selectionEnd || 0) - 1];
  if (doc.merge(data)) {
    if (document.activeElement === el && el)
      caret = [mark, end].map((key) =>
        key ? Math.max(0, part.ids.indexOf(key) + 1) : 0,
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
        studio: msg.studio,
      });
    refresh();
  },
  (message) => {
    status = message;
    refresh();
  },
);
function change(text, field, key) {
  const op = doc.edit(text, field, key);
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
    studio: activeStudio,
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
import { zipSync, strToU8 } from "fflate";
import {
  Box,
  Sun,
  Moon,
  PanelsTopLeft,
  Type,
  Square,
  Circle,
  MoveUpRight,
  Image as Picture,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  List,
  ListOrdered,
  Table,
  Link,
  PlusCircle,
  PlayCircle,
  Play,
  Terminal,
  Maximize2,
  Minimize2,
  Command,
  Contrast,
  Monitor,
  PanelTop,
  Trash2,
  ArrowRight,
  Settings2,
  Search,
  File,
  SquareTerminal,
  Braces,
} from "lucide-react";
if (live) transport.start();
function storePref(k, v) {
  try {
    localStorage.setItem("pym." + k, v);
  } catch {}
}
function pref(k, d) {
  try {
    return localStorage.getItem("pym." + k) || d;
  } catch {
    return d;
  }
}
const textHtml = (s) =>
  s
    .split("\n")
    .map(
      (line) =>
        "<p>" + line.replaceAll("&", "&amp;").replaceAll("<", "&lt;") + "</p>",
    )
    .join("");
clean.addHook("uponSanitizeAttribute", (_, d) => {
  if (d.attrName === "style")
    d.attrValue = d.attrValue
      .split(";")
      .filter(
        (rule) =>
          /^\s*(?:font-size|font-weight|font-family|font-style|text-decoration|text-align|background-color|color|line-height|width)\s*:\s*[-a-z0-9#% ,.()"]+$/i.test(
            rule,
          ) && !rule.toLowerCase().includes("url"),
      )
      .join(";");
  if (
    d.attrName === "src" &&
    !/^data:image\/(png|jpeg|webp|gif);base64,/i.test(d.attrValue)
  )
    d.keepAttr = false;
});
const safe = (html) =>
  clean.sanitize(html, {
    ALLOWED_TAGS:
      "div p br b i u s em strong del strike font a span blockquote pre code h1 h2 h3 h4 ul ol li table tr td th tbody thead img hr sub sup".split(
        " ",
      ),
    ALLOWED_ATTR: [
      "href",
      "src",
      "width",
      "face",
      "size",
      "color",
      "align",
      "style",
    ],
  });
function fileSave(data, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data]));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const langs = {
  py: "python",
  js: "javascript",
  ts: "typescript",
  c: "c",
  java: "java",
  cpp: "cpp",
  json: "json",
  md: "markdown",
};
const studioNames = ["Notes / DOCX", "Slides / PPTX", "Code Studio"];
const icons = [FileText, Monitor, Code2];
function Button({ icon: Icon, label, action, show = false, ...props }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={action}
      {...props}
    >
      {Icon && <Icon />}
      {show && label}
    </button>
  );
}
function App() {
  const [, tick] = useState(0);
  refresh = () => tick((n) => n + 1);
  const [theme, setTheme] = useState(pref("theme", "night")),
    [fx, setFx] = useState(pref("fx", "glass"));
  const [focus, setFocus] = useState(false),
    [studio, setStudio] = useState(0),
    [menu, setMenu] = useState(""),
    [query, setQuery] = useState("");
  const [code, setCode] = useState(""),
    [notice, setNotice] = useState(""),
    [zoom, setZoom] = useState(100),
    [line, setLine] = useState("1.5");
  const [stdin, setStdin] = useState(""),
    [output, setOutput] = useState(""),
    [running, busy] = useState(false),
    [terminal, setTerminal] = useState(true);
  const [slide, select] = useState(0),
    [file, setFile] = useState(""),
    [font, setFont] = useState("Arial"),
    [size, setSize] = useState(12);
  const paper = useRef(),
    input = useRef(),
    paint = useRef(),
    gutter = useRef(),
    upload = useRef(),
    dialog = useRef(),
    range = useRef(),
    worker = useRef(),
    drag = useRef();
  const names = [...doc.parts.keys(), doc.original]
    .filter((k) => k.startsWith("file:"))
    .map((k) => k.slice(5));
  const files = [...new Set([...names, file].filter(Boolean))];
  if (!files.length) files.push("main.py");
  const filename = file || files[0],
    key = "file:" + filename,
    source = doc.page(key).body;
  const lang = langs[filename.split(".").pop().toLowerCase()] || "plaintext";
  const remote = ["c", "cpp", "java"].includes(lang);
  const runnable = remote || ["python", "javascript"].includes(lang);
  React.useEffect(() => {
    setOutput("");
    return () => {
      worker.current?.terminate();
      worker.current = null;
      busy(false);
    };
  }, [filename]);
  const highlighted = React.useMemo(
    () =>
      lang === "plaintext"
        ? source.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
        : hl.highlight(source, { language: lang, ignoreIllegals: true }).value,
    [source, lang],
  );
  const deckText = doc.page("slides").body;
  const deck = deckText.split(divider);
  const index = Math.min(slide, deck.length - 1);
  const notes = doc.page("notes").body,
    title = doc.meta.title || "Untitled workspace";
  const rich = doc.meta.rich === "yes";
  const content = React.useMemo(
    () => safe(rich ? notes : marked.parse(notes)),
    [notes, rich],
  );
  const peers = [...users.values()];
  const [pageCount, setPageCount] = useState(1);
  const [fit, setFit] = useState(1);
  const [count, setCount] = useState(0);
  let layouts = {};
  try {
    layouts = JSON.parse(doc.meta.layouts || "{}") || {};
  } catch {}
  function at(i) {
    return layouts[i] || {};
  }
  function styleSlide(values, i = index) {
    change(
      JSON.stringify({ ...layouts, [i]: { ...at(i), ...values } }),
      "layouts",
    );
  }
  function updateSlides(values) {
    change(values.join(divider), "", "slides");
  }
  function go(i, full = false) {
    setStudio(i);
    setFocus(full);
    activeStudio = studioNames[i];
    setMenu("");
    presence();
  }
  function popup(m) {
    setMenu(m);
    setQuery("");
    setNotice("");
  }
  function share() {
    if (location.protocol === "file:")
      return setNotice("Open PymSpace on GitHub Pages for live sharing.");
    live = true;
    rememberLive();
    history.replaceState(null, "", "#" + id + "/live");
    transport.start();
    popup("Share");
  }
  function remember() {
    const s = getSelection();
    if (s.rangeCount && paper.current.contains(s.anchorNode))
      range.current = s.getRangeAt(0).cloneRange();
  }
  function syncPaper() {
    const html = safe(documentHTML(paper.current));
    if (doc.meta.rich !== "yes") change("yes", "rich");
    change(
      paper.current.innerText.trim() || paper.current.querySelector("img,table")
        ? html
        : "",
    );
    remember();
  }
  function format(cmd, value) {
    paper.current.focus();
    if (range.current && paper.current.contains(range.current.startContainer)) {
      const s = getSelection();
      s.removeAllRanges();
      s.addRange(range.current);
    }
    document.execCommand(cmd, false, value);
    syncPaper();
  }
  function point(n) {
    setSize(n);
    format("fontSize", "7");
    paper.current.querySelectorAll('font[size="7"]').forEach((el) => {
      el.removeAttribute("size");
      el.style.fontSize = n + "pt";
    });
    syncPaper();
  }
  function insertSlide(text = "New slide", pos = deck.length) {
    const copy = deck.slice();
    copy.splice(pos, 0, text);
    updateSlides(copy);
    const next = {};
    copy.forEach(
      (_, i) => (next[i] = i === pos ? {} : at(i > pos ? i - 1 : i)),
    );
    change(JSON.stringify(next), "layouts");
    select(pos);
    go(1, focus);
  }
  function modifySlide(value, i = index) {
    const copy = deck.slice();
    copy[i] = value;
    updateSlides(copy);
  }
  function rearrange(from, to) {
    const items = deck.map((text, i) => ({ text, style: at(i) }));
    const [moved] = items.splice(from, 1);
    if (to >= 0) items.splice(to, 0, moved);
    updateSlides(items.map((x) => x.text));
    change(JSON.stringify(items.map((x) => x.style)), "layouts");
    select(Math.max(0, to));
  }
  function exportAs(type) {
    setMenu("");
    const base = title.replace(/[^\w .-]/g, "_");
    if (type === "PDF") {
      window.print();
      return;
    }
    if (type === "Source ZIP")
      return fileSave(
        zipSync(
          Object.fromEntries(
            files.map((n) => [
              n.replace(/[^\w.-]/g, "_"),
              strToU8(doc.page("file:" + n).body),
            ]),
          ),
        ),
        base + ".zip",
      );
    if (type === "Source") return fileSave(source, filename);
    if (type === "Markdown")
      return fileSave(rich ? documentText(paper.current) : notes, base + ".md");
    exportOffice(
      type === "PPTX" ? deckText : documentText(paper.current),
      base,
      type === "PPTX",
    ).catch((e) => setNotice(e.message));
  }
  async function loadFile(f) {
    if (!f) return;
    const ext = f.name.split(".").pop().toLowerCase();
    try {
      if (f.size > 25000000)
        throw Error("Please choose a file smaller than 25 MB.");
      if (f.type.startsWith("image/")) {
        if (f.size > 600000)
          throw Error("Choose an image under 600 KB for browser storage.");
        const reader = new FileReader();
        reader.onload = () => format("insertImage", reader.result);
        reader.readAsDataURL(f);
        return;
      }
      const office = ["docx", "pptx", "ppt"].includes(ext);
      const target =
        ext === "ppt" || ext === "pptx"
          ? "slides"
          : ext === "docx" || ext === "md" || ext === "txt"
            ? "notes"
            : "file:" + f.name;
      const text = office ? await readOffice(f, ext) : await f.text();
      if (text.length > 120000 || text.includes("\0") || !text.trim())
        throw Error("Choose a readable file with up to 120,000 characters.");
      if (
        doc.page(target).body &&
        !confirm("Replace the current " + target + " content for everyone?")
      )
        return;
      if (target === "notes") {
        change(ext === "docx" ? "yes" : "no", "rich");
        go(0);
      } else if (target === "slides") {
        select(0);
        change("{}", "layouts");
        go(1);
      } else {
        setFile(f.name);
        go(2);
      }
      change(ext === "docx" ? textHtml(text) : text, "", target);
      if (office)
        setNotice(
          "Imported editable text. Original artwork and layout are excluded.",
        );
    } catch (e) {
      setNotice(e.message);
    }
  }
  function demo() {
    const next = token(),
      demo = new Workspace(actor, []);
    demo.edit(sample.title, "title");
    demo.edit("yes", "rich");
    for (const [k, v] of Object.entries(sample))
      if (k !== "title") demo.edit(v, "", k);
    try {
      localStorage.setItem(prefix + next, JSON.stringify(demo.history()));
      location.hash = next;
    } catch {
      setNotice("Storage full");
    }
  }
  function newFile() {
    const n = prompt("Source filename", "script.js")?.trim();
    if (n && /^[\w.-]{1,90}$/.test(n)) {
      setFile(n);
      go(2, focus);
    }
  }
  async function compileOnline() {
    if (!source.trim()) {
      setNotice("Add source code before compiling.");
      return;
    }
    if (
      !confirm(
        "Send " +
          filename +
          " and standard input to Wandbox (wandbox.org) for compilation? Only continue if the code and input are safe to share.",
      )
    )
      return;
    const controller = new AbortController();
    const job = { terminate: () => controller.abort() };
    worker.current = job;
    const timeout = setTimeout(() => controller.abort(), 60000);
    busy(true);
    setTerminal(true);
    setOutput("Finding a " + labels[lang] + " compiler…");
    try {
      const endpoint = "https://wandbox.org/api/";
      const request = async (path, options = {}) => {
        const response = await fetch(endpoint + path, {
          ...options,
          signal: controller.signal,
          credentials: "omit",
        });
        if (!response.ok)
          throw Error("Compiler service returned HTTP " + response.status);
        return response.json();
      };
      const list = await request("list.json", { cache: "force-cache" });
      const candidates = list.filter(
        (item) => item.language?.toLowerCase() === labels[lang].toLowerCase(),
      );
      const compiler =
        candidates.find(
          (item) => !/(head|trunk|experimental)/i.test(item.name),
        ) || candidates[0];
      if (!compiler) throw Error("No " + labels[lang] + " compiler available.");
      setOutput("Compiling with " + compiler.name + "…");
      const result = await request("compile.json", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          compiler: compiler.name,
          code: lang === "java" ? javaSubmission(source) : source,
          stdin,
          save: false,
        }),
      });
      if (worker.current === job)
        setOutput(
          [
            compiler.name,
            result.compiler_message || result.compiler_output,
            result.compiler_message ? null : result.compiler_error,
            result.program_message || result.program_output,
            result.program_message ? null : result.program_error,
            result.signal,
            result.status != null ? "Exit code " + result.status : result.error,
          ]
            .filter(Boolean)
            .join("\n")
            .slice(0, 100000),
        );
    } catch (error) {
      if (worker.current === job)
        setOutput(
          controller.signal.aborted
            ? "Compilation timed out."
            : "Wandbox unavailable. " +
                error.message +
                " — you can still export your source.",
        );
    } finally {
      clearTimeout(timeout);
      if (worker.current === job) {
        busy(false);
        worker.current = null;
      }
    }
  }
  function run() {
    if (running) {
      worker.current?.terminate();
      worker.current = null;
      busy(false);
      setOutput("Stopped");
      return;
    }
    if (remote) return compileOnline();
    if (!runnable) {
      setNotice("Select C, C++, Java, Python or JavaScript to run.");
      return;
    }
    setTerminal(true);
    busy(true);
    setOutput(lang === "python" ? "Loading Python…" : "Running…");
    const w = isolatedRunner();
    worker.current = w;
    let timer = setTimeout(() => finish("Execution timed out"), 30000);
    function finish(s) {
      clearTimeout(timer);
      w.terminate();
      if (worker.current === w) {
        worker.current = null;
        busy(false);
        setOutput(s);
      }
    }
    w.onerror = (e) => finish(e.message || "Runtime unavailable");
    w.onmessage = (e) => {
      if (typeof e.data === "string") finish(e.data);
    };
    w.postMessage({ source, lang, stdin });
  }
  useLayoutEffect(() => {
    const el = paper.current;
    if (
      safe(documentHTML(el)) !== content &&
      !(content === "" && el.innerHTML === "<br>")
    ) {
      const sel = getSelection(),
        current = sel.rangeCount && el.contains(sel.anchorNode);
      let offset = 0;
      if (current) {
        const r = document.createRange();
        r.selectNodeContents(el);
        r.setEnd(sel.anchorNode, sel.anchorOffset);
        offset = r.toString().length;
      }
      el.innerHTML = content;
      range.current = null;
      if (current) {
        const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let node;
        while ((node = walk.nextNode())) {
          if (offset <= node.length) {
            sel.collapse(node, offset);
            break;
          }
          offset -= node.length;
        }
      }
    }
    setCount(el.textContent.trim().split(/\s+/).filter(Boolean).length);
    if (caret) {
      const a = document.activeElement;
      if (a?.dataset?.key) a.setSelectionRange(...caret);
      caret = null;
    }
    if (menu && menu !== "Export" && !dialog.current.open)
      dialog.current.showModal();
    if (!menu || menu === "Export") dialog.current.close();
  });
  useLayoutEffect(() => {
    const el = paper.current,
      desk = el.parentElement.parentElement;
    const resize = () => {
      if (desk.clientWidth)
        setFit(Math.min(1, (desk.clientWidth - 40) / ((210 * 96) / 25.4)));
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(desk);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const el = paper.current;
    const layout = () => setPageCount(paginate(el));
    const frame = requestAnimationFrame(layout);
    el.addEventListener("load", layout, true);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("load", layout, true);
    };
  }, [content, line, zoom, fit, studio, focus]);
  React.useEffect(() => {
    function keys(e) {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        popup("Commands");
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault();
        exportAs(["DOCX", "PPTX", "Source"][studio]);
      }
      if (e.key === "Escape") {
        if (menu) setMenu("");
        else setFocus(false);
      }
      if (menu === "Present" && e.key.startsWith("Arrow"))
        select(
          Math.max(
            0,
            Math.min(
              deck.length - 1,
              index + (["ArrowRight", "ArrowDown"].includes(e.key) ? 1 : -1),
            ),
          ),
        );
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });

  const commands = [
    ...studioNames.map((name, i) => [name, () => go(i, true)]),
    ["Run current file", run],
    ["Add slide", () => insertSlide()],
    ["Toggle effects", toggleFX],
    ["Insert table", table],
    ...deck.map((s, i) => [
      "Slide " + (i + 1) + " · " + s.split("\n")[0],
      () => {
        select(i);
        go(1, true);
      },
    ]),
    ...files.map((n) => [
      n,
      () => {
        setFile(n);
        go(2, true);
      },
    ]),
  ];
  function toggleFX() {
    const v = fx === "glass" ? "flat" : "glass";
    setFx(v);
    storePref("fx", v);
  }
  function table() {
    format(
      "insertHTML",
      "<table><tbody><tr><th>Column 1</th><th>Column 2</th><th>Column 3</th></tr><tr><td>Text</td><td>Text</td><td>Text</td></tr></tbody></table><p><br></p>",
    );
  }
  function slideCard(i) {
    const [heading, ...lines] = deck[i].split("\n"),
      body = lines.join("\n"),
      style = at(i);
    return (
      <div
        className={
          "card " + (style.layout || "") + " " + (!body ? "cover" : "")
        }
        style={{ backgroundColor: style.bg }}
      >
        <strong>{heading || "Untitled slide"}</strong>
        {body.includes(" → ") ? (
          <div className="flow">
            {body.split(" → ").map((s, j) => (
              <span key={j}>{s}</span>
            ))}
          </div>
        ) : heading.includes("Latency Graph") && /^[\d, ]+$/.test(body) ? (
          <svg viewBox="0 0 240 80">
            <polyline
              points={body
                .split(",")
                .map(
                  (v, j, a) =>
                    (j * 230) / (a.length - 1) + "," + (76 - Number(v) * 3),
                )
                .join(" ")}
              stroke="#407ff5"
              fill="none"
              strokeWidth="2"
            />
          </svg>
        ) : body ? (
          <div className={body.includes("class ") ? "snippet" : ""}>{body}</div>
        ) : (
          <hr />
        )}
      </div>
    );
  }
  const currentName = studioNames[studio];
  const active = (n) => (studio === n ? "active" : "");
  function item(n, Icon, title) {
    return (
      <button
        className={active(n)}
        onClick={() => go(n, studio !== n || !focus)}
      >
        <Icon />
        {title}
      </button>
    );
  }
  const ribbon = (Icon, label, action) => (
    <Button key={label} icon={Icon} label={label} show action={action} />
  );
  const header = (n, name) => (
    <div
      className="cap"
      onClick={(e) => {
        if (focus && !e.target.closest("button")) go(n, true);
      }}
    >
      {name}
      <Button
        icon={focus ? Minimize2 : Maximize2}
        label={focus ? "Show all studios" : "Focus studio"}
        action={() => go(n, !focus)}
      />
    </div>
  );
  return (
    <main
      className={theme + " " + fx + " s" + studio + (focus ? " focus" : "")}
      onPointerMove={(e) => {
        if (fx === "glass")
          e.currentTarget.style.setProperty("--x", e.clientX + "px");
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        loadFile(e.dataTransfer.files[0]);
      }}
      onClick={(e) => {
        if (menu === "Export" && !e.target.closest(".exports")) setMenu("");
      }}
    >
      <div className="aurora" />
      <div className="shell">
        <header>
          <button
            className="brand"
            title="My workspaces"
            onClick={() => popup("Workspaces")}
          >
            <b>
              <Box />
            </b>
            PymSpace
          </button>
          <div className="identity">
            <input
              aria-label="Workspace title"
              placeholder="Untitled workspace"
              value={doc.meta.title || ""}
              maxLength={90}
              onChange={(e) => change(e.target.value, "title")}
            />
            <div className="meta">
              <i className={!saved ? "warn" : ""} />
              {!saved
                ? "Storage full"
                : timer
                  ? "Saving…"
                  : live
                    ? status || "Connecting…"
                    : "Saved locally"}{" "}
              · {peers.length + 1} here
              <button
                className="avatars"
                title="People and display name"
                onClick={() => popup("People")}
              >
                {[me, ...peers.map((p) => p.name)].slice(0, 4).map((n, i) => (
                  <em key={i} style={{ "--h": 220 + i * 62 }}>
                    {n.slice(0, 1).toUpperCase()}
                  </em>
                ))}
              </button>
            </div>
          </div>
          <div className="switch">
            {studioNames.map((name, i) => (
              <React.Fragment key={name}>
                {item(i, icons[i], name)}
              </React.Fragment>
            ))}
          </div>
          <div className="actions">
            <Button
              icon={theme === "night" ? Sun : Moon}
              label="Toggle light or dark theme"
              action={() => {
                const t = theme === "night" ? "day" : "night";
                setTheme(t);
                storePref("theme", t);
              }}
            />
            <Button
              icon={Contrast}
              label="Low FX / high clarity"
              aria-pressed={fx === "flat"}
              action={toggleFX}
            />
            <Button
              icon={Command}
              label="Commands (Ctrl K)"
              action={() => popup("Commands")}
            />
            <input
              ref={upload}
              hidden
              type="file"
              accept=".docx,.pptx,.ppt,.txt,.md,.js,.c,.java,.cpp,.ts,.py,.json,image/*"
              onChange={(e) => {
                loadFile(e.target.files[0]);
                e.target.value = "";
              }}
            />
            {ribbon(File, "Upload File", () => upload.current.click())}
            {ribbon(Share2, "Share", share)}
            <div className="exports">
              <button
                onClick={() => setMenu(menu === "Export" ? "" : "Export")}
              >
                <Download />
                Export
                <ChevronDown />
              </button>
              {menu === "Export" && (
                <div className="drop">
                  {[
                    "DOCX",
                    "PDF",
                    "PPTX",
                    "Source ZIP",
                    "Markdown",
                    "Source",
                  ].map((t) => (
                    <button key={t} onClick={() => exportAs(t)}>
                      Export {t === "Source ZIP" ? "" : "as "}
                      {t}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </header>
        <div className="caption">
          Office &amp; coding formatting ribbon{" "}
          <span>
            {notice && (
              <button onClick={() => setNotice("")}>
                {notice} <X />
              </button>
            )}
          </span>
        </div>
        <nav
          onMouseDown={(e) => {
            if (e.target.closest("button")) e.preventDefault();
          }}
        >
          <div className="group fonts">
            <select
              aria-label="Font"
              value={font}
              onChange={(e) => {
                setFont(e.target.value);
                format("fontName", e.target.value);
              }}
            >
              {[
                "Arial",
                "Georgia",
                "Times New Roman",
                "Verdana",
                "Courier New",
                "Trebuchet MS",
                "Garamond",
                "Tahoma",
              ].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
            <input
              type="number"
              title="Font size in points"
              value={size}
              min="6"
              max="144"
              onChange={(e) => setSize(e.target.value)}
              onBlur={() => point(Math.max(6, Math.min(144, +size)))}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.target.blur();
              }}
            />
            pt
          </div>
          <div className="group">
            {[
              [Bold, "bold"],
              [Italic, "italic"],
              [Underline, "underline"],
              [Strikethrough, "strikeThrough"],
            ].map(([Icon, c]) => (
              <Button key={c} icon={Icon} label={c} action={() => format(c)} />
            ))}
            <label>
              A
              <input
                aria-label="Text color"
                type="color"
                onChange={(e) => format("foreColor", e.target.value)}
              />
            </label>
            <label>
              ab
              <input
                type="color"
                aria-label="Highlight"
                defaultValue="#ffe75a"
                onChange={(e) => format("hiliteColor", e.target.value)}
              />
            </label>
          </div>
          <div className="group">
            {[
              [AlignLeft, "Left"],
              [AlignCenter, "Center"],
              [AlignRight, "Right"],
              [AlignJustify, "Full"],
            ].map(([Icon, c]) => (
              <Button
                key={c}
                icon={Icon}
                label={"Align " + c}
                action={() => format("justify" + c)}
              />
            ))}
          </div>
          <div className="group">
            <select
              aria-label="Line spacing"
              value={line}
              onChange={(e) => setLine(e.target.value)}
            >
              {["1", "1.15", "1.5", "2"].map((n) => (
                <option value={n} key={n}>
                  {n}×
                </option>
              ))}
            </select>
            <Button
              icon={List}
              label="Bullets"
              action={() => format("insertUnorderedList")}
            />
            <Button
              icon={ListOrdered}
              label="Numbering"
              action={() => format("insertOrderedList")}
            />
          </div>
          <div className="group tools">
            {ribbon(Table, "Table", table)}
            {ribbon(Picture, "Image", () => upload.current.click())}
            {ribbon(Link, "Link", () => {
              const url = prompt("HTTPS link");
              if (/^https?:\/\//i.test(url)) format("createLink", url);
            })}
          </div>
          <div className="group tools">
            {ribbon(PlusCircle, "New Slide", () => insertSlide())}
            {ribbon(PanelTop, "Slide Layout", () => popup("Slide layout"))}
            {ribbon(PlayCircle, "Present", () => popup("Present"))}
          </div>
          <div className="group run">
            <select
              aria-label="Programming language"
              value={lang}
              onChange={(e) => {
                const n =
                  files.find(
                    (f) =>
                      langs[f.split(".").pop().toLowerCase()] ===
                      e.target.value,
                  ) ||
                  (e.target.value === "java"
                    ? "Main.java"
                    : "main." + extensions[e.target.value]);
                const starter = {
                  c: '#include <stdio.h>\n\nint main(void) {\n    printf("Hello, PymSpace!\\n");\n    return 0;\n}\n',
                  java: 'public class Main {\n    public static void main(String[] args) {\n        System.out.println("Hello, PymSpace!");\n    }\n}\n',
                };
                if (!files.includes(n) && starter[e.target.value])
                  change(starter[e.target.value], "", "file:" + n);
                setFile(n);
                go(2, focus);
              }}
            >
              {Object.entries(labels).map(([v, n]) => (
                <option key={v} value={v}>
                  {n}
                  {v === "python" ? " 3" : ""}
                </option>
              ))}
            </select>
            <button className="green" disabled={!runnable} onClick={run}>
              <Play />
              {running ? "Stop" : remote ? "Run online" : "Run code"}
            </button>
          </div>
        </nav>
        <section>
          <aside
            className="pane slides"
            onPointerDown={() => {
              setStudio(1);
              activeStudio = "Slides";
            }}
          >
            {header(1, "Slides / PPTX Studio")}
            <div className="bar">
              <Monitor />
              Slides Deck <span className="space" />
              <button className="blue" onClick={() => insertSlide()}>
                <Plus />
                Add Slide
              </button>
            </div>
            <div className="tools shapes">
              {[
                [Type, "Text Box", "Text"],
                [Square, "Rectangle", "▭"],
                [Circle, "Circle", "◯"],
                [MoveUpRight, "Arrow", "→"],
              ].map(([I, n, s]) =>
                ribbon(I, n, () => modifySlide(deck[index] + "\n" + s)),
              )}
              {ribbon(Picture, "Slide BG", () => popup("Slide layout"))}
            </div>
            <div className="film">
              {deck.map((s, i) => (
                <button
                  className={i === index ? "chosen" : ""}
                  key={i}
                  draggable
                  onDragStart={() => (drag.current = i)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    if (drag.current !== null) {
                      rearrange(drag.current, i);
                      drag.current = null;
                    }
                  }}
                  onClick={() => select(i)}
                  onDoubleClick={() => go(1, true)}
                >
                  {i + 1}
                  {slideCard(i)}
                </button>
              ))}
            </div>
            <div className="slideEdit">
              {focus && slideCard(index)}
              <textarea
                data-key="slides"
                aria-label="Slide text"
                value={deck[index]}
                onChange={(e) => modifySlide(e.target.value)}
              />
              <div>
                {ribbon(Copy, "Duplicate", () =>
                  insertSlide(deck[index], index + 1),
                )}
                <Button
                  icon={Trash2}
                  label="Delete slide"
                  action={() => rearrange(index, -1)}
                />
              </div>
            </div>
          </aside>
          <div
            className="pane notes"
            onPointerDown={() => {
              setStudio(0);
              activeStudio = "Notes";
            }}
          >
            {header(0, "Notes & DOCX Editor")}
            <div className="bar">
              <FileText />
              Notes &amp; DOCX Editor
              <span className="space" />
              <input
                aria-label="Page zoom"
                type="range"
                min="50"
                max="200"
                value={zoom}
                onChange={(e) => setZoom(+e.target.value)}
              />
              {pageCount} {pageCount === 1 ? "page" : "pages"} · {zoom}%
            </div>
            <div className="ruler">
              {Array.from({ length: 16 }, (_, i) => (
                <span key={i}>{i + 1}</span>
              ))}
            </div>
            <div className="desk">
              <div className="page" style={{ zoom: (fit * zoom) / 100 }}>
                <div
                  className="paper"
                  role="textbox"
                  aria-label="Document editor"
                  aria-multiline="true"
                  contentEditable
                  suppressContentEditableWarning
                  ref={paper}
                  style={{ lineHeight: line }}
                  onMouseUp={remember}
                  onKeyUp={remember}
                  onInput={syncPaper}
                  onPaste={(e) => {
                    e.preventDefault();
                    format("insertText", e.clipboardData.getData("text/plain"));
                  }}
                />
                {Array.from({ length: pageCount }, (_, i) => (
                  <footer
                    key={i}
                    contentEditable={false}
                    style={{
                      top: "calc(" + (297 * i + 285) + "mm + " + 24 * i + "px)",
                    }}
                  >
                    Page {i + 1} of {pageCount} · {count} words
                  </footer>
                ))}
              </div>
            </div>
            <div className="dock">
              {ribbon(FileText, "Transform to DOCX", () => exportAs("DOCX"))}
              {ribbon(FileDown, "Export to PDF", () => exportAs("PDF"))}
            </div>
          </div>
          <div
            className="pane code"
            onPointerDown={() => {
              setStudio(2);
              activeStudio = "Code";
            }}
          >
            {header(2, "Code Studio & Compiler")}
            <div className="bar">
              <Code2 />
              Code Studio ({labels[lang]}
              {lang === "python" ? " 3" : ""})<span className="space" />
              <Button
                icon={FileText}
                label="Send code to notes"
                action={() =>
                  format("insertHTML", "<pre>" + textHtml(source) + "</pre>")
                }
              />
              <Button
                icon={Presentation}
                label="Send to slide"
                action={() => insertSlide(filename + "\n" + source)}
              />
            </div>
            <div className="tabs">
              {files.map((n) => (
                <button
                  key={n}
                  className={filename === n ? "selected" : ""}
                  onClick={() => setFile(n)}
                >
                  {n}
                </button>
              ))}
              <Button icon={Plus} label="New file" action={newFile} />
            </div>
            <div className="editor">
              <pre className="numbers" ref={gutter}>
                {source
                  .split("\n")
                  .map((_, i) => i + 1)
                  .join("\n")}
              </pre>
              <div className="edit">
                <pre
                  ref={paint}
                  dangerouslySetInnerHTML={{ __html: highlighted + "\n" }}
                />
                <textarea
                  ref={input}
                  aria-label="Source code"
                  data-key={key}
                  spellCheck={false}
                  wrap="off"
                  value={source}
                  onScroll={(e) => {
                    paint.current.scrollTop = gutter.current.scrollTop =
                      e.target.scrollTop;
                    paint.current.scrollLeft = e.target.scrollLeft;
                  }}
                  onChange={(e) => change(e.target.value, "", key)}
                  onKeyDown={(e) => {
                    if (e.key === "Tab" && !e.shiftKey) {
                      e.preventDefault();
                      e.target.setRangeText(
                        "  ",
                        e.target.selectionStart,
                        e.target.selectionEnd,
                        "end",
                      );
                      change(e.target.value, "", key);
                    }
                  }}
                />
              </div>
            </div>
            <button
              className="bar console"
              onClick={() => setTerminal(!terminal)}
            >
              <SquareTerminal />
              Terminal &amp; Compiler Output
              <span className="space" />
              <ChevronDown />
            </button>
            {terminal && (
              <div className="terminal">
                <label>
                  Stdin:
                  <input
                    value={stdin}
                    onChange={(e) => setStdin(e.target.value)}
                    placeholder="Standard input"
                  />
                </label>
                <pre>
                  <span>$ {filename}</span>
                  {"\n"}
                  {output ||
                    (remote
                      ? "Run online uses Wandbox with your permission."
                      : ["javascript", "python"].includes(lang)
                        ? "Ready to run in your browser."
                        : "Editing only · select C, C++, Java, Python or JavaScript to run.")}
                </pre>
              </div>
            )}
          </div>
        </section>

        <dialog
          ref={dialog}
          className={menu === "Present" ? "present" : ""}
          onCancel={() => setMenu("")}
        >
          <Button
            className="close"
            icon={X}
            label="Close"
            action={() => setMenu("")}
          />
          {menu !== "Present" && <h2>{menu}</h2>}
          {menu === "Present" && (
            <>
              <div onClick={() => select((index + 1) % deck.length)}>
                {slideCard(index)}
              </div>
              <div className="row">
                <button onClick={() => select(Math.max(0, index - 1))}>
                  Previous
                </button>
                {index + 1} / {deck.length}
                <button onClick={() => select((index + 1) % deck.length)}>
                  Next
                </button>
              </div>
            </>
          )}
          {menu === "Slide layout" && (
            <>
              <div className="row">
                {["Standard", "Split", "Centered"].map((l) => (
                  <button key={l} onClick={() => styleSlide({ layout: l })}>
                    {l}
                  </button>
                ))}
              </div>
              <label>
                Background{" "}
                <input
                  type="color"
                  value={at(index).bg || "#ffffff"}
                  onChange={(e) => styleSlide({ bg: e.target.value })}
                />
              </label>
              {slideCard(index)}
            </>
          )}
          {menu === "Commands" && (
            <>
              <input
                placeholder="Search commands, files or slides"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {commands
                .filter(([n]) => n.toLowerCase().includes(query.toLowerCase()))
                .map(([n, a], i) => (
                  <button
                    className="entry"
                    key={i}
                    onClick={() => {
                      setMenu("");
                      a();
                    }}
                  >
                    {n}
                  </button>
                ))}
            </>
          )}
          {menu === "People" && (
            <>
              <label>
                Your name
                <input
                  defaultValue={me}
                  maxLength={24}
                  onChange={(e) => {
                    me = e.target.value.trim() || "Guest";
                    try {
                      localStorage.setItem("folio.name", me);
                    } catch {}
                    presence();
                    refresh();
                  }}
                />
              </label>
              {peers.map((p, i) => (
                <p key={i}>
                  {p.name} · {p.studio || "Workspace"}
                </p>
              ))}
            </>
          )}
          {menu === "Share" && (
            <>
              <p>
                Anyone with the code or link can edit and receive the full
                history, including deleted text. Keep this workspace open until
                others connect.
              </p>
              <button className="entry mono" onClick={() => copyText(id)}>
                <Copy />
                {id.match(/.{4}/g).join("-").toUpperCase()}
              </button>
              <input
                value={roomURL(id) + "/live"}
                readOnly
                onFocus={(e) => e.target.select()}
              />
              <button
                className="blue entry"
                onClick={() => copyText(roomURL(id) + "/live")}
              >
                <Copy />
                Copy shared link
              </button>
              <p>
                {status} {notice}
              </p>
            </>
          )}
          {(menu === "Share" || menu === "Workspaces") && (
            <>
              <h3>Join with code</h3>
              <div className="row">
                <input
                  value={code}
                  onChange={(e) =>
                    setCode(e.target.value.replace(/[\s-]/g, "").toUpperCase())
                  }
                  placeholder="Paste a workspace code"
                />
                <button
                  disabled={!/^[A-F0-9]{24}$/.test(code)}
                  onClick={() => {
                    location.hash = code.toLowerCase() + "/live";
                    setMenu("");
                  }}
                >
                  Join
                  <ArrowRight />
                </button>
              </div>
            </>
          )}
          {menu === "Workspaces" && (
            <>
              <a className="entry blue" href={"#" + token()}>
                <Plus />
                New workspace
              </a>
              <button className="entry" onClick={demo}>
                <Layers />
                Open example workspace
              </button>
              {Object.entries(recent)
                .sort((a, b) => b[1].time - a[1].time)
                .map(([k, r]) => (
                  <a
                    className="entry"
                    key={k}
                    href={"#" + k}
                    onClick={() => setMenu("")}
                  >
                    <FileText />
                    {r.title}
                  </a>
                ))}
            </>
          )}
        </dialog>
      </div>
    </main>
  );
  async function copyText(value) {
    try {
      await navigator.clipboard.writeText(value);
      setNotice("Copied");
    } catch {
      setNotice("Select and copy manually.");
    }
  }
}
function isolatedRunner() {
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.sandbox = "allow-scripts";
  const channel = new MessageChannel();
  const wrapper = {
    terminate() {
      channel.port1.close();
      frame.remove();
    },
    postMessage(payload) {
      channel.port1.postMessage(payload);
    },
  };
  channel.port1.onmessage = (e) => wrapper.onmessage(e);
  frame.onload = () =>
    frame.contentWindow.postMessage("start", "*", [channel.port2]);
  frame.srcdoc = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob: https://cdn.jsdelivr.net; worker-src blob:; connect-src https://cdn.jsdelivr.net"><script>
 onmessage=e=>{
 const port=e.ports[0]
 if(!port)return
 try{
 const w=new Worker(URL.createObjectURL(new Blob([${JSON.stringify("(" + runner.toString() + ")()")}],{type:'application/javascript'})))
 w.onmessage=e=>port.postMessage(e.data)
 w.onerror=e=>port.postMessage(e.message||"Runtime unavailable")
 port.onmessage=e=>w.postMessage(e.data)
 }catch(err){port.postMessage(String(err))}
 }
 </script>`;
  document.body.append(frame);
  return wrapper;
}
async function runner() {
  self.onmessage = async ({ data: { source, lang, stdin } }) => {
    const values = stdin.split("\n"),
      lines = [];
    const log = (...args) => lines.push(args.join(" "));
    try {
      if (lang === "python") {
        importScripts(
          "https://cdn.jsdelivr.net/pyodide/v0.27.7/full/pyodide.js",
        );
        const py = await self.loadPyodide({
          stdin: () => values.shift(),
          stdout: log,
          stderr: log,
        });
        await py.runPythonAsync(source);
      } else {
        const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
        await new AsyncFunction("console", "stdin", "prompt", source)(
          { log, warn: log, error: log },
          stdin,
          () => values.shift(),
        );
      }
      log("[Finished]");
    } catch (error) {
      log(String(error));
    }
    self.postMessage(lines.join("\n").slice(0, 100000));
  };
}
createRoot(document.getElementById("root")).render(<App />);
