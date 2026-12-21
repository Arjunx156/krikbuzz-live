set windows-shell := ["powershell.exe", "-NoLogo", "-NoProfile", "-Command"]

default: check

# Format, lint, types and tests. `argent ship` runs this before every push.
check:
    pnpm lint
    pnpm typecheck
    pnpm test

dev:
    pnpm dev

fmt:
    pnpm format
