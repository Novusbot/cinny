# Formatted-body Fallback for Room List Preview Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When a text-like Matrix message has no usable `content.body`, derive the room-list preview from `content.formatted_body` as safe, normalized plain text.

**Architecture:** Add a pure, standalone helper `src/app/utils/messagePreview.ts` that parses `formatted_body` with the already-installed `html-dom-parser`, walks the resulting DOM iteratively, and returns normalized plain text or `undefined`. `formatMessageBody` in `src/app/hooks/useRoomLastMessage.ts` keeps existing media/sticker placeholders and `body` precedence, then falls back to the helper. No React or client hooks live in the helper, so it can be verified with a one-off Node script as well as in the browser/desktop app.

**Tech Stack:** React 18, TypeScript 6, Vite 5, `html-dom-parser` 4.0.0, `domhandler` 5.0.3, `sanitize-html` (existing, untouched), esbuild (transitive via Vite, ad hoc verification only).

**Spec:** `docs/superpowers/specs/2026-12-22-room-preview-formatted-body-design.md`

## Global Constraints

- Implement only the formatted-body preview fallback; do not change `RenderBody`, UI components, encryption/redaction logic, other fork features, or desktop logic.
- No new dependencies in `package.json`/`package-lock.json`; use direct dependencies `html-dom-parser` and `domhandler`; do not import transitive `htmlparser2` directly.
- No test framework or committed test scripts; helper verification uses a temporary script outside the repo and cleans it up.
- All subagent interactions are in English. The main agent is the orchestrator; worker subagents write code. Final review is an independent subagent on DeepSeek V4 Pro.
- Every task must leave the repository buildable and pass `./scripts/check-fork.sh` at the end; follow `AGENTS.md` for desktop verification.
- Do not push or create tags unless the owner explicitly asks.

## Review Focus

1. **Hidden content leak:** HTML comments, directives/doctype, `<template>`, `<mx-reply>`, `<script>`/`<style>`/`<noscript>`/`<svg>` content must not appear in previews.
2. **Word concatenation:** block boundaries and `<br>` must separate adjacent text (`<p>Hello</p><p>World</p>` → `Hello World`), while inline tags must not add spaces.
3. **Preview precedence regression:** media msgtype placeholders and sticker placeholder must win over `body`/`formatted_body`; a non-blank string `body` must win over `formatted_body`.
4. **Malformed input safety:** non-string/whitespace-only/oversized/malformed `body` or `formatted_body` must never throw or crash the room list; encrypted and redacted behavior must remain intact.
5. **Node vs browser parser divergence:** the helper script must bundle with `--platform=node`; final behavior must also be checked in the running web app and updated desktop app.

---

### Task 1: Add pure `formattedBodyToPreviewText` helper

**Files:**

- Create: `src/app/utils/messagePreview.ts`
- Temporary (not committed): `$TMP_DIR/verify-message-preview.mjs`, `$TMP_DIR/messagePreview.mjs`

**Interfaces:**

- Consumes: `html-dom-parser` default export and `domhandler` (`isText` or equivalent node type guard); no app imports.
- Produces: `export const formattedBodyToPreviewText = (formattedBody: unknown): string | undefined`

- [ ] **Step 1: Create a temporary verification script outside the repo**

Use one fixed temporary directory outside the repo (for example
`/private/var/folders/3n/w3nv2z994sngsz2mdnvjdng80000gn/T/opencode/cinny-preview-verify`)
and reuse that same literal path in every command of this task; do not rely on a
shell variable persisting between separate tool calls. Create
`<TMP_DIR>/verify-message-preview.mjs` with assertions for every helper-level
row in spec §5.1, including the over-100,000-character case. Script shape:

