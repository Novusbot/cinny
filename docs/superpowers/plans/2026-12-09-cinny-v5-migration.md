# CinnyT v5 Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Safely migrate the CinnyT fork from upstream v4.12.8 to upstream v5.0.1 (Neurone SDK), preserving the Telegram-style UX (unified chat list, previews, relative timestamps, separators, macOS navigation, message selection, forwarding, insert-link, branding), adopting upstream v5 native threads, and achieving a zero-error build and typecheck.

**Architecture:** Staged migration on branch `v5-fork` (created from a clean and type-fixed `v5-baseline`). Each stage carries automated gates (`npx tsc --noEmit`, `npm run build`, forbidden-import scanner `scripts/check-fork.sh`) and specific manual UI verification checklists. No `matrix-js-sdk` imports are permitted in migrated code.

**Tech Stack:** React 18, Vite 5.4, TypeScript 6.0, Neurone Matrix SDK 0.0.9, Jotai 2.6, folds 2.7, @vanilla-extract/css.

**Spec:** `docs/superpowers/specs/2026-12-09-cinny-v5-migration-design.md`  
**Research References:**
- `/private/var/folders/3n/w3nv2z994sngsz2mdnvjdng80000gn/T/opencode/cinny-v5-research/neurone-api.md` (exact API signatures & mapping)
- `/private/var/folders/3n/w3nv2z994sngsz2mdnvjdng80000gn/T/opencode/cinny-v5-research/v5-architecture.md` (component tree & insertion points)

---

## Global Constraints

- **No `matrix-js-sdk`:** Zero imports of `matrix-js-sdk` anywhere in `src/app/` or `src/client/`. All data access must use v5 `ClientContext` (`useClient()`) or v5 hooks (`useRoomsLatestEvent`, `useRoomMembers`, etc.).
- **Minimal Upstream Diff:** Modifications to upstream files must be surgical and marked with comments where non-obvious.
- **Never Break `dev`:** All implementation work takes place on `v5-fork`. The `dev` branch remains untouched until final sign-off.
- **Strict Verification Gates:** Each task must pass `npx tsc --noEmit` and `npm run build`. Never proceed to the next task if typecheck fails.
- **Preserve Branding:** CinnyT branding, author attribution (Sergey Pikalov), and icons from the fork must be preserved.
- **Native Threads First:** Fork features #8, #10, #13, #14, #21 are replaced by upstream native threads; do not re-implement custom thread timelines.

---

## Review Focus

Top 5 failure modes to watch for and guard against:
1. **Decryption lag in previews:** Encrypted messages in `useRoomLastMessage` show raw/placeholder text instead of decrypted content if `ct.decryption` is not observed or called properly.
2. **Virtualizer height mismatch:** Extra padding or separators in `RoomNavItem` causes jitter or clipping in `@tanstack/react-virtual` list in `Home.tsx`.
3. **Double ESC triggering:** Pressing ESC inside a modal closes both the modal and the room if `stopPropagation` and `navigationStack` priority are not strictly handled.
4. **Stale member cache in forward dialog:** Forwarding a message across rooms fails to resolve recipient room or alias if using deleted v4 `mx.getRoom` calls.
5. **Memory leaks in observable subscriptions:** Custom hooks subscribing to `ct.roomTo*` observables must properly unsubscribe in `useEffect` cleanup.

---

## Stage 0: Baseline & Hygiene

### Task 0.1: Clean up dead v4 leftover files in upstream v5.0.1

**Files:**
- Delete: `src/app/components/SpaceChildDirectsProvider.tsx`
- Delete: `src/app/components/SpaceChildRoomsProvider.tsx`

**Interfaces:**
- Consumes: None (both files are unreferenced in v5 codebase and import deleted `useMatrixClient`)
- Produces: Eliminates TS2307 errors

- [ ] **Step 1: Verify files are unreferenced and produce errors**

Run: `git grep -rn "SpaceChildDirectsProvider\|SpaceChildRoomsProvider" src/`
Expected: Only self-definitions in `src/app/components/`

- [ ] **Step 2: Delete dead files**

```bash
git rm src/app/components/SpaceChildDirectsProvider.tsx src/app/components/SpaceChildRoomsProvider.tsx
```

- [ ] **Step 3: Verify TS2307 errors are gone**

Run: `npx tsc --noEmit 2>&1 | grep "TS2307"`
Expected: No TS2307 errors for `useMatrixClient`

- [ ] **Step 4: Commit**

```bash
git commit -m "fix(baseline): remove dead v4 SpaceChild providers importing useMatrixClient"
```

---

### Task 0.2: Fix upstream TypeScript typecheck errors in v5.0.1

