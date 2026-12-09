# AGENTS.md — how any AI agent must work on SkyChunk

This repo is a live two-person collaboration between **Teamorange801** (owner)
and **hexo27** (collaborator). Both may push at any time. Follow this protocol
**at the start of every task / every user message**, before editing anything.

## 1. Sync first (every turn, no exceptions)

```bash
git fetch origin
git status --short --branch        # note local changes before touching anything
git log --oneline HEAD..origin/main  # commits hexo pushed since we last synced
git pull --ff-only origin main       # fast-forward only; never merge blindly
```

- If `HEAD..origin/main` is non-empty, **read those commits** and build on them —
  never overwrite, reset, or force-push over a collaborator's work.
- If local uncommitted changes exist, preserve them; ask/report instead of discarding.
- If the histories diverge (ff-only pull fails), stop, show the user both sides,
  and only continue once it's resolved.

## 2. Work in small, branch-friendly steps

- Small fix or tweak → direct to `main` is fine **after** fetching.
- Bigger feature → short-lived branch: `feat/<slug>`, `fix/<slug>`, `docs/<slug>`.
- Before every commit **and** every push: `git fetch origin` again, then
  `git rebase origin/main` if `main` moved underneath you.
- Never force-push. Never commit unrelated changes in the same commit.

## 3. Structured commits (Conventional Commits) — mandatory

Format: `<type>(<scope>): <short imperative summary>`

- Types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `chore`
- Scopes: `world`, `locomotion`, `audio`, `ui`, `hosting`, `workflow`
- Body (recommended): explain *why*, not just what. Footer `BREAKING CHANGE: …` if needed.
- One logical change per commit. Examples:

```
feat(locomotion): add air-swing assist to gorilla movement

Pushing a planted hand moves the body most; fast downward swings in air
now give a weaker boost so pumping arms mid-run still travels.

fix(world): correct tip cone height that z-fought the grass top
docs(workflow): require fetch-before-edit sync protocol
chore(hosting): update live URL in README
```

## 4. Verify, then push

1. Syntax-check JS (`node --check` on a `.mjs` copy) and, when practical,
   run the site headlessly and confirm zero console errors.
2. Commit with the format above, `git push`, and report the commit hash(es).
3. GitHub Pages rebuilds automatically from `main` (~30s); confirm it serves 200.

Live site: https://teamorange801.github.io/skychunk/
