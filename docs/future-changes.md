# Future changes

Ideas the owner wants kept for later, in plain English. Not built yet. Newest first.

## Rewind: undo a helper's changes one by one (2026-12-07)

**Today:** Rewind follows Claude Code: it undoes the main AI's file changes, not the changes a helper made.

**The idea (owner, 2026-12-07):** a helper can change many files at once (say 20), while a normal chat step usually
changes one. So instead of all-or-nothing, keep track of every single change a helper makes, and when rewinding show a
list of them, so the owner picks which to undo and which to keep. For example:

> **Rewind: the helper "Fix the payment bug" changed 20 files**
> - [x] checkout.js: added a price check
> - [x] cart.js: fixed rounding
> - [ ] README.md: updated notes (keep)
>
> **Undo selected**

**Starting point:** Coder already saves a copy of each file before every edit, helpers' edits included (the
checkpoints that Rewind uses), so the per-change history mostly exists; what is missing is recording which helper made
each change and the list to pick from. A bigger job; not started.