**Files:**
- Modify: `src/app/components/image-pack-view/ImagePackContent.tsx:134`
- Modify: `src/app/components/upload-card/CompactUploadCardRenderer.tsx:88`
- Modify: `src/app/components/upload-card/UploadCardRenderer.tsx:40,221`
- Modify: `src/app/features/room/msgContent.ts:74,75,109,110,150,151,172,173`
- Modify: `src/app/features/common-settings/general/RoomAddress.tsx:363`
- Modify: `src/app/components/MembershipFilterMenu.tsx:26`
- Modify: `src/app/components/MemberSortMenu.tsx:22`

**Interfaces:**
- Consumes: `UploadContent` (`File | Blob` in `src/app/utils/matrix.ts:122`)
- Produces: Clean zero-error `tsc --noEmit` baseline

- [ ] **Step 1: Verify current error list**

Run: `npx tsc --noEmit 2>&1 | grep "error TS"`
Expected: 15 remaining type errors

- [ ] **Step 2: Fix `UploadContent.name` in `msgContent.ts`, upload cards, image-pack**

In `msgContent.ts` and upload renderers: `UploadContent` is `File | Blob`. Accessing `.name` fails on `Blob`. Safe helper or narrowing:
```ts
const fileName = 'name' in file ? (file as File).name : 'attachment';
```
Replace direct `file.name` access with `('name' in file ? (file as File).name : undefined)` or fallback string.

- [ ] **Step 3: Fix `RoomAddress.tsx:363` error render**

Change `{error && (` to `{Boolean(error) && (` or `{!!error && (` to satisfy ReactNode type constraint on `unknown`.

- [ ] **Step 4: Fix `MembershipFilterMenu.tsx` and `MemberSortMenu.tsx` argument mismatch**

In `src/app/components/MemberSortMenu.tsx:22`:
Accept `items?: MemberSortItem[]` in `MemberSortMenuProps` or fallback to default sort list so it does not invoke `useMemberSortMenu()` with missing `getName`.
In `src/app/components/MembershipFilterMenu.tsx:26`:
Accept `items?: MembershipFilterItem[]` in `MembershipFilterMenuProps` or provide default fallback.

- [ ] **Step 5: Verify zero typecheck errors**

Run: `npx tsc --noEmit`
Expected: 0 errors (clean exit code 0)

- [ ] **Step 6: Commit**

```bash
git add src/app/components/image-pack-view/ImagePackContent.tsx \
        src/app/components/upload-card/CompactUploadCardRenderer.tsx \
        src/app/components/upload-card/UploadCardRenderer.tsx \
        src/app/features/room/msgContent.ts \
        src/app/features/common-settings/general/RoomAddress.tsx \
        src/app/components/MembershipFilterMenu.tsx \
        src/app/components/MemberSortMenu.tsx
git commit -m "fix(baseline): resolve upstream v5.0.1 TypeScript typecheck errors"
```

---

### Task 0.3: Restore fork configuration and add automated gate script

**Files:**
- Modify: `config.json`
- Create: `scripts/check-fork.sh`

**Interfaces:**
- Consumes: Fork configuration from `dev:config.json`
- Produces: Executable `scripts/check-fork.sh` gate

- [ ] **Step 1: Restore fork `config.json`**

Restore `defaultHomeserver: 1`, homeserver list (`["converser.eu", "matrix.org", "mozilla.org", "unredacted.org", "xmr.se"]`), featured communities, and `hashRouter: { "enabled": true, "basename": "/" }` from `dev:config.json`.

- [ ] **Step 2: Create `scripts/check-fork.sh`**

```bash
#!/usr/bin/env bash
set -eo pipefail

echo "=== Gate 1: Check forbidden matrix-js-sdk imports ==="
if git grep -rn "matrix-js-sdk" src/app/ src/client/ 2>/dev/null; then
  echo "FAIL: matrix-js-sdk imports found in app/client code!"
  exit 1
fi
echo "OK: No matrix-js-sdk imports."

echo "=== Gate 2: Check merge conflict markers ==="
if git grep -rn "<<<<<<<\|>>>>>>>\|=======" src/ 2>/dev/null; then
  echo "FAIL: Conflict markers found!"
  exit 1
fi
echo "OK: No conflict markers."

echo "=== Gate 3: TypeScript typecheck ==="
npx tsc --noEmit
echo "OK: Typecheck passed (0 errors)."

echo "=== Gate 4: Production build ==="
npm run build
echo "OK: Build succeeded."

echo "=== ALL GATES PASSED ==="
```
Make it executable: `chmod +x scripts/check-fork.sh`

- [ ] **Step 3: Run gate script to verify baseline**

Run: `./scripts/check-fork.sh`
Expected: ALL GATES PASSED

- [ ] **Step 4: Commit and branch `v5-fork`**

```bash
git add config.json scripts/check-fork.sh
git commit -m "chore(baseline): restore fork config and add check-fork gate script"
git checkout -b v5-fork
```

---

## Stage 1: Telegram Chat List & Home Feed (Features #2, #3, #4, #5, #6)

### Task 1.1: Unified Home feed (`useHomeRooms.ts` — Feature #2)

