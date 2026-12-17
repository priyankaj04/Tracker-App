# How to start Phase 2 in Claude Code

1. Copy `CLAUDE.md` and `docs/PHASE2-PLAN.md` into your `show-up` folder. `CLAUDE.md` goes next to `package.json`; the plan goes in `docs/`.
2. Open a terminal in that folder and run `claude`.
3. Paste this as your first message:

> Read CLAUDE.md and docs/PHASE2-PLAN.md. We're starting Release 2.1. Before writing any code, walk me through what you'll build for 2.1, which files you'll add or change, and the migration SQL, and wait for my OK. Then build it step by step, explaining each new file. Finish with typecheck, tests and the Android export, and tell me the exact results.

4. When 2.1 is done:
   - run the new SQL file in Supabase (SQL Editor → Run)
   - rebuild the APK with `eas build -p android --profile preview`
   - try it for a few days, then say "Start Release 2.2"
