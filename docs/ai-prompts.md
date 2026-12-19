# Set it up with your AI tool

Copy the prompt for the tool you use, paste it into a fresh session inside your project, and let it do the wiring. Each prompt asks the tool to read the package README first, so it works from the real API instead of guessing, and each one ends with the same two pieces of evidence: the diff and the score.

<!-- ai-prompts:start -->

### Codex

```text
Set up seoforge in this repository. Work in the repo, run commands yourself, and do not ask me to run them.

1. Read node_modules/seoforge/README.md if it is installed, otherwise read https://github.com/sv1ffff/seoforge#readme. Use only APIs it documents. If a call you want is not in the README, run `npx seoforge explain <RULE_CODE>` or leave it out. Do not invent options.
2. Install it: `npm install seoforge`.
3. Generate the starter config from the live site: `npx seoforge init --url <SITE_URL>`, then edit seo.config.mjs so the routes match the pages that actually exist.
4. Read package.json and the directory layout and decide which framework this is: Next.js App Router or Pages, Vite, Astro, Nuxt, SvelteKit, Remix, or plain Node. Wire the matching adapter from the README (`seoforge/next`, `seoforge/vite`, `seoforge/astro`, `seoforge/nuxt`, `seoforge/node`, or `seoforge/http` for a route handler). If the framework is not one of those, add a build step that runs `npx seoforge build --out public`.
5. Make sure a production build writes sitemap.xml, robots.txt and llms.txt, and that every page has a canonical plus its head tags.
6. Build, serve the preview, then run `npx seoforge audit <PREVIEW_URL>`. Fix every error it reports, rebuild, and run it again until it is clean.
7. Show me `git diff --stat` and the full diff, then the audit score before and after. Stop there; do not commit.
```

### Claude

```text
Set up seoforge in this project. Explore first, then edit, then verify with commands you run yourself.

Read the package README before writing any code: node_modules/seoforge/README.md, or https://github.com/sv1ffff/seoforge#readme. Use only the APIs it documents and do not invent an option or an import; check any rule you meet with `npx seoforge explain <RULE_CODE>` rather than guessing.

Then:
1. `npm install seoforge`
2. `npx seoforge init --url <SITE_URL>` to write seo.config.mjs, and fill in the real routes.
3. Identify the framework from package.json and the file tree, and wire the adapter the README gives for it: seoforge/next, seoforge/vite, seoforge/astro, seoforge/nuxt, seoforge/node, or seoforge/http. Say which one you picked and why.
4. Confirm a production build emits sitemap.xml, robots.txt and llms.txt, and that each page carries a canonical and its head tags.
5. Run the preview, then `npx seoforge audit <PREVIEW_URL>` and fix every error. Re-run until clean.
6. Finish with the diff and the score before and after. Do not commit, and do not leave a todo list behind: finish the work in this session.
```

### Gemini and Antigravity

```text
Configure seoforge for this project. Use your tools: read the files, run the commands, check the result in the browser where that helps.

Start by reading the package README (node_modules/seoforge/README.md, or https://github.com/sv1ffff/seoforge#readme). Treat it as the only source of truth for the API. Anything it does not document, do not write.

1. `npm install seoforge`
2. `npx seoforge init --url <SITE_URL>`, then make seo.config.mjs describe the real routes.
3. Detect the framework from package.json and the source tree, and wire the matching adapter from the README: seoforge/next, seoforge/vite, seoforge/astro, seoforge/nuxt, seoforge/node, or seoforge/http. In an agentic IDE, prefer editing the framework config directly over adding a new script.
4. Verify a production build writes sitemap.xml, robots.txt and llms.txt, and that every page has a canonical and head tags. Open the built pages to confirm the tags are in the HTML.
5. Run the preview and `npx seoforge audit <PREVIEW_URL>`, fix every error, and repeat until the audit is clean.
6. Report the diff and the score before and after. Do not commit.
```

### opencode

```text
Wire seoforge into this project end to end.

First read node_modules/seoforge/README.md, or the README at https://github.com/sv1ffff/seoforge#readme if it is not installed yet. Do not use an API, option or import the README does not show, and do not invent one. For a rule code you meet, `npx seoforge explain <RULE_CODE>` prints what it means and how to fix it.

Steps:
1. `npm install seoforge`
2. `npx seoforge init --url <SITE_URL>` and adjust the generated seo.config.mjs to the pages that exist.
3. Work out the framework from package.json and the tree, then wire the adapter the README documents for it: seoforge/next, seoforge/vite, seoforge/astro, seoforge/nuxt, seoforge/node, seoforge/http. Keep the change small enough to review in one sitting.
4. Check that a production build writes sitemap.xml, robots.txt and llms.txt, and that pages carry a canonical and their head tags.
5. Serve the build and run `npx seoforge audit <PREVIEW_URL>`. Fix every error it reports, then run it again until it passes.
6. Show the diff and the audit score before and after, then stop without committing.
```

### Any other AI tool

```text
You are setting up seoforge, a zero-dependency SEO package, in this project.

Ground rules: read the package README before writing code (node_modules/seoforge/README.md, or https://github.com/sv1ffff/seoforge#readme), use only the API it documents, and never invent an option or an import. If you meet a rule code you do not recognise, run `npx seoforge explain <RULE_CODE>`.

Do this, in order:
1. Install it with `npm install seoforge`, or the equivalent command for the package manager this project already uses.
2. Run `npx seoforge init --url <SITE_URL>` and edit seo.config.mjs so it lists the real routes.
3. Find the framework the project uses, and wire the adapter the README gives for it: seoforge/next, seoforge/vite, seoforge/astro, seoforge/nuxt, seoforge/node, or seoforge/http. If none fits, add a build step that runs `npx seoforge build --out public`.
4. Confirm a production build emits sitemap.xml, robots.txt and llms.txt, and that every page has a canonical and its head tags.
5. Run `npx seoforge audit <PREVIEW_URL>` against the built site, fix every error, and run it again until clean.
6. Show the diff and the score before and after. Do not commit.
```

<!-- ai-prompts:end -->

Two things worth knowing before you paste one:

- Replace `<SITE_URL>` and `<PREVIEW_URL>` with your own. The preview URL is whatever your framework serves locally, such as `http://localhost:3000`; the audit crawls it like any other site.
- The prompts ask for the diff and the score because those are the two things that tell you whether it worked. A setup that compiles and a site that scores 40 is not a finished setup.
