# Deploying DashOps

DashOps is a static site: no server, database, API keys or environment variables. Vercel builds it from GitHub and hosts it for free. Every push to GitHub then redeploys it automatically.

Total time: about 20–30 minutes the first time.

## Before you start

You need:

- **Node.js 20.19 or later.** Check with `node -v`. If it's older or missing, install the LTS version from nodejs.org.
- **Git.** Check with `git --version`. If missing, install it from git-scm.com (Windows: keep the default options).
- **A GitHub account** (you have one: Pratikshaboro25).

## Step 1: Check it works on your computer

1. Unzip `DashOps.zip`. You get a folder called `dashops`.
2. Open a terminal in that folder.
   - **Windows:** open the folder in File Explorer, click the address bar, type `cmd`, press Enter.
   - **Mac:** right-click the folder → Services → New Terminal at Folder.
3. Run these one at a time:

   ```bash
   npm install
   npm test
   npm run build
   npm run dev
   ```

   - `npm install` takes 1–2 minutes.
   - `npm test` should end with **67 passed**.
   - `npm run build` should end with **built in …**.
   - `npm run dev` prints a link. Open http://localhost:5173, click through a few pages, then press `Ctrl + C` in the terminal to stop it.

If any step fails, stop and send me the last 20 lines of the error.

## Step 2: Create an empty repository on GitHub

1. Go to https://github.com/new
2. **Repository name:** `dashops`
3. **Description:** `City expansion and operations decision-support tool for hyperlocal fashion commerce (portfolio project)`
4. Choose **Public**.
5. **Do not** tick "Add a README", ".gitignore" or "license". The project already has them, and ticking them causes a conflict when you push.
6. Click **Create repository**. Leave the page open; you need its URL in a moment.

## Step 3: Push the code

In the same terminal, inside the `dashops` folder:

```bash
git init
git config user.name "Pratiksha Boro"
git config user.email "your-github-email@example.com"
git add .
git status
```

Look at the `git status` list before going further. You should see `src/`, `docs/`, `package.json` and similar files. You should **not** see `node_modules` or `dist`; `.gitignore` excludes them. If you do see them, stop and tell me.

Then:

```bash
git commit -m "DashOps: initial public release"
git branch -M main
git remote add origin https://github.com/Pratikshaboro25/dashops.git
git push -u origin main
```

**Signing in when you push.** GitHub no longer accepts your account password in the terminal. The easiest options:

- **Windows:** Git for Windows opens a browser sign-in window. Approve it and the push continues.
- **Mac or anywhere:** if you're asked for a username and password, use your GitHub username. For the password, paste a **personal access token**:
  1. github.com → profile picture → **Settings** → **Developer settings** → **Personal access tokens** → **Tokens (classic)** → **Generate new token (classic)**.
  2. Note: "dashops push", expiry: 7 days, tick the **repo** scope, then **Generate**.
  3. Copy the token (it's shown only once) and paste it as the password. Nothing appears while you paste; that's normal. Press Enter.
  4. Never put this token in any file or commit.

Refresh the GitHub page. You should see the project files and the README.

**Tidy the repository page** (optional, 1 minute): on the repo page, click the ⚙️ next to **About** and add the description and topics such as `react`, `typescript`, `product-management`, `quick-commerce`. Add the website link after Step 4.

## Step 4: Deploy on Vercel

1. Go to https://vercel.com/signup and choose **Continue with GitHub**. Authorise Vercel.
2. On the Vercel dashboard, click **Add New…** → **Project**.
3. Find `dashops` in the list and click **Import**. If it isn't listed, click **Adjust GitHub App Permissions** and give Vercel access to the `dashops` repository.
4. On the configure screen, check these settings. Vercel should fill them in automatically:

   | Setting | Value |
   |---|---|
   | Framework Preset | **Vite** |
   | Root Directory | `./` |
   | Build Command | `npm run build` |
   | Output Directory | `dist` |
   | Install Command | `npm install` (default) |
   | Environment Variables | none |

5. Click **Deploy**. The build takes about 1 minute. When you see the confetti screen, click **Continue to Dashboard**, then **Visit**.

Your app is now live at an address like `dashops-xxxx.vercel.app`.

**Give it a cleaner address** (optional): Project → **Settings** → **Domains** → edit the `.vercel.app` domain to something like `dashops-pratiksha.vercel.app` → **Save**. Check the new address opens.

**If the build fails:** open the deployment → **Build Logs** and copy the red error lines.
- If the error mentions the Node version: Project → Settings → **Build and Deployment** → **Node.js Version** → **22.x** → **Redeploy**.
- For anything else, send me the log.

## Step 5: Add the live link to the README

1. Open `README.md`. Replace `_add your Vercel link here_` with your URL, for example `https://dashops-pratiksha.vercel.app`.
2. Push the change:

   ```bash
   git add README.md
   git commit -m "Add live app link"
   git push
   ```

Vercel redeploys automatically in about a minute.

3. On GitHub, add the same URL to the repo's **About → Website** field.

## Step 6: Smoke test the live site

Work through [SMOKE_TEST.md](SMOKE_TEST.md) on your laptop and your phone before sharing the link.

## Things to know about the live site

- **Links:** pages use `#` addresses (e.g. `/#/operations`). Any page link can be shared and reloaded safely. This was tested by opening each page directly and reloading it.
- **Your edits stay in your browser.** Recruiters opening the link see the original data, not your changes. To make the data look fresh before a demo, use **Reset all data** in the sidebar.
- **Updates:** to update the live site later, edit the files, then `git add . && git commit -m "message" && git push`. Vercel redeploys on every push to `main`. Scope is frozen, so this should only be needed for the README link.
- **External services:** OpenStreetMap map tiles and the Inter font load from external services. The app works if they are blocked (blank map area, system font). This was tested with both blocked.
