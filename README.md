# Blueprint AI

Paste a project plan and Blueprint AI turns it into an interactive map. The plan is split into
domains (frontend, backend, database and so on), which expand into services, which expand into
tools. Lines show how the pieces connect, and every piece has a plain-language explanation.

## Run it locally

Requirements: Node.js 22.12 or later.

```bash
npm install
npm run dev
```

Then open http://localhost:3000.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run build` | Build for production |
| `npm run lint` | Check the code with ESLint |
| `npm test` | Run the tests |
| `npm run check-examples` | Check every map in `public/examples/` against the map schema |
