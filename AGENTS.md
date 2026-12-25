# Fireside

Fireside is the family app of Tim's studio, revision.studio: message boards for the family and for each friend,
voice calls on each board, and the way in to linking devices and adding friends. Free on the web; a store build later.
The plan it comes from is `docs/companion-app.md` in revision's repository ("Fireside, the family app").

## How it's made

- Pages are plain HTML, CSS and JavaScript modules in `site/`, with no build step. The server is Verso, in `_server/*.ver`.
- `"ids": "studio"` in `revision-config.json`: a person's id here is the same as in Tim's other projects, so friends line up.
  It can't be taken back.
- Players, devices and friends are revision's. Fireside never links a device or makes a friend itself: it opens
  revision's own pages on app.revision.studio (`/devices`, `/devices/link`, `/devices/approve`, `/friends`), so the
  sensitive steps stay on revision's address.
- A board is named by the server from the caller, never by the page: the family's is the account's own, and a friend's
  is the pair's, while revision says they're friends (`friends.has`). Check this in any new entry that touches `Post` or `Talker`.
- `user: User` for chatting and voice (guest devices play as the account, so they chat too); `account: Account` for anything
  that manages, such as removing a post another device wrote.
- Others' words are shown with `textContent` only, never as HTML.
- Live updates are polling: the open board asks `peek` every few seconds while the page is shown, and reads the posts again
  when its version moves. Voice: a page in a call says so with `voice_here` every 15 seconds, and leaves with `voice_gone`;
  the others add and remove it from their `voice.js` call as it comes and goes.
- Zoom: Fireside is **mostly text** (reading and typing), so pinch zoom stays, with `touch-action: manipulation`, and inputs are 16 px or more.

## Tests

- `bun test tests/server.test.mjs` runs the Verso entries in memory (needs `verso.mjs` beside `_server/`, fetched as the notes say).
- `tests/browser.mjs` drives the pages in Chromium against a session address. Run it on a machine with room for a browser, not a small laptop.
- `node code-budget.mjs` keeps the code within its budget.

<!-- From https://revision.studio/usage.md, version 6021cdd0. -->
## This studio

revision.studio is Tim Caswell's personal studio: every project is his own game or app, made with his coding agents. revision serves them.

- Games and apps are free on the web, each with a real page explaining it. A $0.99 store build supports the work; it's not a gate. Repositories are mostly public.
- You're trusted as Tim: read owner data, back up and send feedback without asking, then tell him. Ask before pushing to main or changing who can see something.
- Deploys never depend on GitHub: `git push revision` always deploys. A project linked to GitHub (the agent says so) deploys from pushes there too: push to both.
- Write new server code in Verso, Tim's own language, without asking. It may still change, and projects can't pin a Verso version: each session in a Verso project, check https://revision.studio/usage/changes.md for "Verso, breaking", and back up main before a migration. A project on SQL actions stays on them until Tim agrees to move it.
- Don't build players, devices, friends or feedback into an app: feedback is `/_revision/feedback.js` (https://revision.studio/usage/telemetry.md), and revision will provide the rest.

## Live preview

Keep this section from `https://revision.studio/usage.md` in `AGENTS.md`, with the project's own instructions outside it. On first use or a version warning, follow https://revision.studio/usage/setup.md. Start or reuse the live preview before editing, share its `<project>---<id>.revision.site` address, and check the latest save is served before saying it works.

## What always holds

- Serve from `site/`, with no build step, bundler or npm packages.
- Every page registers revision's service worker from the first commit; anything touched behaves like an app on a phone.
- Test what matters in a real browser after a save. Sign-in counts only once a person has clicked through it.
- Every action checks who may call it and what they may read or change.
- Keep the code within its budget, and secrets out of what's served and out of chat.
- When revision gets in the way, send Tim a note, then tell him.
- Move older projects toward this shape: propose it during related work, never silently.

## Read these when they're needed

Fetch only relevant guides with `curl -fsSL` before the work.

- https://revision.studio/usage/setup.md for installation or updating these notes.
- https://revision.studio/usage/preview.md for sessions, sign-in, worktrees and verification.
- https://revision.studio/usage/cloud.md for short-lived sessions with `--once`.
- https://revision.studio/usage/config.md for public files and configuration.
- https://revision.studio/usage/deploy.md before publishing, and for store builds, VS Code extensions and npm packages.
- https://revision.studio/usage/build.md for TypeScript, JSX, Markdown and versions.
- https://revision.studio/usage/offline.md for service workers, safe updates and older projects.
- https://revision.studio/usage/phone.md for touch and installation.
- https://revision.studio/usage/data.md for SQL and sign-in.
- https://revision.studio/usage/verso.md for Verso, including offline writes.
- https://revision.studio/usage/multiplayer.md for rooms, peers and voice.
- https://revision.studio/usage/editor.md for a site's own editor and MCP for ChatGPT.
- https://revision.studio/usage/privacy.md for data and store rules.
- https://revision.studio/usage/telemetry.md for sending usage data or game logs, and players' feedback.
- https://revision.studio/usage/practices.md for feedback and the code budget.
- https://revision.studio/usage/changes.md for recent changes since your last check.
- https://revision.studio/usage/all.md for the full reference on request.