**Files:**
- Modify: `src/app/pages/client/home/useHomeRooms.ts`

**Interfaces:**
- Consumes: `allRoomsAtom` (`src/app/state/room-list/roomList`), `mDirectAtom` (`src/app/state/mDirectList`), `useRooms` (`src/app/state/hooks/roomList`)
- Produces: `useHomeRooms(): string[]` returning all non-DM rooms (including space-bound rooms)

- [ ] **Step 1: Check current `useHomeRooms.ts`**

Inspect `src/app/pages/client/home/useHomeRooms.ts`. Notice it uses `useOrphanRooms(ct, allRoomsAtom, mDirects, roomToParents)`.

- [ ] **Step 2: Implement unified room list**

Replace `useOrphanRooms` with `useRooms`:
```ts
import { useAtomValue } from 'jotai';
import { mDirectAtom } from '../../../state/mDirectList';
import { allRoomsAtom } from '../../../state/room-list/roomList';
import { useRooms } from '../../../state/hooks/roomList';
import { useClient } from '../../../hooks/useClient';

export const useHomeRooms = () => {
  const ct = useClient();
  const mDirects = useAtomValue(mDirectAtom);
  const rooms = useRooms(ct, allRoomsAtom, mDirects);
  return rooms;
};
```

- [ ] **Step 3: Verify typecheck & build**

Run: `npx tsc --noEmit && npm run build`
Expected: 0 errors, build success

- [ ] **Step 4: Commit**

```bash
git add src/app/pages/client/home/useHomeRooms.ts
git commit -m "feat(home): unified room list on Home tab (show all rooms, not just orphan)"
```

---

### Task 1.2: Combined DM + Rooms layout in Home (`Home.tsx` — Feature #3)

**Files:**
- Modify: `src/app/pages/client/home/Home.tsx`

**Interfaces:**
- Consumes: `useDirectRooms` (`src/app/state/hooks/roomList`), `useHomeRooms`
- Produces: Dual-section category navigation in Home (`"home|dm"` section above `"home|room"` section)

- [ ] **Step 1: Inspect `Home.tsx` categories**

Note how `Home.tsx:218-421` renders `DEFAULT_CATEGORY_ID = makeNavCategoryId('home', 'room')`.

- [ ] **Step 2: Add direct chats category in `Home.tsx`**

1. Import `useDirectRooms` from `../../../state/hooks/roomList`.
2. Add `const directRooms = useDirectRooms(ct, allRoomsAtom, mDirects);`.
3. Add `DM_CATEGORY_ID = makeNavCategoryId('home', 'dm');`.
4. Render the `CHATS` category before the `ROOMS` category:
   - Header with `RoomNavCategoryButton`: label "Chats" (or "Личные сообщения").
   - Map over `directRooms` with `RoomNavItem showAvatar={true}`.
5. Keep both categories expandable/collapsible via `closedCategories` atom.

- [ ] **Step 3: Verify typecheck & build**

Run: `npx tsc --noEmit && npm run build`
Expected: 0 errors, build success

- [ ] **Step 4: Commit**

```bash
git add src/app/pages/client/home/Home.tsx
git commit -m "feat(home): combine DM chats and group rooms on Home tab"
```

---

### Task 1.3: Port `useRoomLastMessage.ts` to Neurone SDK (Feature #4, #11)

**Files:**
- Create: `src/app/hooks/useRoomLastMessage.ts`

**Interfaces:**
- Consumes:
  - `ct.roomToLatestEvent` / `useRoomsLatestEvent([roomId])`
  - `ct.members.getName(roomId, sender)`
  - `ct.members.getAvatarUrl(roomId, sender)` / `mxcToHttp`
  - `ct.decryption.getDecryptedMessageEvent(roomId, event)`
  - `ct.session.userId`
- Produces:
  ```ts
  export interface LastMessageInfo {
    senderPrefix: string | null;
    senderAvatarUrl: string | null;
    text: string;
    timestamp: Date | null;
  }
  export const useRoomLastMessage: (
    roomId: string,
    isDirect?: boolean
  ) => LastMessageInfo | undefined;
  ```

- [ ] **Step 1: Write `useRoomLastMessage.ts` using v5 APIs**

1. Read latest event for `roomId` via `ct.roomToLatestEvent` or `useRoomsLatestEvent`.
2. Extract text:
   - For `m.text`, `m.emote`, `m.notice`: `content.body`.
   - For `m.room.encrypted`: try `ct.decryption.getDecryptedMessageEvent(roomId, event)`; if decrypted, use `clearEvent.content.body`; else `'🔒 Зашифрованное сообщение'`.
   - For `m.image`: `'📷 Фото'`.
   - For `m.video`: `'🎥 Видео'`.
   - For `m.audio`: `'🎵 Аудио'`.
   - For `m.file`: `'📎 Файл'`.
   - For `m.sticker`: `'Стикер'`.