```js
import { formattedBodyToPreviewText as f } from './messagePreview.mjs';

const cases = [
  ['<p>Hello</p><p>World</p>', 'Hello World'],
  ['Tom &amp; Jerry', 'Tom & Jerry'],
  ['<mx-reply><p>quoted</p></mx-reply><p>Reply</p>', 'Reply'],
  ['<template><p>hidden</p></template><p>Visible</p>', 'Visible'],
  ['<!-- hidden -->Visible', 'Visible'],
  ['<!doctype html><p>x</p>', 'x'],
  ['<script>alert(1)</script><p>Safe</p>', 'Safe'],
  ['<style>p{}</style><noscript>nope</noscript><p>Safe</p>', 'Safe'],
  ['<svg><text>hidden</text></svg><p>Safe</p>', 'Safe'],
  ['<p>A<br>B</p>', 'A B'],
  ['<ul><li>One</li><li>Two</li></ul><p>Three</p>', 'One Two Three'],
  ['<a href="https://example.org">link</a> text', 'link text'],
  ['<img alt=":smile:" src="mxc://x"> hi', ':smile: hi'],
  ['<p>Hi<img alt=":smile:">there</p>', 'Hi:smile:there'],
  ['<p>Hi<img alt=" :smile: ">there</p>', 'Hi :smile: there'],
  ['<img alt="   " src="mxc://x">hi', 'hi'],
  ['<span data-mx-spoiler>secret</span>', 'secret'],
  ['<p>&nbsp;</p>', undefined],
  ['<p></p>', undefined],
  ['', undefined],
  ['   ', undefined],
  [123, undefined],
  [{}, undefined],
  [null, undefined],
  ['a'.repeat(100_001), undefined],
];

let failed = 0;
for (const [input, expected] of cases) {
  const actual = f(input);
  if (actual !== expected) {
    console.error('FAIL', JSON.stringify(input), 'expected', expected, 'got', actual);
    failed += 1;
  }
}
if (failed > 0) process.exit(1);
console.log(`OK: ${cases.length} helper cases passed`);
```

- [ ] **Step 2: Confirm the script fails before the helper exists**

Run:

```bash
node_modules/.bin/esbuild src/app/utils/messagePreview.ts \
  --bundle --platform=node --format=esm \
  --outfile="$TMP_DIR/messagePreview.mjs"
```

(Replace `$TMP_DIR` with the same fixed path chosen in Step 1.)

Expected: build fails because `src/app/utils/messagePreview.ts` does not exist yet.

- [ ] **Step 3: Implement `src/app/utils/messagePreview.ts`**

Implement `formattedBodyToPreviewText(formattedBody: unknown): string | undefined` per spec §4.2:

- Return `undefined` for non-string input, raw string length `> 100_000`, or blank-after-trim input.
- Parse with `html-dom-parser`; wrap the entire parse + traversal in one `try/catch` returning `undefined` on any failure.
- Traverse iteratively with an explicit stack, pushing children in reverse so document order is preserved.
- Only `node.type === 'text'` nodes append `node.data`.
- For element nodes, compare lowercased `node.name` (guard non-string names): skip entire subtrees for the exact skip set in spec §4.2 rule 6; append a space for block-boundary tags and `<br>` from rule 7; for `<img>` append a non-blank string `alt` inline with no extra spaces; for all other elements traverse children.
- Normalize the final output with `replace(/\s+/g, ' ').trim()` and return `undefined` when empty.

- [ ] **Step 4: Bundle the helper for Node and run the temporary verification script**

Run:

```bash
node_modules/.bin/esbuild src/app/utils/messagePreview.ts \
  --bundle --platform=node --format=esm \
  --outfile="$TMP_DIR/messagePreview.mjs"
node "$TMP_DIR/verify-message-preview.mjs"
```

(Use the same fixed `$TMP_DIR` path in both commands.)

Expected: `OK: <N> helper cases passed` (all assertions pass). Do not omit `--platform=node`; without it esbuild selects the browser parser and the script produces false `undefined` results.

- [ ] **Step 5: Run helper-level quality checks**

Run:

```bash
npx prettier --check src/app/utils/messagePreview.ts
npx eslint src/app/utils/messagePreview.ts
npx tsc --noEmit
```

Expected: all pass with 0 errors and 0 warnings for the new helper; `tsc` exits 0.

- [ ] **Step 6: Clean up the temporary verification directory**

Run:

```bash
rm -rf "$TMP_DIR"
```

(Use the same fixed `$TMP_DIR` path chosen in Step 1.)

Expected: temp directory and both temporary `.mjs` files are removed; nothing added to git.

- [ ] **Step 7: Commit the helper**

```bash
git add src/app/utils/messagePreview.ts
git commit -m "feat(preview): add formatted_body plain-text extractor"
```

---

### Task 2: Integrate helper into `useRoomLastMessage` and update changelog

**Files:**

- Modify: `src/app/hooks/useRoomLastMessage.ts`
- Modify: `CINNY_TG_MOD_CHANGELOG.md`

