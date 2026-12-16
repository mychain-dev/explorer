# Run and release the reference app

Use Bun 1.3.13. Run `bun install` for a first local export with no lockfile,
or `make install` for an existing lockfile, then `make dev`. The default port
is 5173. Set PORT to use a different local port. `make check` tests and
builds the app, its deployment and its npm package. `make pack` previews
the public tarball. Run `make e2e` with Chrome installed to load the app
under a project path and import its provider in a sandbox in Nano 0.6.0.

## First push

Run `make registry` after the platform packages at mychainVersion exist on
npm. This replaces local tarball overrides and regenerates bun.lock. Run
`make install`, `make check` and `bun reference.ts ready`. Commit the
portable manifest, lockfile and app sources. Keep dist and component out
of Git. The repository and homepage in package.json are the intended
destinations. Create the repository, push the default branch and select
GitHub Actions as the Pages source. The workflow builds pull requests
and deploys only the default branch. Re-run it after enabling Pages.

## Nano and npm

On the hosted site choose **Actions → Deploy to Nano**. Inspect the
provider URL and approve the import in Nano. Keep the default sandbox
unless the provider is trusted. Alternatively import the site's
`nano.json` URL in a workspace. Localhost imports require a Nano host
that can reach that port. The handoff contains no current app state.

The app stays private on npm. Only the provider, deployment and README
in component are published. Hosts supply nano-core and typebox via
their import map. See COMPONENT.md for actions and views.

The first component version is 0.1.0. For later releases, start with a
clean Git tree and run `make bump-patch`, `make bump-minor` or
`make bump-major`. npm version commits and tags the change. Review
`make pack`, sign in with npm scope access, run `make publish` and
push the release commit and tag. Pages deployment is independent.
