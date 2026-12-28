// Each insertion forms a chain. Siblings follow descending Lamport order
// so a later insertion at a given caret precedes the existing suffix.
export class Pad {
  clock = 0;
  fingerprint = 0;
  remember(op) {
    this.log.set(op.id, op);
    let hash = 2166136261;
    for (const ch of op.id) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
    this.fingerprint ^= hash;
  }
  get revision() {
    return this.log.size + "-" + this.fingerprint;
  }
  log = new Map();
  constructor(actor, history = []) {
    this.actor = actor;
    if (!this.merge(history)) this.render();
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
      this.remember(op);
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
      if (["title", "lang", "mode", "rich", "layouts"].includes(op.field))
        meta[op.field] = op.text;
      else {
        for (const key of op.remove) removed.add(key);
        if (Array.isArray(op.ranges))
          for (const range of op.ranges) {
            if (!Array.isArray(range)) continue;
            const [source, a, b] = range;
            const origin = this.log.get(source);
            if (
              !origin ||
              !Number.isInteger(a) ||
              !Number.isInteger(b) ||
              a < 0 ||
              b > origin.text.length
            )
              continue;
            for (let j = a; j < b; j++) removed.add(source + ":" + j);
          }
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
    if (op.remove.length > 128) {
      const ranges = [];
      for (const key of op.remove) {
        const [source, index] = key.split(":");
        const last = ranges.at(-1);
        if (last && last[0] === source && last[2] === +index) last[2]++;
        else ranges.push([source, +index, +index + 1]);
      }
      if (ranges.length * 2 < op.remove.length) {
        op.ranges = ranges;
        op.remove = [];
      }
    }
    this.remember(op);
    if (field) this.meta[field] = text;
    else {
      const inserted = Array.from(
        { length: op.text.length },
        (_, i) => op.id + ":" + i,
      );
      this.ids = this.ids
        .slice(0, start)
        .concat(inserted, this.ids.slice(old.length - end));
      this.body = text;
    }
    return op;
  }
  history() {
    return [...this.log.values()];
  }
}