**Interfaces:**

- Consumes: `formattedBodyToPreviewText(formattedBody: unknown): string | undefined` from Task 1.
- Produces: updated `formatMessageBody` behavior used by `extractMessageInfo`; existing `LastMessageInfo` and hook return type unchanged.

- [ ] **Step 1: Update `formatMessageBody` in `src/app/hooks/useRoomLastMessage.ts`**

Keep the existing placeholder order exactly as in current code:

1. `m.image` → `'📷 Фото'`
2. `m.video` → `'🎥 Видео'`
3. `m.audio` → `'🎵 Аудио'`
4. `m.file` → `'📎 Файл'`
5. `m.location` → `'📍 Геолокация'`
6. `event.type === 'm.sticker'` → `'Стикер'`

Then:

- Read `content?.body`; if it is a string containing at least one non-whitespace character (`/\S/.test(body)`), return it unchanged (existing `extractMessageInfo` still applies `.replace(/\n/g, ' ')`).
- Otherwise return `formattedBodyToPreviewText(content?.formatted_body)`.
- Do not change the encrypted branch: after decryption it still calls `formatMessageBody(decrypted)`, and if the result is falsy it still falls back to `'🔒 Зашифрованное сообщение'`.

- [ ] **Step 2: Add changelog entry to `CINNY_TG_MOD_CHANGELOG.md`**

Add a short subsection under the current v5.0.3 area (or at the top of the changelog if that area is no longer suitable) describing that the room-list Telegram preview now falls back to `formatted_body` when `body` is absent/empty/whitespace/non-string, strips HTML safely, removes hidden/service content, normalizes whitespace, and mentions the touched files (`src/app/utils/messagePreview.ts`, `src/app/hooks/useRoomLastMessage.ts`).

- [ ] **Step 3: Run hook-level quality checks**

Run:

```bash
npx prettier --check src/app/utils/messagePreview.ts src/app/hooks/useRoomLastMessage.ts
npx eslint src/app/utils/messagePreview.ts
npx eslint src/app/hooks/useRoomLastMessage.ts
npx tsc --noEmit
```

Expected:

- Prettier passes for both files.
- `eslint src/app/utils/messagePreview.ts` has 0 errors and 0 warnings.
- `eslint src/app/hooks/useRoomLastMessage.ts` has no new errors or warnings beyond the known baseline: 2 errors (`arrow-body-style` in `isRedacted`, `prefer-destructuring` for `timeline.batch.read.messages.events`) and 1 warning (`@typescript-eslint/no-explicit-any`). Do not fix unrelated baseline issues.
- `tsc --noEmit` exits 0.

- [ ] **Step 4: Commit the integration and changelog**

```bash
git add src/app/hooks/useRoomLastMessage.ts CINNY_TG_MOD_CHANGELOG.md
git commit -m "feat(preview): fall back to formatted_body in room list previews"
```

---

### Task 3: Full web verification and manual smoke test

**Files:** none (verification only; do not commit temporary artifacts).

**Interfaces:**

- Consumes: implementation from Tasks 1–2.
- Produces: verified web build and documented manual check results.

- [ ] **Step 1: Run the full fork gate**

Run:

```bash
./scripts/check-fork.sh
```

Expected: all 4 gates pass — no `matrix-js-sdk` imports, no conflict markers, `tsc --noEmit` 0 errors, production `npm run build` succeeds.

- [ ] **Step 2: Verify no temporary or untracked artifacts remain**

Run:

```bash
git status --short
```

Expected: working tree clean after Task 1–2 commits; no temporary scripts, bundles, or unrelated changes.

- [ ] **Step 3: Manually verify integration-level cases in the running web app**

Start the dev server (`npm start`), then check spec §5.2 cases:

- Send/inject a test event with `body: ''` and `formatted_body: '<p>Hello</p><p>World</p>'` (via DevTools/homeserver API, no committed test code) and confirm the room-list preview shows `Hello World`.
- Confirm ordinary `body` still wins over `formatted_body`.
- Confirm media placeholders (`m.image`, etc.) and sticker placeholder still appear.
- Confirm whitespace-only `body`, redacted message, and encrypted-message regression behavior match spec §5.2. If the homeserver rejects a malformed non-string `body` event, confirm that case via the helper-level script or DevTools injection instead.
- If manual UI verification requires owner credentials or interaction unavailable to the agent, stop and report the exact remaining checks; do not claim completion.

