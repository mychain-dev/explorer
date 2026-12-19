include release.mk

.PHONY: e2e check registry pack publish
e2e: build
	bun --no-env-file test ./nano.e2e.test.ts
check: test build
	bun reference.ts check
registry:
	bun reference.ts registry
pack: check
	bun release.ts pack
publish: ready install pack
	bun release.ts tagged
	cd component && npm publish --access public
