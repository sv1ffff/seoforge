# Changesets

Every change that alters the published package gets a changeset:

```bash
npm run changeset
```

Pick `patch`, `minor` or `major`, write one or two sentences about what changed, and commit the generated file. On merge to `main`, the release workflow opens a version pull request that updates `package.json` and `CHANGELOG.md`; merging that publishes to npm.

`0.1.0` and `0.1.1` are already described in `CHANGELOG.md`, so they have no changeset files. The first change after them should add one.
