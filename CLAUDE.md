# CLAUDE.md

Sakeenah: a learning app built on Abdulloh domla's lectures (Ilmnuri, used with their permission). Vite + React + TypeScript,
one static build for a Telegram Mini App, an installable PWA and the web.

## Rules for content

- Never invent religious content. Quran and hadith text only from the verified corpus (fawazahmed0 quran-api / hadith-api),
  meanings with their translator named. No sentence may be attributed to the lecturer unless it comes from his reviewed transcript.
- Lessons, questions and practices are written or approved by the author (the repository owner). Anything not yet reviewed
  carries `draft: true` and the app labels it.
- No gamification that conflicts with sincerity: no "hasanat" counters, no public leaderboards; progress is private.

## Code

- UI copy is Uzbek, Latin script (o‘ g‘ with ‘). Code and comments in English.
- `public/tekshir/` is the author's private offline review tool (Russian copy on purpose, plain JS, not part of the app;
  the app never links to it). Lessons reach it only from a file he imports or from his private GitHub branch
  (`doossee/obsidian`, `tekshir`, with his token kept in the page's IndexedDB and never given to the review frame);
  nothing of them is on the site. Its only network is `https://api.github.com`.
- Design: variant B "Yo'l" (teal #0E7C66, yellow accent #F6C445, Nunito, Amiri for Arabic); tokens in `src/theme.css`.
  Round elements keep a round silhouette: their 3D edge is an inset shadow, not a shadow below.
- Pure logic lives in `src/lib/core.ts` and is covered by `tests/`. Run `npm run check && npm test && npm run build` before a PR.
- Touch targets ≥ 44px, text contrast ≥ 4.5:1, real buttons and links.