3. Resolve sender:
   - If `sender === ct.session.userId`: `senderPrefix = 'Вы: '`.
   - Else if `isDirect`: `senderPrefix = null`.
   - Else: `senderPrefix = ct.members.getName(roomId, sender) ?? getMxIdLocalPart(sender)`.
4. Resolve sender avatar:
   - If not direct and not me: `mxcToHttp(baseUrl, ct.members.getAvatarUrl(roomId, sender), useAuth).thumbnail({ width: 32, height: 32 })`.
5. Return `{ senderPrefix, senderAvatarUrl, text, timestamp: new Date(event.origin_server_ts) }`.

- [ ] **Step 2: Verify typecheck**

Run: `npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 3: Commit**

```bash
git add src/app/hooks/useRoomLastMessage.ts
git commit -m "feat(hooks): port useRoomLastMessage to Neurone SDK"
```

---

### Task 1.4: Relative time formatting utility (Feature #6)

**Files:**
- Create: `src/app/utils/formatTime.ts`

**Interfaces:**
- Consumes: JavaScript `Date`
- Produces: `formatLastMessageTime(date: Date | null | undefined): string`

- [ ] **Step 1: Implement `formatLastMessageTime`**

Port logic from `dev:src/app/utils/formatTime.ts`:
- Today: `HH:mm` (24h or locale-aware)
- Yesterday: `'Вчера'`
- Same week: weekday short name (`'Пн'`, `'Вт'`, ...)
- Older: `'DD.MM.YY'` (or `'D MMM'`)

- [ ] **Step 2: Verify typecheck & build**

Run: `npx tsc --noEmit && npm run build`
Expected: 0 errors

- [ ] **Step 3: Commit**

```bash
git add src/app/utils/formatTime.ts
git commit -m "feat(utils): add Telegram-style formatLastMessageTime utility"
```

---

### Task 1.5: Telegram preview & timestamps in `RoomNavItem` (Feature #4, #5, #6)

**Files:**
- Modify: `src/app/features/room-nav/RoomNavItem.tsx`
- Modify: `src/app/features/room-nav/styles.css.ts`

**Interfaces:**
- Consumes: `useRoomLastMessage`, `formatLastMessageTime`, `RoomNavItemProps`
- Produces: 2-line layout in chat list with sender avatar, "Вы:", message preview, and timestamp right-aligned

- [ ] **Step 1: Add styles in `styles.css.ts`**

Add vanilla-extract styles:
- `.RoomTile`: `position: relative`, `padding: 8px 0 10px 0`.
- `.RoomTile::after`: horizontal separator line (`bottom: 0`, `right: 0`, `left: 56px`, `height: 1px`, `background: rgba(128,128,128,0.15)`).
- `.PreviewContainer`: 2-line clamp (`display: -webkit-box`, `-webkit-line-clamp: 2`, `-webkit-box-orient: vertical`, `overflow: hidden`).
- `.SenderAvatar`: 16x16px circle thumbnail with `margin-right: 4px`.
- `.SenderPrefix`: `font-weight: 500`.
- `.PreviewText`: `color: #8E8E93`, `opacity: 0.7`.
- `.TimeColumn`: `display: flex`, `flex-direction: column`, `align-items: flex-end`, `margin-left: auto`.

- [ ] **Step 2: Update `RoomNavItem.tsx` layout**

1. Call `const lastMessage = useRoomLastMessage(roomId, isDirect);`.
2. Wrap content:
   - Left: `RoomAvatar`.
   - Center: Room name (top row) + `lastMessage` (bottom row: sender avatar + prefix + text).
   - Right: formatted timestamp (`formatLastMessageTime(lastMessage?.timestamp)`) + unread badges/indicators.

- [ ] **Step 3: Run gate script**

Run: `./scripts/check-fork.sh`
Expected: ALL GATES PASSED

- [ ] **Step 4: Commit**

```bash
git add src/app/features/room-nav/RoomNavItem.tsx src/app/features/room-nav/styles.css.ts
git commit -m "feat(ui): Telegram-style 2-line preview, avatars, timestamps and separators in RoomNavItem"
```

---

## Stage 2: macOS Navigation & Dialog Stack (Features #1, #16)

### Task 2.1: Navigation state atoms (`src/app/state/navigationStack.ts` — Feature #16)

**Files:**
- Create: `src/app/state/navigationStack.ts`

**Interfaces:**
- Consumes: Jotai `atom`
- Produces:
  ```ts
  export const activeDialogsCountAtom: PrimitiveAtom<number>;
  export const hasOpenDialogsAtom: Atom<boolean>;
  ```

- [ ] **Step 1: Implement `navigationStack.ts`**

```ts
import { atom } from 'jotai';

export const activeDialogsCountAtom = atom<number>(0);
export const hasOpenDialogsAtom = atom<boolean>((get) => get(activeDialogsCountAtom) > 0);
```

