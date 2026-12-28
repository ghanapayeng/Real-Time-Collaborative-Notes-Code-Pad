// Each insertion forms a chain. Siblings follow descending Lamport order
// so a later insertion at a given caret precedes the existing suffix.
export class Pad {
  clock = 0;
  log = new Map();
  constructor(actor, history = []) {
    this.actor = actor;
    this.merge(history);
    this.render();
  }
  merge(entries) {
    let changed = false;
    for (const op of entries) {
      if (
        !op ||
        typeof op.id !== "string" ||
        !/^\d{15}-[a-f0-9]{24}$/.test(op.id) ||
        this.log.has(op.id)
      )
        continue;
      if (
        typeof op.text !== "string" ||
        typeof op.after !== "string" ||
        !Array.isArray(op.remove)
      )
        continue;
      this.clock = Math.max(this.clock, Number(op.id.slice(0, 15)));
      this.log.set(op.id, op);
      changed = true;
    }
    if (changed) this.render();
    return changed;
  }
  render() {
    const children = new Map(),
      removed = new Set(),
      meta = {};
    for (const op of Array.from(this.log.values()).sort((a, b) =>
      a.id < b.id ? -1 : 1,
    )) {
      if (["title", "lang", "mode"].includes(op.field))
        meta[op.field] = op.text;
      else {
        for (const key of op.remove) removed.add(key);
        let parent = op.after;
        for (let i = 0; i < op.text.length; i++) {
          const id = op.id + ":" + i;
          if (!children.has(parent)) children.set(parent, []);
          children.get(parent).push([id, op.text[i]]);
          parent = id;
        }
      }
    }
    const stack = [...(children.get("") || [])],
      ids = [],
      chars = [];
    while (stack.length) {
      const [id, ch] = stack.pop();
      if (!removed.has(id)) {
        ids.push(id);
        chars.push(ch);
      }
      for (const child of children.get(id) || []) stack.push(child);
    }
    this.ids = ids;
    this.body = chars.join("");
    this.meta = meta;
  }
  edit(text, field = "") {
    const old = field ? this.meta[field] || "" : this.body;
    if (old === text) return;
    let start = 0,
      end = 0;
    if (!field) {
      while (start < old.length && old[start] === text[start]) start++;
      while (
        end < Math.min(old.length, text.length) - start &&
        old.at(-1 - end) === text.at(-1 - end)
      )
        end++;
    }
    const op = {
      id: String(++this.clock).padStart(15, "0") + "-" + this.actor,
      field,
      after: this.ids[start - 1] || "",
      remove: field ? [] : this.ids.slice(start, old.length - end),
      text: text.slice(start, text.length - end),
    };
    this.merge([op]);
    return op;
  }
  history() {
    return [...this.log.values()];
  }
}
