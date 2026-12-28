// Page gaps are local layout marks, never shared or exported.
const marker = "[data-sheet-gap]";
function cleanCopy(el) {
  const copy = el.cloneNode(true);
  copy.querySelectorAll(marker).forEach((n) => n.remove());
  return copy;
}
export function documentHTML(el) {
  return el.querySelector(marker) ? cleanCopy(el).innerHTML : el.innerHTML;
}
export function documentText(el) {
  const copy = cleanCopy(el);
  copy.removeAttribute("contenteditable");
  copy.style.cssText = "position:fixed;left:-10000px;top:0;width:174mm";
  document.body.append(copy);
  const text = copy.innerText;
  copy.remove();
  return text;
}
export function paginate(root) {
  const page = root.parentElement;
  if (!page.offsetWidth) return 1;
  const mm = 96 / 25.4;
  const scale = page.getBoundingClientRect().width / (210 * mm);
  const origin = root.getBoundingClientRect().top;
  const usable = 261 * mm,
    step = 297 * mm + 24;
  const y = (r) => (r.top - origin) / scale;
  const bottom = (r) => (r.bottom - origin) / scale;
  const selection = getSelection();
  const follow = selection.isCollapsed && root.contains(selection.anchorNode);
  root.querySelectorAll(marker).forEach((n) => n.remove());
  root.normalize();
  let index = 0;
  function gap(node, offset, top) {
    const spacer = document.createElement(
      node.nodeName === "TR" ? "tr" : "span",
    );
    spacer.dataset.sheetGap = "";
    spacer.contentEditable = "false";
    spacer.setAttribute("aria-hidden", "true");
    spacer.style.height = Math.max(0, ++index * step - top) + "px";
    if (offset === 0) node.before(spacer);
    else node.splitText(offset).before(spacer);
    return spacer.nextSibling;
  }
  function flow(node) {
    let limit = index * step + usable;
    if (node.nodeType === 3) {
      const r = document.createRange();
      while (node?.length) {
        r.selectNodeContents(node);
        const rects = r.getClientRects();
        if (!rects.length || bottom(rects[rects.length - 1]) <= limit + 0.5)
          return;
        let lo = 0,
          hi = node.length;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          r.setStart(node, mid);
          r.setEnd(node, mid + 1);
          if (bottom(r.getBoundingClientRect()) > limit + 0.5) hi = mid;
          else lo = mid + 1;
        }
        if (lo === node.length) return;
        r.setStart(node, lo);
        r.setEnd(node, lo + 1);
        const top = y(r.getBoundingClientRect());
        if (top < index * step + 1) return;
        node = gap(node, lo, top);
        limit = index * step + usable;
      }
      return;
    }
    if (node.nodeType !== 1) return;
    const rect = node.getBoundingClientRect();
    if (bottom(rect) <= limit + 0.5) return;
    if (node.matches("table") && rect.height / scale > usable) {
      for (const row of Array.from(node.rows)) flow(row);
      return;
    }
    if (
      node.matches("br,img,hr,table,tr,h1,h2,h3,h4") ||
      (!node.textContent && !node.querySelector("img,table"))
    ) {
      gap(node, 0, y(rect));
      return;
    }
    for (const child of Array.from(node.childNodes)) flow(child);
  }
  for (const node of Array.from(root.childNodes)) flow(node);
  page.style.height = index * step + 297 * mm + "px";
  if (follow && selection.rangeCount) {
    const rect = selection.getRangeAt(0).getBoundingClientRect();
    const desk = page.parentElement;
    const bounds = desk.getBoundingClientRect();
    if (rect.height && rect.bottom > bounds.bottom - 65)
      desk.scrollTop += rect.bottom - bounds.bottom + 85;
  }
  return index + 1;
}
