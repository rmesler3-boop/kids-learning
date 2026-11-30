# Henry hint tutor (Cloudflare Worker)

This Worker holds a Google Gemini API key and answers Henry's lesson questions with short hints. The key stays here. It is not in the web page and it is not in git.

The page only calls this Worker after you paste the Worker URL into `tutor-config.js`. Until that string is set, Henry sees "Tutor isn't set up yet."

## What you need

- A free Google account for a Gemini API key
- A free Cloudflare account
- Node.js on the computer you deploy from

## Deploy

From this `tutor-worker` folder:

```bash
npx --yes wrangler@4 login
npx --yes wrangler@4 deploy
npx --yes wrangler@4 secret put GEMINI_API_KEY
```

`wrangler login` opens a browser so you can approve the free Cloudflare account.

`wrangler deploy` prints a URL that looks like `https://henry-hint-tutor.<your-subdomain>.workers.dev`.

`wrangler secret put GEMINI_API_KEY` asks you to paste the key. The key is stored by Cloudflare. It is not written into a file in this repo. Do not put the key in `wrangler.toml`, `tutor-config.js`, or a commit.

Open the Worker URL in a browser. You should see:

```text
Henry hint tutor is running.
```

That page does not show the key.

## Turn it on in the lesson site

1. Copy the Worker URL.
2. Open `tutor-config.js` in the site root.
3. Set `window.TUTOR_WORKER_URL` to that URL, including `https://`.
4. Commit and push so GitHub Pages publishes the new file.

The Worker only accepts requests whose Origin is `https://rmesler3-boop.github.io`. Opening the lesson as a file on your computer will not pass that check. The live site will.

## Optional: a daily cap that survives restarts

Each running Worker keeps a simple counter: 40 hints per IP per day on that copy. Cloudflare may run more than one copy, so this is a safety cap for a runaway loop, not a perfect global total.

For a real per-IP count, create a KV namespace and uncomment the `kv_namespaces` lines in `wrangler.toml`. Paste the id, then deploy again.

```bash
npx --yes wrangler@4 kv namespace create TUTOR_LIMITS
```

## Try it locally without a key

The tests use a mock model that tries to give the answer. The guard should still return a hint.

```bash
node --test tutor-worker/test/tutor.test.js
```

To click through the page against that mock:

```bash
node tutor-worker/scripts/mock-server.mjs
```

In another terminal, serve the site (from the repo root) at `http://127.0.0.1:8765` and temporarily set `tutor-config.js` to `http://127.0.0.1:8787`. Put the empty string, or the real Worker URL, back before you publish. The mock is not for kids. It exists to show that answer-shaped model text is thrown away.

## Change the model

`GEMINI_MODEL` in `wrangler.toml` is `gemini-3.5-flash-lite`, a free-tier Gemini model. If Google retires that id, change the var and deploy again. Do not switch to a paid-only model unless you mean to pay.

Free-tier limits and the note about Google using unpaid prompts are in the site README.
