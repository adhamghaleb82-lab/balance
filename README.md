# Balance

A personal finance tracker for iPhone. It installs from Safari, runs full screen, works offline, and keeps every number on the phone. There is no server and no account.

React 19, Vite, Tailwind CSS 4 and TypeScript. The charts are hand-written SVG, so there is no chart library to download.

## Run it

```powershell
npm install
```

```powershell
npm run dev
```

Other commands: `npm test` (parser, budget, bills, goals, forecast and backup logic), `npm run build` (type check and production build into `dist`), `npm run preview` (serve that build).

## Put it on GitHub Pages

1. Create an empty repository at <https://github.com/new>. Name it `balance`, make it **Public** (Pages needs that on a free plan), and do not add a README. Only the app's code is public. Your money data never leaves your phone.
2. In the new repository, open **Settings → Pages** and set **Source** to **GitHub Actions**.
3. In a terminal in this folder, replace `YOUR-USERNAME` and run these one at a time. The first push opens a browser window to sign in to GitHub.

```powershell
git init -b main
```

```powershell
git config user.name "YOUR-USERNAME"
```

```powershell
git config user.email "YOUR-USERNAME@users.noreply.github.com"
```

```powershell
git add .
```

```powershell
git commit -m "Balance: personal finance PWA"
```

```powershell
git remote add origin https://github.com/YOUR-USERNAME/balance.git
```

```powershell
git push -u origin main
```

4. Open the **Actions** tab. When the deploy turns green (about a minute), the app is at `https://YOUR-USERNAME.github.io/balance/`.

If the deploy ran before step 2, open the failed run and choose **Re-run all jobs**.

To publish a change later: `git add .`, then `git commit -m "What changed"`, then `git push`.

### Or Vercel

After the push, open <https://vercel.com/new>, import the repository and press **Deploy**. Vercel detects Vite by itself. This also works with a private repository.

## Install on iPhone

1. Open the link in **Safari**.
2. Tap **Share**, then **Add to Home Screen**. Keep **Open as Web App** on if you see it.
3. Open Balance from the Home Screen and do the setup **there**. iPhone keeps Safari's data and the Home Screen app's data apart, so a setup done in Safari does not carry over.

A new version installs itself in the background and shows up the next time you open the app.

## Track purchases automatically

The app has the full guide under **Settings → Auto-Track setup**. In short:

| Way | How it works | Reaches the Home Screen app |
| --- | --- | --- |
| **Automatic inbox** (recommended) | A Shortcuts automation appends each alert to `balance-inbox.txt`. In Balance, tap the scan button, then **Inbox file**. | Yes |
| **Paste** | Copy one or many alerts, tap the scan button, then **Paste**. | Yes |
| **Link** | `https://YOUR-USERNAME.github.io/balance/?add_tx=true&amount=150&merchant=Uber&cat=Transport` | No. iPhone opens links in Safari, so use this if you run Balance as a Safari tab |

What can start the automation:

- **A notification from your bank or wallet app** (iOS 27)
- **An SMS from your bank** (the Message trigger)
- **An Apple Pay purchase** (the Wallet trigger, called Transaction on iOS 17 and 18)

Link parameters: `amount`, `merchant`, `cat`, `type=income`, `date`, `note`, `account`, `cur`, `id` (blocks repeats), or `text` with a whole alert. `?tab=bills` and `?action=add` open a screen.

The parser reads English and Arabic alerts, Arabic digits, and common number formats. It ignores available balances, one-time codes and declined payments. It asks before logging another currency.

## How the numbers work

- **Safe to spend** = (budget − spent − unpaid bills) ÷ days left, counting today.
- **Paying a bill** logs it as spending. If the payment was already tracked, it is linked, not counted twice.
- **Goals** hold money moved out of an account. Moving it does not count as spending or change your net worth.
- **Forecast** compounds monthly and adds your monthly savings at the end of each month. It leaves out inflation, tax and fees.
- **Changing currency** changes the symbol only. Amounts are not converted.

## Back up

Everything is in this browser's `localStorage`. Deleting the app from the Home Screen deletes the data. Use **Settings → Export backup** now and then and save the file to iCloud Drive.

## Project layout

```
index.html                 iPhone meta tags, launch images, theme set before first paint
vite.config.ts             build config, and the plugin that writes the service worker
public/manifest.json       install metadata
public/icons, splash       app icons and iPhone 15 launch screens
.github/workflows          test, build and deploy on every push
src/App.tsx                shell, tab bar, sheets, toasts, incoming links
src/ui.tsx                 navigation, sheet and toast state
src/index.css              design tokens, glass surfaces, motion
src/lib/                   logic without any UI
  types, state, store      data model, validation, saving
  actions                  every change to the data
  finance, plan            budgets, bills, goals, forecast, quiz results
  parser, deeplink         bank alerts and Shortcuts links
  categories, currency     names, keywords, formatting
  demo, backup, dates      sample data, export and import, date helpers
src/components/            glass controls, sheets, charts, swipe rows
src/features/              onboarding, the five tabs, settings, auto-track, editors
tests/                     logic tests
```
