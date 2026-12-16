.PHONY: install dev build test e2e check registry pack publish bump-patch bump-minor bump-major
install:
	bun install --frozen-lockfile
dev: build
	bun reference.ts serve
build:
	bun run build
test:
	bun run test
e2e: build
	bun --no-env-file test ./nano.e2e.test.ts
check: test build
	bun reference.ts check
registry:
	bun reference.ts registry
pack: check
	cd component && npm pack --dry-run
publish: check
	bun reference.ts ready
	git diff --quiet HEAD
	cd component && npm publish --access public
bump-patch bump-minor bump-major:
	npm version $(@:bump-%=%)
