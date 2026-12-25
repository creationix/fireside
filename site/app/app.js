// Fireside: the boards, a board, and voice on a board.
//
// Who's signed in, their devices and their friends are revision's: this page
// only reads them, and opens revision's own pages on app.revision.studio to
// change them. Everything others wrote is shown as text, never as HTML.

import { user, signIn, signOut } from "/_revision/user.js";
import {
  hello,
  boards as listBoards,
  posts as readPosts,
  post as sendPost,
  deletePost,
  removePost,
  peek,
  voiceHere,
  voiceGone,
} from "/_revision/server.js";
import { Peer } from "/_revision/peer.js";
import { voice } from "/_revision/voice.js";
import { feedback } from "/_revision/feedback.js";
import { setBusy, updateWhenIdle } from "/update.ts";

/** Where revision keeps devices and friends: the sensitive steps happen there, never here. */
const STUDIO = "https://app.revision.studio";
/** How often an open board, or the one this page is talking on, asks what's changed. */
const BOARD_POLL = 3000;
/** How often the list of boards asks. */
const HOME_POLL = 15000;
/** How often a page in a call says it's still there: the server forgets it after 40 seconds. */
const BEAT = 15000;

const main = document.getElementById("main");
const who = document.getElementById("who");
const voicebar = document.getElementById("voicebar");

/** Makes an element. Children that are strings become text, never HTML. */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "class") node.className = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key in node) node[key] = value;
    else node.setAttribute(key, value);
  }
  for (const child of children) if (child !== null && child !== undefined && child !== false) node.append(child);
  return node;
}

/** Who's signed in here, and on what: { id, name, device_name, guest, picture }. */
let me = null;
/** The family's board and each friend's, as `boards` answers. */
let boardList = [];
/** The board on screen: { key, friend, name, posts, version, more, voice }. */
let open = null;
/** The call this page is in: { key, friend, name, peer, live, people, speaking, unreachable, timer }. */
let call = null;
let timer;

const keyOf = (friend) => (friend === undefined ? "family" : `friend=${encodeURIComponent(friend)}`);
const hrefOf = (friend) => `#${keyOf(friend)}`;
const readKey = (key) => `fireside:read:${me?.id}:${key}`;
const draftKey = (key) => `fireside:draft:${me?.id}:${key}`;
const store = {
  get(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
    } catch {}
  },
};

