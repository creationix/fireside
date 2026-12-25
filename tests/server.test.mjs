// Fireside's Verso entries, run in memory: bun test tests/server.test.mjs
// Needs ../verso.mjs: curl -fsSLO https://revision.studio/_revision/verso.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "../verso.mjs";

const T0 = Date.UTC(2026, 11, 24, 18);

/** A fresh app, and people in it: Ann and Bob are friends; Cy is a stranger. */
function world() {
  const app = load("_server", { now: T0 });
  const as = (user, more = {}) => app.as({ user, ...more });
  const ann = as("ann", { friends: ["bob"], device: { id: "d-phone", name: "Ann's phone", kind: "full" } });
  const annTv = as("ann", { friends: ["bob"], device: { id: "d-tv", name: "Living room TV", kind: "guest" } });
  const bob = as("bob", { friends: ["ann"] });
  const cy = as("cy");
  for (const each of [ann, annTv, bob, cy]) each.call("hello");
  return { app, as, ann, annTv, bob, cy };
}

const text = (answer) => answer.posts.map((p) => p.text);

test("signing in is needed for everything", () => {
  const { app } = world();
  const nobody = app.as({});
  for (const [name, args] of [
    ["hello", {}],
    ["boards", {}],
    ["posts", {}],
    ["post", { text: "hi" }],
    ["peek", {}],
    ["voice_here", { peer: "peer-123456" }],
  ]) {
    assert.throws(() => nobody.call(name, args), /sign/i, name);
  }
});

test("the family board is the account's own, on every device, guests too", () => {
  const { ann, annTv, bob } = world();
  assert.ok(ann.call("post", { text: "  Dinner at six  " }).ok);
  assert.ok(annTv.call("post", { text: "On my way" }).ok);
  const seen = ann.call("posts", {}).ok;
  assert.deepEqual(text(seen), ["On my way", "Dinner at six"]);
  assert.equal(seen.posts[0].device_name, "Living room TV");
  assert.equal(seen.posts[0].guest, true);
  assert.deepEqual(text(annTv.call("posts", {}).ok), ["On my way", "Dinner at six"]);
  // Bob's family board is his own: he sees none of Ann's.
  assert.deepEqual(text(bob.call("posts", {}).ok), []);
});

test("a friend's board is shared by the two of them, and nobody else", () => {
  const { as, ann, bob, cy } = world();
  assert.ok(ann.call("post", { friend: "bob", text: "Game tonight?" }).ok);
  assert.ok(bob.call("post", { friend: "ann", text: "Yes!" }).ok);
  const annSees = ann.call("posts", { friend: "bob" }).ok;
  assert.deepEqual(text(annSees), ["Yes!", "Game tonight?"]);
  // A friend's board doesn't say which device: that's for the family.
  assert.equal(annSees.posts[0].device_name, "");
  assert.deepEqual(text(bob.call("posts", { friend: "ann" }).ok), ["Yes!", "Game tonight?"]);
  // Not friends: refused, whichever way it's asked.
  assert.ok(cy.call("posts", { friend: "ann" }).err);
  assert.ok(cy.call("post", { friend: "ann", text: "hi" }).err);
  assert.ok(ann.call("posts", { friend: "cy" }).err);
  assert.ok(ann.call("posts", { friend: "ann" }).err);
  // Once unfriended, the board's gone for both.
  const annAlone = as("ann", { friends: [] });
  assert.ok(annAlone.call("posts", { friend: "bob" }).err);
  assert.ok(annAlone.call("peek", { friend: "bob" }).err);
});

test("boards lists the family's and each friend's, with their name", () => {
  const { ann, bob } = world();
  bob.call("post", { friend: "ann", text: "Hello" });
  const boards = ann.call("boards");
  assert.deepEqual(
    boards.map((b) => [b.name, b.friend ?? null, b.version]),
    [["Family", null, 0], ["bob", "bob", 1]],
  );
  assert.equal(boards[1].last, T0);
});

test("text is bounded, and kept as written", () => {
  const { ann } = world();
  assert.throws(() => ann.call("post", { text: "   " }), /1 to 2,000/);
  assert.throws(() => ann.call("post", { text: "x".repeat(2001) }), /1 to 2,000/);
  const html = "<img src=x onerror=alert(1)>";
  assert.equal(ann.call("post", { text: html }).ok.text, html);
});

test("posts come newest first, a page at a time", () => {
  const { ann } = world();
  // Some at the same moment, so a page can end between them.
  for (let i = 0; i < 45; i++) ann.at(T0 + Math.floor(i / 2) * 60_000).call("post", { text: `n${i}` });
  const first = ann.at(T0 + 3_600_000).call("posts", {}).ok;
  assert.equal(first.posts.length, 40);
  assert.equal(first.more, true);
  assert.equal(first.posts[0].text, "n44");
  const last = first.posts.at(-1);
  const next = ann.call("posts", { after: { at: last.at, id: last.id } }).ok;
  assert.deepEqual(text(next), ["n4", "n3", "n2", "n1", "n0"]);
  assert.equal(next.more, false);
});

