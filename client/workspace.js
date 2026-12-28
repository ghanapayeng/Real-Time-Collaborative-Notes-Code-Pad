import { Pad } from "./document.js";
export class Workspace {
  parts = new Map();
  constructor(actor, log) {
    this.actor = actor;
    this.merge(log);
    const legacy = this.part("");
    this.original =
      legacy.meta.mode === "slides"
        ? "slides"
        : legacy.meta.mode === "code"
          ? "file:main." +
            ({
              python: "py",
              javascript: "js",
              typescript: "ts",
              cpp: "cpp",
              json: "json",
            }[legacy.meta.lang] || "js")
          : "notes";
  }
  part(key) {
    if (!this.parts.has(key)) this.parts.set(key, new Pad(this.actor));
    return this.parts.get(key);
  }
  page(key) {
    return this.part(key === this.original ? "" : key);
  }
  get meta() {
    return this.part("").meta;
  }
  get ids() {
    return this.page("notes").ids;
  }
  get revision() {
    return [...this.parts]
      .filter(([, p]) => p.log.size)
      .map(([k, p]) => k + p.revision)
      .sort()
      .join("|");
  }
  history() {
    return [...this.parts.values()].flatMap((p) => p.history());
  }
  merge(log) {
    const grouped = new Map();
    for (const op of log) {
      const k = op?.space || "";
      if (typeof k !== "string" || k.length > 160) continue;
      if (!grouped.has(k)) grouped.set(k, []);
      grouped.get(k).push(op);
    }
    let changed = false;
    for (const [key, ops] of grouped)
      if (this.part(key).merge(ops)) changed = true;
    return changed;
  }
  edit(text, field = "", key = "notes") {
    const space = field || key === this.original ? "" : key;
    const op = this.part(space).edit(text, field);
    if (op && space) op.space = space;
    return op;
  }
}
export const sample = {
  title: "Distributed Systems Project Workspace",
  notes:
    "<h1>DISTRIBUTED SYSTEMS SPECIFICATION (DOCX)</h1><p>This comprehensive document outlines the architectural blueprint for the distributed token-bucket rate limiter. Built with a decentralized cluster topology, the system enforces global API throttling across edge gateways using Redis sliding window logs. Line justification ensures professional print-ready presentation for both PDF and OpenXML documents, with dynamic font support.</p><h2>1. Core Design Goals</h2><p>The primary objective is maintaining deterministic latency and high availability across distributed nodes. The rate limiter handles incoming requests, verifying bucket capacity asynchronously while maintaining eventual consistency among replica nodes.</p><table><tbody><tr><th>Module</th><th>Protocol</th><th>Latency Target</th></tr><tr><td>Gateway</td><td>gRPC</td><td>&lt; 2 ms</td></tr><tr><td>State Store</td><td>Redis</td><td>&lt; 1 ms</td></tr><tr><td>Sync</td><td>Raft</td><td>&lt; 5 ms</td></tr></tbody></table>",
  slides:
    "Distributed Systems Architecture\n\n---\n\nSystem Topology & Core Nodes\nGateway → Rate Store → Replicas\n\n---\n\nRate Limiter Code Module\nclass RateLimiter:\n    def __init__(self, limit):\n        self.limit = limit\n\n---\n\nPerformance & Latency Graph\n2, 4, 3, 7, 6, 9, 14, 22",
  "file:main.py":
    'import time\n\nclass RateLimiter:\n    def __init__(self, limit: int = 100):\n        self.limit = limit\n        self.requests = 0\n\n    def allow(self):\n        self.requests += 1\n        return self.requests <= self.limit\n\nnode = RateLimiter()\nprint("Rate limiter online")\nprint("Allowed:", node.allow())',
  "file:server.cpp":
    '#include <iostream>\nint main() {\n  std::cout << "Gateway online";\n}',
  "file:tests.json": '{\n  "limit": 100,\n  "requests": 200\n}',
};
