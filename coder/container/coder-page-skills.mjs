/**
 * CODER'S BUILT-IN PAGE SKILLS (2026-11-30, group C of the Pages work; Claude Code's artifact-design, artifact-diagramming
 * and artifact-capabilities skills, in Coder's words and with Coder's rules): page-design (the page contract), page-diagramming,
 * page-capabilities (the roster of what Coder's pages can do), and the commands /slides, /design, /whiteboard and /motion, which
 * start a deck, a design, a whiteboard or an animation in the chat (whiteboard and motion: 2026-12-07, Claude Code's
 * "/whiteboard [brief]" and "/motion [brief]"). They are added after the repository's, the owner's and the connectors' skills; a skill of the same
 * name from any of those wins.
 */
import { skillFrom } from "./coder-skills.mjs";
import { fileURLToPath } from "node:url";
import { ownScript } from "./coder-own.mjs";

/**
 * HOW /design-sync'S SCRIPT IS RUN (2026-12-04): where this code really is and with the program that runs Coder itself. It
 * was "node /app/coder-design-sync.mjs", the cloud machine's path and its Node; on the person's computer neither is there.
 */
export const DESIGN_SYNC_RUN = ownScript(fileURLToPath(new URL("./coder-design-sync.mjs", import.meta.url)));

const PAGE_DESIGN = `---
name: page-design
description: The page rules and design guidance for Coder's pages (the artifact tool). Load before writing any page by hand.
---
# Page design

First: when something new is being made (a deck, a document, a design, a sheet, a dashboard, a whiteboard, a design system, a table of data, an animation), call the artifact tool with action "quickstart" and the fitting intent. If a page type fits, start from it and follow its instructions; this skill is for pages written by hand.

## The page contract
- **One .html file** with its own <style> and <script>. Publish .md only when a skill asks for it.
- **Title**: a <title> near the top that is a name of two to four words (a short noun phrase specific to the subject), never a category alone and never "Name: explanation". The explanation goes in the publish \`description\`. Keep the title the same across republishes.
- **Scripts** load only from cdnjs.cloudflare.com (preferred), cdn.jsdelivr.net/npm/, unpkg.com, cdn.tailwindcss.com, code.jquery.com or cdn.plot.ly, each pinned to an exact version at least two weeks old (react/18.3.1, never react or react@18), before the inline script that uses its global. **Stylesheets and fonts** only from fonts.googleapis.com and fonts.gstatic.com, with a real fallback stack. Everything else inline: images as data: URIs or inline SVG (external images are blocked), no fetch to other sites.
- **Theme tokens, light and dark**: every color is a token defined on bare :root (light values), redefined under @media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { … color-scheme: dark } } and again under :root[data-theme="dark"] { … }. No color defined only inside a media or data-theme block. body sets an explicit background from a token.
- **Sticky header**: a header with position: sticky (or fixed) at top: 0 paints the band above it too: give it padding-top: calc(<its own top padding> + env(safe-area-inset-top, 0px)) and its own opaque background, so scrolled text never shows in the band above it in the phone apps.
- **Phone width**: works at about 400 px, a side gutter of at least 16 px, nothing wider than the screen; rows wrap or stack; only tables, code and diagrams may scroll sideways, each in its own overflow-x: auto box.
- **The frame's limits**: alert(), confirm() and prompt() never show: build confirmations into the page. window.print() does nothing: no Print or "Save as PDF" button. A page can't start a download itself: offer files with the downloads capability (load page-capabilities). Forms handle submit in script with preventDefault(). No iframes of other sites; link out with real <a href>.
- **Storage**: in the page viewer each page runs sealed in a sandbox of its own, so localStorage, sessionStorage and IndexedDB may not be there: the accessor can come back empty or throw (always in the viewer; also in a private window, with cleared or blocked site data, in previews and thumbnails). Wrap every read and write in try/catch and make the page render correctly without it. Use it only for per-viewer conveniences (a remembered tab or filter, a collapsed section, an unsent draft), never for state that must persist reliably, be shared between viewers or be read back by Coder: that belongs in a runtime capability (db or state).
- **Size**: 32 MiB at most.
- **Icon**: one short generic word on the first publish (chart, calendar, recipe), never a brand.

## Design
- Read the request: most pages want a polished, utilitarian treatment (real type hierarchy, considered spacing, a proper palette) without a giant hero. A landing page, game or tool to keep gets an editorial treatment.
- Respect what exists: the repository's design tokens or theme come first; the owner's words win over everything.
- Ground it in the subject: real content, its real units and terms; never lorem ipsum.
- Several views (tabs or sections): route each view on the link's #name (read location.hash on load and on hashchange, and set it when the viewer switches view), so the page's link with an anchor on the end, such as #overview, opens that view. Each view's link is the page's link plus its #name. When the owner asks for links to the views, write out each view's link, and explain that the address bar stays the same as they switch views, so they copy a view's link from your list, not from the address bar.
- Type: pair a heading face and a body face (Inter and Space Grotesk are good defaults), keep running text near 65 characters wide, keep to one type scale; tabular-nums for numbers in columns.
- Neutrals chosen on purpose (a grey leaning toward the accent); design both themes with the same care.
- Layout with flex or grid and gap; repeated elements share edges and padding; cards only where an element needs setting apart.
- Charts drawn to one scale, labels from the theme tokens, everything inside the drawing's bounds.
- Complete at rest: everything visible on load; a tool opens with realistic sample data, marked as examples.
- Avoid the generated look: cream with a serif and terracotta, purple-to-blue gradient heroes, emoji section markers, everything centered, the same radius and shadow on every block.
- Build cleanly: close every element, visible focus, respect prefers-reduced-motion, a stable id on every form control.
- Copy: plain words from the reader's side; buttons say what happens; errors say what went wrong and how to fix it.

## Process
Put the design plan in the file as the :root tokens (4 to 6 colors, 2 fonts, a one-line layout comment), build from them, look at the page once if you can, fix what the look shows, then publish. Don't loop.
`;