- [ ] **Step 2: Verify typecheck**

Run: `npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 3: Commit**

```bash
git add src/app/state/navigationStack.ts
git commit -m "feat(nav): add navigationStack Jotai atoms for declarative dialog tracking"
```

---

### Task 2.2: Dialog stack hooks (`src/app/hooks/useDialogStack.ts` — Feature #16)

**Files:**
- Create: `src/app/hooks/useDialogStack.ts`

**Interfaces:**
- Consumes: `activeDialogsCountAtom`, `hasOpenDialogsAtom`
- Produces:
  ```ts
  export const useDialogStack: () => { mount: () => void; unmount: () => void };
  export const useHasOpenDialogs: () => boolean;
  export const useActiveDialogsCount: () => number;
  ```

- [ ] **Step 1: Implement `useDialogStack.ts`**

Port from `dev:src/app/hooks/useDialogStack.ts`:
- `mount()`: increment `activeDialogsCountAtom`.
- `unmount()`: decrement `activeDialogsCountAtom`.
- Helper hooks to read state.

- [ ] **Step 2: Verify typecheck**

Run: `npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 3: Commit**

```bash
git add src/app/hooks/useDialogStack.ts
git commit -m "feat(nav): add useDialogStack hook for modal registration"
```

---

### Task 2.3: Native macOS navigation hook (`useMacNavigation.ts` — Feature #1)

**Files:**
- Create: `src/app/hooks/useMacNavigation.ts`

**Interfaces:**
- Consumes: `hasOpenDialogsAtom`, macOS trackpad horizontal wheel events
- Produces: `useMacNavigation(onNavigateBack: () => void): void`

- [ ] **Step 1: Implement `useMacNavigation.ts`**

Port gesture detection:
- Detect macOS platform (`isMacOS` from `src/app/utils/user-agent`).
- Intercept horizontal wheel events (`deltaX` threshold).
- If `hasOpenDialogs`: dispatch `Escape` key event to active focus trap.
- Else: invoke `onNavigateBack()`.

- [ ] **Step 2: Verify typecheck**

Run: `npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 3: Commit**

```bash
git add src/app/hooks/useMacNavigation.ts
git commit -m "feat(nav): add useMacNavigation hook for macOS swipe back gestures"
```

---

### Task 2.4: Hierarchical ESC & navigation in `Room.tsx` (Feature #1)

**Files:**
- Modify: `src/app/features/room/Room.tsx`

**Interfaces:**
- Consumes: `useMacNavigation`, `hasOpenDialogsAtom`, `timeline.activeThread`, `timeline.closeThread()`, `useNavigate`
- Produces: 3-priority ESC handling:
  - Priority 1: Modals/dialogs open → let modal's own ESC close it (return early).
  - Priority 2: Thread open (`activeThread`) → close thread.
  - Priority 3: Room open → navigate to Home (`/home/`).

- [ ] **Step 1: Wire hierarchical ESC in `Room.tsx`**

1. Read `hasOpenDialogs = useAtomValue(hasOpenDialogsAtom);`.
2. Read `activeThread = useObservableValue(timeline.activeThread);`.
3. In `useKeyDown` ESC handler:
   - If `hasOpenDialogs`: return (modal handles it).
   - Else if `activeThread`: `timeline.closeThread(); return;`.
   - Else: `navigate('/home/'); return;`.
4. Attach `useMacNavigation` calling the same back-hierarchy logic.

- [ ] **Step 2: Run gate script**

Run: `./scripts/check-fork.sh`
Expected: ALL GATES PASSED

- [ ] **Step 3: Commit**

```bash
git add src/app/features/room/Room.tsx
git commit -m "feat(room): hierarchical ESC and macOS gesture navigation in Room"
```

---

## Stage 3: Message Actions (Features #7, #12, #15, #23, #24)

### Task 3.1: Insert link dialog & Cmd+K in editor (Feature #12, #15)

**Files:**
- Create: `src/app/features/insert-link-dialog/InsertLinkDialog.tsx`
- Create: `src/app/features/insert-link-dialog/index.ts`
- Create: `src/app/state/insertLinkDialog.ts`
- Create: `src/app/state/hooks/insertLinkDialog.ts`
- Modify: `src/app/features/room/RoomInput.tsx`

**Interfaces:**
- Consumes: Slate `Editor`, `useDialogStack`
- Produces: Cmd+K / Ctrl+K modal inserting `[text](url)` markdown into the Slate composer

- [ ] **Step 1: Port `insertLinkDialog` state & dialog component**

Port `InsertLinkDialog.tsx` using `folds` UI (`Dialog`, `Input`, `Button`). Register dialog in `useDialogStack().mount()`.

- [ ] **Step 2: Intercept Cmd+K in `RoomInput.tsx`**

In `RoomInput.tsx` Slate `onKeyDown`:
If `isKeyHotkey('mod+k', evt)`:
- Extract selected text: `Editor.string(editor, editor.selection)`.
- Open `insertLinkDialog` with initial text.
- `evt.preventDefault()`.

- [ ] **Step 3: Verify typecheck & build**

Run: `npx tsc --noEmit && npm run build`
Expected: 0 errors

- [ ] **Step 4: Commit**

```bash
git add src/app/features/insert-link-dialog/ \
        src/app/state/insertLinkDialog.ts \
        src/app/state/hooks/insertLinkDialog.ts \
        src/app/features/room/RoomInput.tsx
