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

### Turning on the AI agents

Without any settings, the dev server streams a built-in example map, so you can try the app
without an AWS account. To generate real maps from your own plans, create `.env.local` with:

```bash
BEDROCK_REGION=us-east-1
BEDROCK_MODEL_ID=us.amazon.nova-2-lite-v1:0
```

The agents run on Amazon Bedrock and use your local AWS credentials (for example from `aws login`).
Your AWS account needs access to the model you choose.

### Turning on accounts and saved maps

Sign-in and saved maps need the local backend. With Docker Desktop running and the AWS CLI installed:

```bash
aws amplifygen3 local run
```

This starts a local database and sign-in service, sets up the tables, then starts the app.
Plain `npm run dev` still works without it, but maps aren't saved.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run build` | Build for production |
| `npm run lint` | Check the code with ESLint |
| `npm test` | Run the tests |
| `npm run check-examples` | Check every map in `public/examples/` against the map schema |