function ago(at) {
  const seconds = (Date.now() - at) / 1000;
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  return new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** A round face: the picture, if it's a safe address, or the name's first letter. */
function face(name, picture) {
  const shown = el("span", { class: "face", "aria-hidden": "true" });
  if (typeof picture === "string" && picture.startsWith("https://")) {
    shown.append(el("img", { src: picture, alt: "", referrerPolicy: "no-referrer" }));
  } else {
    shown.textContent = (name.trim()[0] ?? "?").toUpperCase();
  }
  return shown;
}

/** Says something for a few seconds, under the header. */
function flash(text) {
  const note = el("p", { class: "card notice", role: "status" }, text);
  main.prepend(note);
  setTimeout(() => note.remove(), 6000);
}

function problem(error) {
  if (error?.status === 401) return "You're signed out. Sign in again to go on.";
  if (error instanceof TypeError) return "No network: try again when you're back online.";
  return error?.message ?? "Something went wrong.";
}

/** A link to one of revision's own pages, which opens beside Fireside. */
const studioLink = (path, text, main = false) =>
  el("a", { class: main ? "button main" : "button", href: STUDIO + path, target: "_blank", rel: "noopener" }, text);

// ---- Signing in ----

function showSignIn() {
  who.replaceChildren();
  main.replaceChildren(
    el("h1", {}, "Sign in to Fireside"),
    el("p", {}, "Fireside uses your revision.studio account, the same one as Tim's games."),
    el("p", {}, el("button", { class: "main", onclick: () => signIn("/app/") }, "Sign in with Google or Apple")),
    el("h2", {}, "No Google or Apple sign-in here?"),
    el(
      "p",
      { class: "quiet" },
      "On a TV, a tablet or a child's device, use a phone that's signed in. This device shows a code; scan it with the phone, and approve this device as a guest.",
    ),
    el("p", {}, el("button", { onclick: () => signIn("/app/", { phone: true }) }, "Use a phone")),
    el("p", { class: "quiet small" }, el("a", { href: "/" }, "What's Fireside?"), " · ", el("a", { href: "/privacy.md" }, "Privacy")),
  );
}

function showOffline() {
  main.replaceChildren(
    el("h1", {}, "Fireside"),
    el("p", { class: "card notice" }, "Fireside needs the network to read the boards. It'll open them when you're back online."),
  );
}

function showWho() {
  const kind = me.guest ? el("span", { class: "tag guest" }, "guest device") : el("span", { class: "tag" }, "full device");
  who.replaceChildren(el("div", {}, me.name), el("div", {}, me.device_name ? `${me.device_name} ` : "", kind));
}

// ---- The boards ----

function boardRow(board) {
  const key = keyOf(board.friend);
  const read = Number(store.get(readKey(key)) ?? 0);
  const unread = board.last !== undefined && board.last > read;
  const meta = el(
    "span",
    { class: "meta" },
    board.talking ? el("div", {}, `${board.talking} in voice`) : null,
    board.last !== undefined ? el("div", {}, ago(board.last), unread ? el("span", { class: "dot", title: "New" }) : null) : null,
  );
  return el(
    "li",
    {},
    el(
      "a",
      { href: hrefOf(board.friend) },
      face(board.name, board.picture),
      el("span", {}, el("div", { class: "name" }, board.name), el("div", { class: "quiet small" }, board.friend ? "You and them" : "Everyone on your account")),
      meta,
    ),
  );
}

function showHome() {
  open = null;
  const manage = me.guest
    ? [
        el(
          "p",
          {},
          `This is a guest device of ${me.name}'s: it chats, talks and plays as them, and can't change the account. Devices and friends are managed on a full device, such as a phone that's signed in.`,
        ),
        el("div", { class: "links" }, studioLink("/device", "This device's accounts")),
      ]
    : [
        el("div", { class: "links" }, studioLink("/devices", "Your devices"), studioLink("/devices/approve", "Add a device"), studioLink("/friends", "Friends")),
        el(
          "p",
          { class: "quiet small" },
          "To add a TV or a tablet, open Fireside on it and choose \"Use a phone\". Scan the code it shows with this phone's camera, or type it at Add a device. To add a friend, show your code on Friends, or scan theirs.",
        ),
      ];
  main.replaceChildren(
    el("h1", {}, "Boards"),
    el("ul", { class: "boards", id: "boards" }, ...boardList.map(boardRow)),
    boardList.length < 2 ? el("p", { class: "quiet small" }, "When a friend opens Fireside too, the board you share with them shows here.") : null,
    el("div", { id: "replies" }),
    el("h2", {}, "Devices and friends"),
    ...manage,
    el(
      "p",
      { class: "row", style: "margin-top:1.5rem" },
      el("button", { onclick: openFeedback }, "Send feedback"),
      el("a", { href: "/privacy.md" }, "Privacy"),
      el("button", { class: "plain", onclick: leaveFireside }, "Sign out"),
    ),
  );
  void showReplies();
}

async function refreshBoards() {
  boardList = await listBoards();
  if (!open) document.getElementById("boards")?.replaceChildren(...boardList.map(boardRow));
}

async function leaveFireside() {
  leaveVoice();
  try {
    await signOut();
  } catch {}
  me = null;
  showSignIn();
}

// ---- A board ----

function showBoard(friend) {
  const key = keyOf(friend);
  const known = boardList.find((board) => board.friend === friend);
  open = { key, friend, name: known?.name ?? (friend ? "A friend" : "Family"), posts: [], version: -1, more: false, voice: [] };
  const draft = el("textarea", {
    id: "draft",
    maxLength: 2000,
    placeholder: friend ? `Write to ${open.name}` : "Write to the family",
    "aria-label": "Your post",
    value: store.get(draftKey(key)) ?? "",
    oninput: () => store.set(draftKey(key), draft.value),
    onkeydown: (event) => {
      // Enter sends where there's a keyboard to make a new line with Shift.
      if (event.key === "Enter" && !event.shiftKey && matchMedia("(hover: hover)").matches) {
        event.preventDefault();
        void send();
      }
    },
  });
  main.replaceChildren(
    el("p", {}, el("a", { href: "#" }, "Boards")),
    el("h1", {}, open.name),
    el("div", { id: "board-voice", class: "card voice" }),
    el(
      "form",
      { class: "compose", onsubmit: (event) => (event.preventDefault(), void send()) },
      draft,
      el("div", { class: "row" }, el("span", { class: "quiet small" }, friend ? "Only the two of you see this board." : "Everyone on your account sees this board."), el("button", { class: "main", id: "send" }, "Send")),
    ),
    el("ul", { class: "posts", id: "posts" }),
    el("p", {}, el("button", { id: "older", hidden: true, onclick: loadOlder }, "Show older posts")),
  );
  renderBoardVoice();
  loadNewest(open).catch((error) => flash(problem(error)));
}

function postItem(post) {
  let remove = null;
  if (post.this_device) remove = el("button", { class: "plain", onclick: () => forget(post, deletePost) }, "Delete");
  else if (post.this_account && !me.guest) remove = el("button", { class: "plain", onclick: () => forget(post, removePost) }, "Remove");
  return el(
    "li",
    { class: "post" },
    el(
      "header",
      {},
      el("b", {}, post.name),
      post.device_name ? el("span", {}, post.device_name) : null,
      post.guest ? el("span", { class: "tag guest" }, "guest") : null,
      el("time", { dateTime: new Date(post.at).toISOString(), title: new Date(post.at).toLocaleString() }, ago(post.at)),
      remove,
    ),
    el("p", { class: "text" }, post.text),
  );
}

function renderPosts() {
  const list = document.getElementById("posts");
  if (!list || !open) return;
  list.replaceChildren(...open.posts.map(postItem));
  if (!open.posts.length) list.append(el("li", { class: "quiet" }, "Nothing here yet. Say hello."));
  document.getElementById("older").hidden = !open.more;
}

function markRead(board) {
  const newest = board.posts[0]?.at;
  if (newest !== undefined) store.set(readKey(board.key), String(newest));
}

function boardGone(message) {
  open = null;
  main.replaceChildren(el("p", {}, el("a", { href: "#" }, "Boards")), el("p", { class: "card notice" }, message));
}

/** Reads the newest page again, keeping any older ones already read in beyond it. */
async function loadNewest(board) {
  const answer = await readPosts({ friend: board.friend });
  if (board !== open) return;
  if ("err" in answer) return boardGone(answer.err.message);
  const fresh = answer.ok.posts;
  const last = fresh.at(-1);
  const older = last ? board.posts.filter((p) => p.at < last.at || (p.at === last.at && p.id < last.id)) : [];
  board.posts = [...fresh, ...older];
  if (!older.length) board.more = answer.ok.more;
  board.version = answer.ok.version;
  renderPosts();
  markRead(board);
}

async function loadOlder() {
  const board = open;
  const last = board?.posts.at(-1);
  if (!last) return;
  try {
    const answer = await readPosts({ friend: board.friend, after: { at: last.at, id: last.id } });
    if (board !== open) return;
    if ("err" in answer) return boardGone(answer.err.message);
    board.posts.push(...answer.ok.posts);
    board.more = answer.ok.more;
    renderPosts();
  } catch (error) {
    flash(problem(error));
  }
}

async function send() {
  const board = open;
  const draft = document.getElementById("draft");
  const button = document.getElementById("send");
  if (!board || !draft.value.trim() || button.disabled) return;
  button.disabled = true;
  try {
    const answer = await sendPost({ friend: board.friend, text: draft.value });
    if ("err" in answer) return flash(answer.err.message);
    draft.value = "";
    store.set(draftKey(board.key), "");
    if (board === open) await loadNewest(board);
  } catch (error) {
    // Kept in the box, and on the device, to send again.
    flash(problem(error));
  } finally {
    button.disabled = false;
  }
}

async function forget(post, how) {
  if (!confirm("Delete this post for everyone?")) return;
  try {
    if (!(await how({ id: post.id }))) flash("It couldn't be deleted: it may be gone already.");
    if (open) await loadNewest(open);
  } catch (error) {
    flash(problem(error));
  }
}

// ---- Voice ----

/** A person in a call, with whether they're speaking, connected, or can't be reached. */
function talker(person, mine) {
  const self = mine && person.peer === mine.peer.id;
  const live = mine?.live;
  const unreachable = mine?.unreachable.has(person.peer);
  const label = self ? `${person.name} (you)` : person.device_name ? `${person.name}, ${person.device_name}` : person.name;
  let state = null;
  if (unreachable) state = el("span", { class: "why" }, "can't reach");
  else if (live && !self && !live.connected(person.peer)) state = el("span", { class: "quiet small" }, "connecting");
  const classes = ["talker", mine?.speaking.has(person.peer) ? "speaking" : "", unreachable ? "unreachable" : ""];
  return el("span", { class: classes.join(" ").trim() }, face(person.name), label, state);
}

function renderBoardVoice() {
  const box = document.getElementById("board-voice");
  if (!box || !open) return;
  if (call?.key === open.key) {
    box.replaceChildren(el("span", { class: "quiet" }, "You're in this board's voice call."));
    return;
  }
  const names = open.voice.map((person) => person.name);
  box.replaceChildren(
    el("button", { class: "main", onclick: joinVoice }, "Join voice"),
    el("span", { class: "quiet small" }, names.length ? `In voice: ${names.join(", ")}` : "Nobody's talking. Join, and others here can too."),
  );
}

function renderVoice() {
  renderBoardVoice();
  const mine = call;
  voicebar.hidden = !mine;
  if (!mine) return voicebar.replaceChildren();
  const live = mine.live;
  const people = mine.people.length ? mine.people : [{ peer: mine.peer.id, name: me.name, device_name: "" }];
  voicebar.replaceChildren(
    el(
      "div",
      { class: "inner voice" },
      el("b", {}, live ? `Voice: ${mine.name}` : `Joining voice: ${mine.name}`),
      ...people.map((person) => talker(person, mine)),
      live?.paused ? el("span", { class: "quiet small" }, "Microphone paused: tap to go on") : null,
      el(
        "span",
        { class: "row", style: "margin-left:auto" },
        el("button", { disabled: !live, "aria-pressed": String(Boolean(live?.muted)), onclick: () => (live.mute(!live.muted), renderVoice()) }, live?.muted ? "Unmute" : "Mute"),
        el("button", { class: "danger", onclick: leaveVoice }, "Leave"),
      ),
    ),
  );
}

/** Joins the open board's call. From a tap: the browser asks for the microphone. */
function joinVoice() {
  const board = open;
  if (!board) return;
  leaveVoice();
  const peer = new Peer();
  const joining = voice.join(peer, { with: [] });
  const mine = { key: board.key, friend: board.friend, name: board.name, peer, live: null, people: [], speaking: new Set(), unreachable: new Set() };
  call = mine;
  renderVoice();
  joining.then(
    async (live) => {
      if (call !== mine) return live.leave();
      mine.live = live;
      const changed = () => call === mine && renderVoice();
      live
        .on("speaking", (id, on) => (on ? mine.speaking.add(id) : mine.speaking.delete(id), changed()))
        .on("unreachable", (id) => (mine.unreachable.add(id), changed()))
        .on("joined", (id) => (mine.unreachable.delete(id), changed()))
        .on("left", changed)
        .on("paused", changed)
        .on("resumed", changed);
      await beat(mine);
      mine.timer = setInterval(() => beat(mine), BEAT);
    },
    (error) => {
      peer.destroy();
      if (call !== mine) return;
      call = null;
      renderVoice();
      flash(
        error?.name === "NotAllowedError"
          ? "Fireside can't use the microphone. Allow it in the browser's settings, then join again."
          : `Voice didn't start: ${problem(error)}`,
      );
    },
  );
}

/** Says this page is in the call, and hears who else is. */
async function beat(mine) {
  try {
    const answer = await voiceHere({ friend: mine.friend, peer: mine.peer.id });
    if (call !== mine) return;
    if ("err" in answer) {
      flash(answer.err.message);
      return leaveVoice();
    }
    syncCall(answer.ok.voice);
  } catch {
    // No network for a moment: the next beat says it again.
  }
}

/** Puts in the call whoever the board says is in it, and takes out whoever's gone. */
function syncCall(people) {
  const mine = call;
  if (!mine?.live) return;
  mine.people = people;
  const others = people.map((person) => person.peer).filter((id) => id !== mine.peer.id);
  for (const id of others) mine.live.add(id);
  for (const id of mine.live.ids) {
    if (others.includes(id)) continue;
    mine.live.remove(id);
    mine.unreachable.delete(id);
    mine.speaking.delete(id);
  }
  renderVoice();
}

function leaveVoice() {
  const mine = call;
  if (!mine) return;
  call = null;
  clearInterval(mine.timer);
  mine.live?.leave();
  if (mine.peer.id) voiceGone({ friend: mine.friend, peer: mine.peer.id }).catch(() => {});
  mine.peer.destroy();
  renderVoice();
}

// The page is going: say so, so the others hang up now rather than in 40 seconds.
addEventListener("pagehide", (event) => {
  if (event.persisted || !call?.peer.id) return;
  try {
    voiceGone.later({ friend: call.friend, peer: call.peer.id });
  } catch {}
});

// ---- Feedback ----

const dialog = document.getElementById("feedback");
const said = document.getElementById("feedback-said");
function openFeedback() {
  said.textContent = "";
  dialog.showModal();
}
document.getElementById("feedback-close").addEventListener("click", () => dialog.close());
for (const button of dialog.querySelectorAll("[data-answer]")) {
  button.addEventListener("click", async () => {
    const sent = await feedback.send(button.dataset.answer);
    said.textContent = sent.ok ? "Thanks: Tim will see it." : sent.error;
  });
}

async function showReplies() {
  const answers = await feedback.replies().catch(() => []);
  const box = document.getElementById("replies");
  if (!answers.length || !box) return;
  box.replaceChildren(
    ...answers.map((each) => el("div", { class: "card notice" }, el("b", {}, "Tim answered: "), each.text, el("div", { class: "quiet small" }, `About "${each.note}"`))),
  );
  void feedback.heard(answers.map((each) => each.id));
}

// ---- Keeping up ----

function poll(now = false) {
  clearTimeout(timer);
  timer = setTimeout(tick, now ? 0 : open || call ? BOARD_POLL : HOME_POLL);
}

async function peekAt(board) {
  const answer = await peek({ friend: board.friend });
  if (board !== open) return;
  if ("err" in answer) return boardGone(answer.err.message);
  board.voice = answer.ok.voice;
  if (call?.key === board.key) syncCall(answer.ok.voice);
  renderBoardVoice();
  if (answer.ok.version !== board.version) await loadNewest(board);
}

async function tick() {
  const shown = document.visibilityState === "visible";
  try {
    if (open && shown) await peekAt(open);
    // The call keeps up even on another screen, or with the screen off, so people come and go.
    if (call?.live && call.key !== open?.key) {
      const answer = await peek({ friend: call.friend });
      if ("ok" in answer) syncCall(answer.ok.voice);
    }
    if (!open && shown && me) await refreshBoards();
  } catch (error) {
    if (error?.status === 401) return showSignIn();
  }
  updateWhenIdle();
  poll();
}

document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && me && poll(true));
addEventListener("online", () => (me ? poll(true) : start()));
addEventListener("hashchange", () => me && route());

setBusy(() => Boolean(call) || Boolean(document.getElementById("draft")?.value.trim()) || dialog.open);

function route() {
  const hash = location.hash.slice(1);
  if (hash === "family") showBoard(undefined);
  else if (hash.startsWith("friend=")) showBoard(decodeURIComponent(hash.slice("friend=".length)));
  else showHome();
  scrollTo(0, 0);
  poll();
}

async function start() {
  let signedIn;
  try {
    signedIn = await user();
  } catch {
    return showOffline();
  }
  if (!signedIn) return showSignIn();
  try {
    me = { ...(await hello()), picture: signedIn.picture };
    boardList = await listBoards();
  } catch (error) {
    return error?.status === 401 ? showSignIn() : showOffline();
  }
  showWho();
  route();
}

void start();