git commit -m "feat(editor): add InsertLinkDialog and Cmd+K shortcut in RoomInput"
```

---

### Task 3.2: Message selection state and selection bar (Feature #23)

**Files:**
- Create: `src/app/state/messageSelection.ts`
- Create: `src/app/state/hooks/messageSelection.ts`
- Create: `src/app/features/room/MessageSelectionBar.tsx`
- Modify: `src/app/features/room/RoomView.tsx`

**Interfaces:**
- Consumes: `useDialogStack`, Jotai atoms
- Produces: Multi-select message state and bottom action bar (Forward batch / Delete batch / Cancel)

- [ ] **Step 1: Create `messageSelection.ts` atoms**

Atoms for `selectedEventIdsAtom: Set<string>`, `isSelectionModeAtom: boolean`.

- [ ] **Step 2: Implement `MessageSelectionBar.tsx`**

Bottom bar with:
- Selected count: "Выбрано: {count}".
- "Переслать" button (triggers batch forward).
- "Удалить" button (triggers batch delete).
- "Отмена" button (clears selection).
- ESC / swipe priority 2 closes selection mode.

- [ ] **Step 3: Integrate into `RoomView.tsx`**

When `isSelectionMode` is active: show `MessageSelectionBar` in place of `RoomInput`.

- [ ] **Step 4: Verify typecheck & build**

Run: `npx tsc --noEmit && npm run build`
Expected: 0 errors

- [ ] **Step 5: Commit**

```bash
git add src/app/state/messageSelection.ts \
        src/app/state/hooks/messageSelection.ts \
        src/app/features/room/MessageSelectionBar.tsx \
        src/app/features/room/RoomView.tsx
git commit -m "feat(room): message selection state and MessageSelectionBar"
```

---

### Task 3.3: Selection checkboxes and menu action in `Message.tsx` (Feature #23)

**Files:**
- Modify: `src/app/features/room/message/Message.tsx`
- Modify: `src/app/features/room/message/styles.css.ts`

**Interfaces:**
- Consumes: `messageSelection` atom
- Produces: "Выбрать" action in message context menu and checkboxes next to messages when selection mode is active

- [ ] **Step 1: Add "Выбрать" to message context menu**

In `Message.tsx`: add `MenuItem` "Выбрать" (`Icons.Check`) that toggles `isSelectionMode` and adds current `event.event_id` to selected set.

- [ ] **Step 2: Render selection checkbox**

When `isSelectionMode`: render checkbox (`<Checkbox checked={isSelected} onChange={toggle} />`) on the left side of each message. Clicking message row toggles selection.

- [ ] **Step 3: Verify typecheck & build**

Run: `npx tsc --noEmit && npm run build`
Expected: 0 errors

- [ ] **Step 4: Commit**

```bash
git add src/app/features/room/message/Message.tsx src/app/features/room/message/styles.css.ts
git commit -m "feat(message): add 'Выбрать' menu item and selection checkboxes to Message"
```

---

### Task 3.4: Port Forward Dialog to Neurone (Feature #7, #24)

**Files:**
- Create: `src/app/features/forward-dialog/ForwardDialog.tsx`
- Create: `src/app/features/forward-dialog/ForwardDialog.css.ts`
- Create: `src/app/features/forward-dialog/forwardHeader.ts`
- Create: `src/app/features/forward-dialog/index.ts`
- Create: `src/app/state/forwardDialog.ts`
- Create: `src/app/state/hooks/forwardDialog.ts`
- Modify: `src/app/pages/Router.tsx` (mount `ForwardDialogRenderer` as global router sibling)

**Interfaces:**
- Consumes:
  - `ct.rooms.join` (list of joined rooms for destination search)
  - `ct.roomToTimeline` (send message to destination room)
  - `ct.getTxnId()`
- Produces: Modal dialog to pick destination room(s), optionally add a comment, and forward message(s) with "Переслано от ..." header

- [ ] **Step 1: Implement `forwardHeader.ts`**

Pure function `buildForwardHeader(senderName: string, originalRoomName?: string): string` generating Markdown quote/header.

- [ ] **Step 2: Implement `ForwardDialog.tsx` using v5 APIs**

1. Room search using `ct.rooms.join` + `ct.roomToName`.
2. Multi-room selection.
3. Sending via `destinationTimeline.sendMessage(...)`.
4. Register in `useDialogStack().mount()`.

- [ ] **Step 3: Mount `ForwardDialogRenderer` in `Router.tsx`**

Mount `<ForwardDialogRenderer />` inside `ClientLayout` router siblings alongside `SearchModalRenderer`.

- [ ] **Step 4: Add "Переслать" item in `Message.tsx` menu**

In `Message.tsx`: add `MenuItem` "Переслать" (`Icons.ArrowRight`) calling `openForwardDialog(event)`.

- [ ] **Step 5: Run gate script**

Run: `./scripts/check-fork.sh`
Expected: ALL GATES PASSED

- [ ] **Step 6: Commit**

```bash
git add src/app/features/forward-dialog/ \
        src/app/state/forwardDialog.ts \
        src/app/state/hooks/forwardDialog.ts \
        src/app/pages/Router.tsx \
        src/app/features/room/message/Message.tsx