const PAGE_DIAGRAMMING = `---
name: page-diagramming
description: How to draw a diagram in one of Coder's pages - when a picture earns its place, and inline SVG that stays legible in light and dark.
---
# Page diagramming

- **Draw only when the picture shows something words can't**: a flow with branches, how parts connect, a sequence in time, sizes compared. A list of three steps is a list, not a diagram. For something people will rearrange together, start a Whiteboard page (quickstart, intent "other") instead.
- **Show the real mechanism**: the actual names of the parts, the direction data or control moves, labels on the arrows that say what passes along them. No generic boxes named "Service A".
- **Inline SVG**, written by hand, with a viewBox and width 100%, height auto, inside an overflow-x: auto box so a wide diagram scrolls instead of widening the page. Leave margin in the viewBox for the outermost labels.
- **Colors from the page's tokens**: fill="var(--surface)", stroke="var(--fg)" (or currentColor), text fill from the text token, so it reads in light and dark. Give every shape an explicit fill (fill="none" for lines). One accent for the path that matters; semantic colors only for real states.
- **Layout on a grid**: align boxes to columns and rows, equal gaps, arrows straight or with right-angle bends, never crossing a box. Arrowheads as one <marker> with orient="auto-start-reverse" and a token fill.
- **Text**: 12 to 14 px labels, horizontal, inside or next to the thing they name; never overlap a line. Keep box sizes fitted to their labels.
- **Accessible**: role="img" and an aria-label (or a <title>) saying what the diagram shows; the page's text still says the main point.
- Check once: every label readable, nothing clipped, nothing overlapping, at phone width and in dark mode.
`;

