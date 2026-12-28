import { unzipSync, zipSync, strFromU8, strToU8 } from "fflate";

export const divider = "\n\n---\n\n";
export const pages = (text) =>
  text.split(/\n[ \t]*---[ \t]*\n/).map((s) => s.trim());
const elements = (node, name) =>
  Array.from(node.getElementsByTagNameNS("*", name));
const parse = (bytes) => {
  if (!bytes) throw Error("Missing document content.");
  const xml = new DOMParser().parseFromString(
    strFromU8(bytes),
    "application/xml",
  );
  if (elements(xml, "parsererror").length) throw Error("Invalid Office XML.");
  return xml;
};
async function library(name, path) {
  if (window[name]) return window[name];
  await new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://cdn.jsdelivr.net/npm/" + path;
    script.onload = resolve;
    script.onerror = () =>
      reject(Error("This format requires an internet connection."));
    document.head.append(script);
  });
  return window[name];
}
// Legacy PowerPoint stores text records inside an OLE compound file.
async function legacy(bytes) {
  const CFB = await library("CFB", "cfb@1.2.2/dist/cfb.min.js");
  const stream = CFB.find(
    CFB.read(bytes, { type: "array" }),
    "PowerPoint Document",
  )?.content;
  if (!stream) throw Error("Please save this presentation as PPTX first.");
  const data = new Uint8Array(stream),
    view = new DataView(data.buffer);
  const slides = [],
    outline = [];
  function walk(start, end, depth, group, inList) {
    if (depth > 40) return;
    for (let i = start; i + 8 <= end;) {
      const type = view.getUint16(i + 2, true),
        n = view.getUint32(i + 4, true),
        next = i + 8 + n;
      if (next > end) break;
      if (type === 1006) {
        group = [];
        slides.push(group);
      }
      if (type === 1011 && inList) {
        group = [];
        outline.push(group);
      }
      if ((view.getUint16(i, true) & 15) === 15)
        walk(i + 8, next, depth + 1, group, inList || type === 4080);
      else if (group && (type === 4000 || type === 4008)) {
        const str = new TextDecoder(type === 4000 ? "utf-16le" : "windows-1252")
          .decode(data.subarray(i + 8, next))
          .replace(/[\r\v]/g, "\n")
          .trim();
        if (str) group.push(str);
      }
      i = next;
    }
  }
  walk(0, data.length, 0, null, false);
  const result = outline.some((x) => x.length) ? outline : slides;
  return result
    .map((a) => a.join("\n"))
    .filter(Boolean)
    .join(divider);
}
export async function readOffice(file, ext) {
  if (file.size > 25000000)
    throw Error("Choose an Office file smaller than 25 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (ext === "ppt") return legacy(bytes);
  let size = 0;
  const files = unzipSync(bytes, {
    filter: (entry) => {
      if (
        !/^(word\/document.xml|ppt\/(presentation.xml|_rels\/presentation.xml.rels|slides\/slide\d+.xml))$/.test(
          entry.name,
        )
      )
        return false;
      size += entry.originalSize;
      if (size > 16000000) throw Error("Too much document text to import.");
      return true;
    },
  });
  const paragraphs = (xml) =>
    elements(xml, "p")
      .map((p) =>
        elements(p, "t")
          .map((t) => t.textContent)
          .join(""),
      )
      .join("\n")
      .trim();
  if (ext === "docx") return paragraphs(parse(files["word/document.xml"]));
  const rels = elements(
    parse(files["ppt/_rels/presentation.xml.rels"]),
    "Relationship",
  );
  const targets = new Map(
    rels.map((r) => [
      r.getAttribute("Id"),
      new URL(
        r.getAttribute("Target"),
        "https://local.invalid/ppt/",
      ).pathname.slice(1),
    ]),
  );
  return elements(parse(files["ppt/presentation.xml"]), "sldId")
    .map((node) => {
      const key =
        node.getAttribute("r:id") ||
        Array.from(node.attributes).find(
          (a) => a.prefix && a.localName === "id",
        )?.value;
      const text = paragraphs(parse(files[targets.get(key)]));
      return text || "Untitled slide";
    })
    .join(divider);
}
export async function exportOffice(body, title, slides) {
  if (slides) {
    const Deck = await library(
      "PptxGenJS",
      "pptxgenjs@3.12.0/dist/pptxgen.bundle.js",
    );
    const deck = new Deck();
    deck.layout = "LAYOUT_WIDE";
    for (const page of pages(body)) {
      const slide = deck.addSlide();
      const [heading, ...rest] = page.split("\n");
      slide.background = { color: "F5F5FF" };
      slide.addText(heading, {
        x: 0.8,
        y: 0.6,
        w: 11.7,
        h: 1.3,
        fontSize: 34,
        bold: true,
        color: "332966",
        fit: "shrink",
      });
      slide.addText(rest.join("\n"), {
        x: 0.8,
        y: 2,
        w: 11.7,
        h: 4.8,
        fontSize: 22,
        color: "252639",
        valign: "top",
        fit: "shrink",
      });
    }
    return deck.writeFile({ fileName: title + ".pptx" });
  }
  const xml = new XMLSerializer();
  const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const doc = document.implementation.createDocument(ns, "w:document");
  const add = (parent, name) =>
    parent.appendChild(doc.createElementNS(ns, "w:" + name));
  const root = add(doc.documentElement, "body");
  for (const line of body.split("\n")) {
    const t = add(add(add(root, "p"), "r"), "t");
    t.setAttributeNS(
      "http://www.w3.org/XML/1998/namespace",
      "xml:space",
      "preserve",
    );
    t.textContent = line;
  }
  const data = zipSync({
    "[Content_Types].xml": strToU8(
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    ),
    "_rels/.rels": strToU8(
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    ),
    "word/document.xml": strToU8(xml.serializeToString(doc)),
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([data], {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    }),
  );
  a.download = title + ".docx";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