---

### Task 4: Desktop submodule sync and build

**Files:**

- Modify: `cinny-desktop/cinny` submodule pointer (commit it in `cinny-desktop`)
- Generated build artifacts (not committed): `CinnyT.app`, `CinnyT_5.0.3_aarch64.dmg`

**Interfaces:**

- Consumes: committed web implementation from Tasks 1–2.
- Produces: updated desktop submodule pointer, successful desktop build, verified artifacts.

- [ ] **Step 1: Update the `cinny` submodule to the web implementation commit**

In `/Users/spikalov/Проекты/Matrix/cinny-desktop`:

- Restore generated submodule `config.json` if it is dirty from a previous Tauri run: `git -C cinny checkout -- config.json`.
- If the web commit is available on `origin`, fetch `origin/dev`; otherwise fetch from the local web repo (`git -C cinny fetch /Users/spikalov/Проекты/Matrix/cinny dev`).
- Check out the implementation commit (the commit from Task 2) in `cinny`.

Expected: `git -C cinny log --oneline -1` shows the web implementation commit.

- [ ] **Step 2: Build desktop**

Run in `/Users/spikalov/Проекты/Matrix/cinny-desktop`:

```bash
npm run tauri build
```

Expected: build succeeds and produces:

- `src-tauri/target/release/bundle/macos/CinnyT.app`
- `src-tauri/target/release/bundle/dmg/CinnyT_5.0.3_aarch64.dmg`

If `bundle_dmg.sh` fails, follow `AGENTS.md` §5 / desktop `AGENTS.md` §5 cleanup procedure (unmount stale dmg volumes, remove `rw.*.dmg`) and retry. Verify both artifacts exist before continuing.

- [ ] **Step 3: Verify preview in the running desktop app**

Launch `CinnyT.app` and check the same formatted-body preview behavior (spec §6.7) in the desktop UI. If interactive verification is unavailable to the agent, report the exact remaining owner check; do not claim it was verified.

- [ ] **Step 4: Commit desktop submodule update**

```bash
git add cinny
git commit -m "chore: обновить submodule cinny — formatted_body fallback в превью"
```

Do not commit `cinny/config.json` inside the submodule (it is generated by `npm run tauri`). Do not push unless the owner asks.

---

### Task 5: Final independent review on DeepSeek V4 Pro and cleanup

**Files:** none (review and cleanup only).

**Interfaces:**

- Consumes: commits and verification outputs from Tasks 1–4.
- Produces: final review verdict, fixed issues if any, clean workspace, final report.

- [ ] **Step 1: Dispatch a fresh independent reviewer on DeepSeek V4 Pro**

Give the reviewer the spec path, plan path, full git diff for both repos, and all check outputs. Require English communication and a verdict classifying findings as CRITICAL / MAJOR / MINOR against spec §4–§6. The reviewer must check: helper rules, precedence, security/robustness, tests, changelog, desktop artifacts, and absence of scope creep.

- [ ] **Step 2: Fix any CRITICAL/MAJOR findings and re-review**

If the reviewer reports CRITICAL or MAJOR issues, dispatch a worker subagent (SubQ Savant 1.4 Free, OpenCode Go) to fix them, re-run affected checks from Tasks 1–4, and re-dispatch the independent reviewer. Repeat until no CRITICAL/MAJOR findings remain. Record any remaining MINOR findings for the owner.

- [ ] **Step 3: Clean up all temporary state**

- Remove all temp scripts/bundles/directories created during implementation.
- Stop dev servers and any background processes started for verification.
- Remove any temporary worktrees if one was used.
- Restore generated `cinny-desktop/cinny/config.json` if dirty after the desktop build, so the submodule is clean.
- Verify `git status --short` is clean in both `/Users/spikalov/Проекты/Matrix/cinny` and `/Users/spikalov/Проекты/Matrix/cinny-desktop` (except any explicitly reported generated artifact state; no untracked temp files).
- Do not leave modified `package.json`/`package-lock.json` dependency changes.

- [ ] **Step 4: Report final summary**

Report: commits created in both repos, checks passed, desktop artifact paths, reviewer verdict, any owner-only manual checks still pending, and confirmation that cleanup is complete.