test("posting is limited to 20 a minute each", () => {
  const { ann } = world();
  for (let i = 0; i < 20; i++) assert.ok(ann.call("post", { text: `n${i}` }).ok);
  assert.match(ann.call("post", { text: "one more" }).err.message, /Wait a minute/);
  assert.ok(ann.at(T0 + 61_000).call("post", { text: "later" }).ok);
});

test("a device deletes its own posts; a full device removes any of the account's", () => {
  const { ann, annTv, bob } = world();
  const fromPhone = ann.call("post", { text: "phone" }).ok;
  const fromTv = annTv.call("post", { text: "tv" }).ok;
  const fromBob = bob.call("post", { friend: "ann", text: "bob's" }).ok;
  const listed = annTv.call("posts", {}).ok.posts;
  assert.deepEqual(listed.map((p) => [p.text, p.this_device, p.this_account]), [["tv", true, true], ["phone", false, true]]);
  // The TV, a guest, can't delete the phone's, or remove anything.
  assert.equal(annTv.call("delete_post", { id: fromPhone.id }), false);
  assert.throws(() => annTv.call("remove_post", { id: fromPhone.id }), /full|device|403/i);
  // Nobody deletes another account's post.
  assert.equal(ann.call("delete_post", { id: fromBob.id }), false);
  assert.equal(ann.call("remove_post", { id: fromBob.id }), false);
  // The version moves, so other pages read the board again.
  const before = ann.call("peek", {}).ok.version;
  assert.equal(ann.call("remove_post", { id: fromTv.id }), true);
  assert.equal(annTv.call("delete_post", { id: fromTv.id }), false);
  assert.equal(ann.call("delete_post", { id: fromPhone.id }), true);
  assert.equal(ann.call("peek", {}).ok.version, before + 2);
  assert.deepEqual(text(ann.call("posts", {}).ok), []);
});

test("voice: who's in a board's call, kept fresh by a heartbeat", () => {
  const { ann, annTv, bob, cy } = world();
  assert.deepEqual(ann.call("voice_here", { friend: "bob", peer: "peer-ann-1" }).ok.voice.map((v) => v.peer), ["peer-ann-1"]);
  const both = bob.call("voice_here", { friend: "ann", peer: "peer-bob-1" }).ok.voice;
  assert.deepEqual(both.map((v) => v.peer).sort(), ["peer-ann-1", "peer-bob-1"]);
  // Only the two of them see it, and nobody else can take or end Ann's place.
  assert.ok(cy.call("peek", { friend: "ann" }).err);
  assert.ok(cy.call("voice_here", { friend: "ann", peer: "peer-cy-1" }).err);
  assert.match(bob.call("voice_here", { friend: "ann", peer: "peer-ann-1" }).err.message, /someone else's/);
  assert.equal(bob.call("voice_gone", { friend: "ann", peer: "peer-ann-1" }), false);
  // The family's call is another call.
  assert.deepEqual(annTv.call("peek", {}).ok.voice, []);
  // Bob stops saying he's there: after 40 seconds, he's gone.
  const later = ann.at(T0 + 41_000);
  assert.deepEqual(later.call("voice_here", { friend: "bob", peer: "peer-ann-1" }).ok.voice.map((v) => v.peer), ["peer-ann-1"]);
  assert.equal(later.call("voice_gone", { friend: "bob", peer: "peer-ann-1" }), true);
  assert.deepEqual(later.call("peek", { friend: "bob" }).ok.voice, []);
  assert.throws(() => ann.call("voice_here", { peer: "x" }), /voice id/);
});

test("a call holds six at most", () => {
  const { as } = world();
  const devices = Array.from({ length: 7 }, (_, i) =>
    as("ann", { device: { id: `d${i}`, name: `Device ${i}`, kind: "guest" } }),
  );
  for (let i = 0; i < 6; i++) assert.ok(devices[i].call("voice_here", { peer: `peer-${i}-xx` }).ok);
  assert.match(devices[6].call("voice_here", { peer: "peer-6-xx" }).err.message, /six/);
  // One already in may say so again.
  assert.ok(devices[0].call("voice_here", { peer: "peer-0-xx" }).ok);
});

test("a board keeps its newest 1,000 posts", () => {
  const { ann, annTv } = world();
  for (let i = 0; i < 1003; i++) ann.at(T0 + Math.floor(i / 20) * 61_000).call("post", { text: `n${i}` });
  let page = ann.at(T0 + 86_400_000).call("posts", {}).ok;
  const all = [...page.posts];
  while (page.more) {
    const last = page.posts.at(-1);
    page = ann.call("posts", { after: { at: last.at, id: last.id } }).ok;
    all.push(...page.posts);
  }
  assert.equal(all.length, 1000);
  assert.equal(all.at(-1).text, "n3");
  assert.equal(annTv.call("hello").guest, true);
});
