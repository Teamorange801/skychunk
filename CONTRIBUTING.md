# Contributing to SkyChunk

Two of us work on this repo at the same time (Teamorange801 + hexo27), so:

1. **Sync first, every time:** `git fetch origin && git pull --ff-only` before you start,
   and again before you commit/push. Check `git log HEAD..origin/main` for new work.
2. **Small commits, structured messages** — Conventional Commits:
   `feat(locomotion): …`, `fix(world): …`, `docs(workflow): …`
   (types: feat/fix/docs/style/refactor/perf/test/chore ·
   scopes: world/locomotion/audio/ui/hosting/workflow).
3. **Branches for bigger features:** `feat/<slug>`, `fix/<slug>`, `docs/<slug>`.
   Never force-push.

The full protocol (including how the AI assistant must behave) lives in
[`AGENTS.md`](./AGENTS.md).
