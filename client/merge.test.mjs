import { test } from "node:test";
import assert from "node:assert/strict";
import { Pad } from "./document.js";
const a = "a".repeat(24),
  b = "b".repeat(24);
test("offline insertions converge with duplicates and reversed delivery", () => {
  const first = new Pad(a);
  first.edit("shared");
  const second = new Pad(b, first.history());
  first.edit("shared local");
  second.edit("remote shared");
  const x = first.history(),
    y = second.history();
  first.merge([...y, ...y]);
  second.merge(x.reverse());
  assert.equal(first.body, "remote shared local");
  assert.equal(first.body, second.body);
});
test("concurrent deletion and insertion plus restored metadata", () => {
  const first = new Pad(a);
  first.edit("ABC");
  const second = new Pad(b, first.history());
  first.edit("AC");
  second.edit("AB!C");
  second.edit("python", "lang");
  first.merge(second.history());
  const restored = new Pad(
    b,
    JSON.parse(JSON.stringify(first.history().reverse())),
  );
  assert.equal(restored.body, "A!C");
  assert.equal(restored.meta.lang, "python");
});
test("simultaneous pastes stay intact and deterministic", () => {
  const first = new Pad(a),
    second = new Pad(b);
  first.edit("hello");
  second.edit("world");
  first.merge(second.history());
  second.merge(first.history());
  assert.equal(first.body, "worldhello");
  assert.equal(first.body, second.body);
});