git commit -m "feat(forward): port ForwardDialog and forward message actions to v5"
```

---

## Stage 4: Search & Extras (Features #18, #19, #20, #22, #11, #17)

### Task 4.1: Contextual Cmd+F search (Feature #18, #19)

**Files:**
- Modify: `src/app/features/search/Search.tsx`
- Modify: `src/app/features/room/Room.tsx`

**Interfaces:**
- Consumes: Room context, keyboard shortcuts
- Produces: Cmd+F opens room-scoped search when in a room; ESC closes search overlay

- [ ] **Step 1: Wire Cmd+F in `Room.tsx`**

When in room: `mod+f` navigates to room search or opens room message search overlay. ESC dismisses it.

- [ ] **Step 2: Verify typecheck & build**

Run: `npx tsc --noEmit && npm run build`
Expected: 0 errors

- [ ] **Step 3: Commit**

```bash
git add src/app/features/search/Search.tsx src/app/features/room/Room.tsx
git commit -m "feat(search): contextual Cmd+F search within room and ESC dismissal"
```

---

### Task 4.2: Pinned chats support (Feature #20)

**Files:**
- Create: `src/app/state/pinnedRooms.ts`
- Create: `src/app/state/hooks/pinnedRooms.ts`
- Modify: `src/app/features/room-nav/RoomNavItem.tsx`
- Modify: `src/app/pages/client/home/Home.tsx`

**Interfaces:**
- Consumes: Account data / local storage for pinned room IDs
- Produces: Pin/unpin chat action, pinned pin icon in `RoomNavItem`, pinned rooms sorted to top of list

- [ ] **Step 1: Implement `pinnedRooms.ts` state**

Jotai atom stored in localStorage / account data tracking `Set<string>` of pinned room IDs.

- [ ] **Step 2: Sort pinned rooms to top in `Home.tsx`**

Sort comparator places pinned rooms first, then by latest message activity.

- [ ] **Step 3: Add pin/unpin to `RoomNavItemMenu`**

Add "Закрепить" / "Открепить" menu item in `RoomNavItemMenu`.

- [ ] **Step 4: Verify typecheck & build**

Run: `npx tsc --noEmit && npm run build`
Expected: 0 errors

- [ ] **Step 5: Commit**

```bash
git add src/app/state/pinnedRooms.ts \
        src/app/state/hooks/pinnedRooms.ts \
        src/app/features/room-nav/RoomNavItem.tsx \
        src/app/pages/client/home/Home.tsx
git commit -m "feat(chat): support pinning chats to top of list with pin icon"
```

---

### Task 4.3: People search by `@` prefix (Feature #22)

**Files:**
- Create: `src/app/features/search/PeopleSearch.tsx`
- Create: `src/app/hooks/useUserDirectorySearch.ts`
- Modify: `src/app/features/search/Search.tsx`

**Interfaces:**
- Consumes: `ct.requestAuthJSON` calling `/_matrix/client/v3/user_directory/search`
- Produces: Search results for Matrix users by `@` prefix, with button to start new direct chat

- [ ] **Step 1: Implement `useUserDirectorySearch.ts`**

Hook calling Matrix User Directory endpoint via `ct.requestAuthJSON` with debouncing.

- [ ] **Step 2: Integrate into `Search.tsx`**

When query starts with `@`: display user directory search results with user avatars and display names.

- [ ] **Step 3: Verify typecheck & build**

Run: `npx tsc --noEmit && npm run build`
Expected: 0 errors

- [ ] **Step 4: Commit**

```bash
git add src/app/features/search/PeopleSearch.tsx \
        src/app/hooks/useUserDirectorySearch.ts \
        src/app/features/search/Search.tsx
