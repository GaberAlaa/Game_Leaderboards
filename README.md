# لوحة المتصدرين — من سيربح المليون

A static, read-only Egyptian Arabic (`dir="rtl"`) leaderboard web page for the Telegram game **«من سيربح المليون»**. All content, labels, rankings, and Legends are fetched every 5 seconds from a single n8n `GET` webhook.

## Files

- `index.html` — Static page structure (header wordmark, podium, Legends, sortable table, footer).
- `styles.css` — Dark space RTL theme, tabular Western digits (`0–9`), responsive mobile layout.
- `app.js` — 5-second polling, in-place DOM updates, column sorting with tie-breaking, and reconnection handling.
- `sample-data.json` — Sample JSON payload matching the n8n response schema for local testing.
- `PRD.md` — Product Requirements Document.

## Local Preview

Because browsers block `fetch("./sample-data.json")` over the `file://` protocol, run a local HTTP server from the project folder:

```bash
python -m http.server 4173 --bind 127.0.0.1
```

Then open `http://127.0.0.1:4173` in your browser.

## Deploying on GitHub Pages (Step-by-Step)

Yes — this site is pure static HTML, CSS, and JavaScript with no build step, so **GitHub Pages** hosts it for free over HTTPS.

### Step 1: Prepare your n8n Webhook
1. Create an n8n workflow with a **Webhook** node configured as:
   - **HTTP Method:** `GET`
   - **Response:** Return a precomputed JSON object matching the schema in `PRD.md` / `sample-data.json` (computed on a schedule and cached, since every open visitor polls every 5 seconds).
2. **Use HTTPS:** GitHub Pages serves your site over `https://`. Your n8n webhook URL **must** also start with `https://`, otherwise browsers will block the request as mixed content.
3. **Enable CORS in n8n:** Set the allowed origin to your GitHub Pages domain (for example `https://<your-username>.github.io`, or `*`) in the Webhook node's **Allowed Origins (CORS)** option (or via the `Access-Control-Allow-Origin` response header in **Respond to Webhook**).

### Step 2: Point `app.js` to your n8n Webhook
Open `app.js` and replace line 2:

```js
// Replace with your n8n GET webhook URL
const N8N_ENDPOINT = "./sample-data.json";
```

with your production n8n webhook URL:

```js
const N8N_ENDPOINT = "https://your-n8n-domain.example/webhook/leaderboard";
```

*(All asset paths in `index.html` are relative, so the site works both on custom domains and on `https://<your-username>.github.io/<repo-name>/`.)*

### Step 3: Push the Project to GitHub
Create a new GitHub repository (public, or private if your GitHub plan supports Pages on private repos) and push the files from your project folder:

```bash
git init
git add index.html styles.css app.js sample-data.json PRD.md README.md
git commit -m "Initial leaderboard website"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```

### Step 4: Enable GitHub Pages
1. Open your repository on GitHub and go to **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **Deploy from a branch**.
3. Under **Branch**, select **`main`** and folder **`/ (root)`**, then click **Save**.
4. Wait ~1–2 minutes and refresh the **Settings → Pages** page to see your live URL:
   `https://<your-username>.github.io/<your-repo>/`

### Step 5: Verify the Live Site
1. Open your GitHub Pages URL.
2. Confirm the status badge turns green (`مباشر`) and the podium, Legends, and table populate.
3. Open **DevTools → Network** and confirm the `GET` request to your n8n webhook returns `200` every 5 seconds with no CORS errors.
4. Click table headers to confirm sorting works and survives the 5-second auto-refresh.

## Troubleshooting

- **Badge stays on `بيحاول يتصل…` or page stays blank:**
  - Open **DevTools → Console / Network** to inspect the webhook request.
  - Check that `N8N_ENDPOINT` in `app.js` uses `https://` (not `http://`).
  - Check that n8n sends `Access-Control-Allow-Origin: https://<your-username>.github.io` (or `*`).
  - Verify your n8n workflow is **Active** (production webhook URL, not the `/webhook-test/` URL).
- **Changes not appearing after pushing:**
  - GitHub Pages deployments can take 1–2 minutes; check the **Actions** tab in your GitHub repository and hard-refresh the browser (`Ctrl+Shift+R`).
