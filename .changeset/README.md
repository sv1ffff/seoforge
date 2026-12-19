# Changesets

Every change that alters the published package gets a changeset:

```bash
npm run changeset
```

Pick `patch`, `minor` or `major`, write one or two sentences about what changed, and commit the generated file. On merge, the release workflow opens a version pull request; merging that publishes to npm.

`0.1.0` was the first release and is already described in `CHANGELOG.md`, so it has no changeset file.