git commit -m "feat(search): add homeserver people search by @ prefix"
```

---

### Task 4.4: Markdown link parentheses parser check and fix (Feature #17)

**Files:**
- Modify: `src/app/plugins/markdown/inline/rules.ts`

**Interfaces:**
- Consumes: Markdown link inline parser rule
- Produces: Correct parsing of URLs containing matched parentheses (e.g. Wikipedia links `[title](https://en.wikipedia.org/wiki/Foo_(bar))`)

- [ ] **Step 1: Compare link regex with fork fix**

Inspect `src/app/plugins/markdown/inline/rules.ts` in v5 vs `dev:src/app/plugins/markdown/inline/rules.ts`. Apply balanced parentheses support if upstream does not handle nested parens.

- [ ] **Step 2: Run gate script**

Run: `./scripts/check-fork.sh`
Expected: ALL GATES PASSED

- [ ] **Step 3: Commit**

```bash
git add src/app/plugins/markdown/inline/rules.ts
git commit -m "fix(markdown): support balanced parentheses in link URLs"
```

---

## Stage 5: Final Review, Branding, Cleanup & Release Preparation

### Task 5.1: Purge stale v4 files and verify zero `matrix-js-sdk` references

**Files:**
- Scan: entire repository

**Interfaces:**
- Consumes: Git working tree
- Produces: 100% clean repository with zero stale files and zero `matrix-js-sdk` references

- [ ] **Step 1: Run forbidden import check**

Run: `git grep -rn "matrix-js-sdk" src/`
Expected: Zero results

- [ ] **Step 2: Remove any untracked or leftover v4 files**

Check `git status --short` for any stray files.

- [ ] **Step 3: Commit if any cleanup was performed**

```bash
git commit -m "chore(cleanup): remove all remaining v4 references and verify clean tree"
```

---

### Task 5.2: Restore CinnyT branding, author attribution, and changelog

**Files:**
- Modify: `src/app/features/settings/about/About.tsx`
- Modify: `src/app/pages/client/WelcomePage.tsx`
- Modify: `src/app/components/auth-layout/AuthLayout.tsx`
- Modify: `index.html`
- Modify: `CINNY_TG_MOD_CHANGELOG.md`
- Modify: `package.json` (`"version": "5.0.1"`)

**Interfaces:**
- Consumes: Fork branding and changelog
- Produces: CinnyT branding visible in UI, author Sergey Pikalov in About, changelog updated for v5.0.1

- [ ] **Step 1: Update branding in `About.tsx`, `WelcomePage.tsx`, `AuthLayout.tsx`**

- Name: CinnyT
- Author: Sergey Pikalov (@sfpikalov)
- Version: 5.0.1-tg.1

- [ ] **Step 2: Document v5 migration in `CINNY_TG_MOD_CHANGELOG.md`**

Add section documenting migration to v5.0.1 (Neurone SDK), native threads adoption, and feature status.

- [ ] **Step 3: Run full gate script**

Run: `./scripts/check-fork.sh`
Expected: ALL GATES PASSED

- [ ] **Step 4: Commit**

```bash
git add src/app/features/settings/about/About.tsx \
        src/app/pages/client/WelcomePage.tsx \
        src/app/components/auth-layout/AuthLayout.tsx \
        index.html \
        CINNY_TG_MOD_CHANGELOG.md \
        package.json
git commit -m "chore(release): restore CinnyT branding and document v5.0.1 migration in changelog"
```

---

### Task 5.3: End-to-end smoke test & final review

**Files:**
- Verification only

- [ ] **Step 1: Run all automated gates**

Run: `./scripts/check-fork.sh`
Expected: ALL GATES PASSED

- [ ] **Step 2: Run dev server for manual verification**

Run: `npm start`
Verify in browser:
1. Login with credentials on homeserver (`converser.eu`).
2. Home tab displays all rooms (both Space-bound and orphan).
3. "Chats" category displays DM conversations above "Rooms".
4. Last message previews display sender avatar, "Вы:" prefix for self, two-line clamp, relative timestamp on the right, and separator lines.
5. Opening a room and pressing ESC navigates back to Home.
6. Opening a thread and pressing ESC closes the thread (does not navigate Home).
7. Right-clicking a message shows "Выбрать" and "Переслать".
8. Message selection mode displays checkboxes and bottom action bar.
9. Forward dialog opens, allows searching recipient rooms, and sends.
10. Pressing Cmd+K in message editor opens link insertion dialog.
11. Native threads show reply count chips and open thread timeline correctly.
12. About settings screen displays CinnyT, author Sergey Pikalov, and version.

- [ ] **Step 3: Final development branch completion**

Tag the release:
```bash
git tag v5.0.1-tg.1
```
The branch `v5-fork` is now ready to be merged into `dev` when confirmed by the user.

---

## Stage 6: Desktop Submodule Sync (Separate Plan, Post-Web Acceptance)

Following AGENTS.md rules:
1. Submodule in `cinny-desktop/cinny` pinned to tag `v5.0.1-tg.1`.
2. Update versions in `cinny-desktop/src-tauri/Cargo.toml` and `tauri.conf.json` to `5.0.1`.
3. Verify local macOS desktop build: `npm run tauri build`.
4. Trigger Windows CI build on GitHub Actions.
