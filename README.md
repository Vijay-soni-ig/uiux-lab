# UI/UX LAB content studio

Setup: Node 22+, FFmpeg, Chrome/Chromium.
```
npm install
cp .env.example .env   # fill only what you have
npm run db:init
npm run typecheck && npm test
```
See CLAUDE.md for rules and commands, ARCHITECTURE.md for design, IMPLEMENTATION-STATUS.md for what works.

## Dashboard
```
npm run dashboard:build
npm run dashboard   # http://127.0.0.1:4173 (localhost only)
```
