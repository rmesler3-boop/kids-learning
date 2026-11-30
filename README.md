# Mesler Learning Lab

Static lessons for Henry and Frankie, published with GitHub Pages.

Henry's lessons can show a hint tutor. It gives one short hint at a time. It does not give the final answer, and it does not get the grown-up answer key. The chat is not on Frankie's lessons.

The tutor stays off until the steps below are done. The page then says "Tutor isn't set up yet."

## Set up Henry's hint tutor

Do these in order. You do not need a credit card for the free tiers. You do need a Google account and a Cloudflare account.

### 1. Create a free Gemini API key

1. Open [Google AI Studio](https://aistudio.google.com/apikey).
2. Sign in with the Google account you want to use for this.
3. Create an API key.
4. Copy the key into a note on your computer. You will paste it once into Cloudflare. Do not put it in this repo, in `tutor-config.js`, or in the lesson page.

### 2. Create a free Cloudflare account

1. Open [Cloudflare's signup page](https://dash.cloudflare.com/sign-up).
2. Create the free account and confirm the email.

### 3. Deploy the Worker

On a computer with Node.js installed, open a terminal in the `tutor-worker` folder of this project.

```bash
npx --yes wrangler@4 login
npx --yes wrangler@4 deploy
npx --yes wrangler@4 secret put GEMINI_API_KEY
```

- `wrangler login` opens a browser window. Approve access for the Cloudflare account you just made.
- `wrangler deploy` uploads the Worker. At the end it prints a URL like `https://henry-hint-tutor.<your-name>.workers.dev`. Copy that whole URL.
- `wrangler secret put GEMINI_API_KEY` asks you to paste the key from step 1. Press Enter. The key is saved by Cloudflare. It is not written into a file here.

Check the URL in a browser. You should see the plain text `Henry hint tutor is running.`

More detail, including an optional stronger daily cap, is in `tutor-worker/README.md`.

### 4. Paste the Worker URL into the site

1. Open `tutor-config.js`.
2. Replace the empty string with your Worker URL:

```javascript
window.TUTOR_WORKER_URL = 'https://henry-hint-tutor.<your-name>.workers.dev';
```

3. Commit and push that file so GitHub Pages serves it.

Reload Henry's lesson. The **Need a hint?** button should open a chat. Frankie's lessons do not get the button.

The Worker only accepts calls from `https://rmesler3-boop.github.io`. A copy of the page opened from your hard drive cannot use it.

## Free-tier limits

**Gemini.** The Worker calls `gemini-3.5-flash-lite` on Google's free tier. Free input and output are listed on the [Gemini API pricing page](https://ai.google.dev/gemini-api/docs/pricing). Google changes the request and token caps. If the tutor says it is busy, the free cap for the minute or the day was hit. Try again later.

**Google may use unpaid prompts.** On the free tier, Google uses what you send (the lesson text, Henry's question, and the hint) and the model's reply to provide, improve, and develop Google products, including machine-learning features. People at Google may read samples of that text. Do not type addresses, phone numbers, or other private family facts into the tutor. The paid tier is the one Google says is not used to improve products. This setup uses the free tier on purpose. The terms are here: [Gemini API Additional Terms](https://ai.google.dev/gemini-api/terms).

**Cloudflare.** The Workers free plan includes a large daily request allowance (on the order of 100,000 requests a day). This tutor also caps hints at 40 per IP per day on each running copy of the Worker, so a stuck button cannot burn the whole quota. One child at home will not get near either cap.

**This repo.** There is no API key in the client or in git. The lesson request strips the grown-up answer key and the adult notes before it is sent.

## Check the hint rules without a key

```bash
node --test tutor-worker/test/tutor.test.js
```

Those tests load the Nov 30–Dec 4 lessons and a mock model that tries to blurt the answer. The replies must stay hints. A local click-through mock is described in `tutor-worker/README.md`.