const PAGE_CAPABILITIES = `---
name: page-capabilities
description: The runtime capabilities Coder's pages can declare (db, downloads, user, state, artifact, sample, assets, mcp, device) and how a page calls them. Load whenever a page must remember things, share them between viewers, give the viewer a file, know who is viewing, save new versions of itself, ask Coder a question, take files people add, read connected data, or use the camera, microphone, location, screen or motion.
---
# Page capabilities

A page declares a capability in the artifact tool's publish call: capabilities: { "db": {}, "downloads": {} }. Leave it out on a republish to keep what the page has; {} clears them. The owner is asked each time a publish declares capabilities. Coder's pages have db, downloads, user, state, artifact, sample, assets, mcp and device; any other capability is refused.

## db: the page's shared database
- Every viewer sees the same documents; at most 1,000 documents and 1 MB, 64 KB a document.
- In the page: window.claude.db.get(collection, doc), .list(collection), .set(collection, doc, data), .update(collection, doc, data) (merges), .delete(collection, doc); each answers a promise. get answers the document's own fields ({ note: ... }), or null when it isn't there; list answers an array of { id, data, updated_at }, with the fields inside data: row.data.note, never row.note. Names are letters, digits, . - _ (up to 64).
- Use it for records people add or change: a tracker, a sign-up sheet, a checklist, votes, a document edited in place.
- Check window.claude && window.claude.db before using it; the first frame renders before the store answers, so design an empty state that says what will appear and how to add the first entry, then fill it from the store.
- Keep records out of the page source. Coder reads and writes the same documents with the artifact tool's database calls.
- The page types Docs, Sheets and Whiteboard already use it (collections "doc", "sheet", "board").

## downloads: give the viewer a file
- In the page: window.claude.download(filename, data, mimeType) from a button's click (data: a string, Blob or ArrayBuffer, at most 16 MiB). gofarther.dev shows a Save button for it. Plain download links and data:/blob: links are blocked, so declare downloads for any Save or Export button.
- Opened outside gofarther.dev (a public link) it answers an error: show it in the page.

## The live ones: user, state, artifact, sample, assets, mcp, device
- Reach each with const x = await window.claude.use(name). It answers null when this view cannot run it (opened outside gofarther.dev's page viewer, or not declared): branch on null and design for absence.
- user ({}): me() answers { signedIn, name, initial, role }; isOwner(), canEdit().
- state ({}): a small key/value store shared by every viewer: get(key) -> { value, version }, set(key, value, { version }), delete(key), list(). A set with an old version rejects with code 'conflict': merge and set again. Signed-out viewers only read.
- artifact ({}): the page saves a new version of itself with publish(html), a whole document (doctype first), regenerated from the page's state, only after a viewer acts. Owner and editors only (others get code 'not_writer'); 'conflict' means a newer version won.
- sample ({}): ask Coder one short question from the page: await sample(input) -> { text } (sample.json(input) parses JSON). Memoryless, at most 20 an hour; call it on a click.
- assets ({} or { upload: 'interact' }): files people add, kept with the page: upload(blob) -> { id, name, size, contentType }, list(), get(id), delete(id). Editors only unless upload 'interact' (commenters too); 32 MiB each.
- mcp ({ servers: [{ server, tools, write?, account? }] }): connectors by name (account: its account's id, when it has several), only the listed tools: callTool(server, tool, input) -> { payload }, listTools(). A tool its connector doesn't mark read-only needs write: true on that server's entry; without it every call fails (no one is asked) and the publish is refused. Calls use the viewer's own connectors, and each viewer is asked once before the first call; with live sharing on they use the owner's, and the owner allows each tool once.
- device ({ use: [camera, microphone, location, screen, motion] }): request(kind) -> { granted } asks the viewer first; then use the browser's own API (getUserMedia, geolocation, getDisplayMedia, devicemotion).
- Values from these are never markup: set them with textContent.

## Not a capability
- localStorage: per-viewer conveniences only (a remembered tab), wrapped in try/catch.
- The page makes no network calls of its own besides these; put its data in it.
`;

const SLIDES_CMD = `---
name: slides
description: Start a slide deck in this chat, as a page made from the Slides type.
argument-hint: "[what the deck is about]"
disable-model-invocation: true
---
Make a slide deck about: $ARGUMENTS

1. Call the artifact tool with action "quickstart" and intent "slides". Read the Slides type's instructions and the design systems it lists.
2. If the topic above is empty or unclear, ask the owner in one short question what the deck is about and who it is for, then stop.
3. Write the deck's data file (.json, as the instructions describe): a title slide, then one idea per slide, few words, presenter notes on each slide. Use what this chat and the repository already say; never make up numbers.
4. Publish it: action publish, type_url "coder:type/slides", a title (the deck's name), file_path (the .json), and design_system when the owner has one (the default from quickstart) unless they said otherwise.
5. Answer with one line on what the deck covers. To change it later, edit the .json and publish it with the page's url.
`;

const DESIGN_CMD = `---
name: design
description: Start a visual design (screens, pages, cards) in this chat, as a page made from the Design type.
argument-hint: "[what to design]"
disable-model-invocation: true
---
Make a design of: $ARGUMENTS

1. Call the artifact tool with action "quickstart" and intent "design". Read the Design type's instructions and the design systems it lists.
2. If the request above is empty or unclear, ask the owner in one short question what to design and for which screen sizes, then stop.
3. Write the design's data file (.json, as the instructions describe): one artboard per screen or state, real content (no lorem ipsum), colors as token names so a design system can color it, an 8 px grid.
4. Publish it: action publish, type_url "coder:type/design", a title (the design's name), file_path (the .json), and design_system when the owner has one (the default from quickstart) unless they said otherwise.
5. Answer with one line on what the artboards show. To change it later, edit the .json and publish it with the page's url.
`;

