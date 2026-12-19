.PHONY: install dev build test ready bump-patch bump-minor bump-major
install:
	bun install --frozen-lockfile
dev:
	bun run dev
build:
	bun run build
test:
	bun run test
ready:
	bun release.ts ready
bump-patch bump-minor bump-major: ready install check
	bun release.ts clean
	npm version $(@:bump-%=%)