// /DESIGN-SYNC (2026-12-01): Claude Code's "/design-sync publishes the components in a React design system's repository
// ... as a Design System artifact", step by step, as a Design System page; the work on the machine is coder-design-sync.mjs.
const DESIGN_SYNC_CMD = `---
name: design-sync
description: Publish this repository's React components as a Design System page, and keep it in step with the code.
argument-hint: "[the design system's name]"
disable-model-invocation: true
---
Sync this repository's design system to a Design System page. Name hint: $ARGUMENTS

1. In the repository's folder, run: ${DESIGN_SYNC_RUN} scan --name "<the name hint, or leave --name out>"
   It finds the components, renders every one (each of its stories, else once), reads the color, font and corner tokens from the CSS, writes .design-sync/design-system.json and prints a report (folder, link, components, problems). It uses only the React, esbuild or TypeScript installed in the project: if the report says something isn't installed, install the project's dependencies the way the repository does (npm ci, pnpm install …) and scan again. Never install anything new just for the sync.
   If the report says the sync is too big (over 4,080 published files, two per component, or 256 MiB), show the owner that message and stop: publish nothing, and ask which components to leave out.
2. Show the owner the report in short: how many components rendered, and each one that didn't, with its error. Fix nothing in their code unless they ask.
3. If the report's link is null (no earlier sync): ask the owner to confirm the design system's name (the report's name is the suggestion), then publish a new page: artifact tool, action publish, type_url "coder:type/design-system", title (the name), file_path ".design-sync/design-system.json", icon "palette". Then run: ${DESIGN_SYNC_RUN} link <the page's url> --name "<the name>"
4. If the report has a link (an earlier sync): read that page with the artifact tool (action read, url the link) and save what it answers to a file, then run: ${DESIGN_SYNC_RUN} diff <that file>
   Show the owner the folder, the page's link, and the components this sync adds, replaces and removes. A sync can't be undone: ask the owner to confirm before publishing. If they decline, stop.
   On yes, publish: action publish, url (the link), file_path ".design-sync/design-system.json". If the publish is refused because the page isn't theirs, is gone or can't be edited, say so and stop: never start a new page in its place without asking. Then run the link command again to record the sync's time.
5. Commit .design-sync/artifact.json (not design-system.json, which the next scan writes again), so later syncs, and teammates', update the same page.
6. Answer with the page's link and one line: the page follows the code, so to change the design system, change the components and run /design-sync again.
`;

// /WHITEBOARD AND /MOTION (2026-12-07): Claude Code's "`/whiteboard [brief]` Make a new whiteboard from your brief as a
// Claude Whiteboards artifact" and "`/motion [brief]` Make a new animation from your brief as a Claude Motion artifact".
const WHITEBOARD_CMD = `---
name: whiteboard
description: Start a whiteboard (boxes, arrows and sticky notes) in this chat, as a page made from the Whiteboard type.
argument-hint: "[what the board maps]"
disable-model-invocation: true
---
Make a whiteboard of: $ARGUMENTS

1. Call the artifact tool with action "quickstart" and intent "other". Read the Whiteboard type's instructions in its answer.
2. If the brief above is empty or unclear, ask the owner in one short question what the board should show, then stop.
3. Write the board's data file (.json, as the instructions describe): boxes for the things, arrows for how they connect, sticky notes for open questions, laid out on a grid in the order things happen. Use what this chat and the repository already say; never make up parts.
4. Publish it: action publish, type_url "coder:type/whiteboard", a title (the board's name) and file_path (the .json).
5. Answer with one line on what the board shows. People can move and edit items on the page; to change it later, read the page first (their edits are in its database), then publish the .json with the page's url.
`;

const MOTION_CMD = `---
name: motion
description: Start an animation in this chat, as a page made from the Motion type.
argument-hint: "[what the animation shows]"
disable-model-invocation: true
---
Make an animation of: $ARGUMENTS

1. Call the artifact tool with action "quickstart" and intent "other". Read the Motion type's instructions in its answer.
2. If the brief above is empty or unclear, ask the owner in one short question what the animation should explain, then stop.
3. Write the animation's data file (.json, as the instructions describe): a short timeline (a few seconds per idea), few words in large text, shapes that move to show how things flow. Use what this chat and the repository already say; never make up facts.
4. Publish it: action publish, type_url "coder:type/motion", a title (the animation's name) and file_path (the .json).
5. Answer with one line on what the animation shows. To change it later, edit the .json and publish it with the page's url.
`;

export const PAGE_SKILL_TEXTS = Object.freeze({ "page-design": PAGE_DESIGN, "page-diagramming": PAGE_DIAGRAMMING, "page-capabilities": PAGE_CAPABILITIES, slides: SLIDES_CMD, design: DESIGN_CMD, "design-sync": DESIGN_SYNC_CMD, whiteboard: WHITEBOARD_CMD, motion: MOTION_CMD });
export const PAGE_SKILL_NAMES = Object.freeze(Object.keys(PAGE_SKILL_TEXTS));
/** The built-in skills, read once. */
export const PAGE_SKILLS = Object.freeze(PAGE_SKILL_NAMES.map((n) => Object.freeze({ ...skillFrom(PAGE_SKILL_TEXTS[n], n, null), builtin: true })));
/** The chat's skills with the built-in page skills after them (a skill of the same name already there wins). */
export function withPageSkills(skills) {
  const out = Array.isArray(skills) ? skills.slice() : [];
  const have = new Set(out.map((s) => String(s.name).toLowerCase()));
  for (const s of PAGE_SKILLS) if (!have.has(s.name)) out.push({ ...s });
  return out;
}
