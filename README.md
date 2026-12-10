# Wood Dealer Manager

Offline accounts software for a wood (timber) dealer: purchases, sales, income, lorry and labour payments, outstanding dues, profit and loss, with password login for owner and staff.

It is an installable web app (PWA). After the first open it works with no internet, and all data is stored on the device in the browser's local database (IndexedDB). It runs on Android, iPhone/iPad, Windows, Mac and Linux, in Chrome, Edge or Safari.

## Modules

| Module | What it does |
| --- | --- |
| Login | First-run setup creates the owner. Passwords are hashed (PBKDF2). Auto sign-out after 30 minutes idle unless "keep me signed in" is ticked. |
| Dashboard | Today and this month: sales, purchases, expenses, profit; 6-month chart; customer and supplier dues; recent activity; quick add buttons. |
| Purchases | Date, supplier, wood/item, vehicle, quantity in ton or kg, rate, **total = qty × rate**, amount paid, **balance = total − paid**, cash/bank/UPI. Pay later against a bill. Bill PDF. |
| Sales | Same as purchases for customers, with "Receive" for later payments and a printable sales bill. |
| Income | Sales income pulled automatically from sales, daily and monthly, with chart. |
| Outgoing payments | Lorry charges, labour charges and other expenses: date, paid to, amount, cash/bank/UPI, vehicle, note. |
| Suppliers / Customers | Master lists with phone, address, opening balance, ledger and live outstanding. New names typed in a purchase or sale are added automatically. |
| Reports | Daily accounts, monthly accounts, customer outstanding, supplier outstanding, profit and loss (sales − purchases − lorry − labour − other). |
| Settings | Business details (shown on bills and reports), change password, users and roles, backup and restore, install guide, sample data. |

Every list has date-range and name search filters, and every list and report exports to **PDF**, **Excel (.xlsx)** and **Print**.

### Roles

* **Owner**: everything.
* **Staff**: add and edit entries and see lists and reports. Cannot delete entries, see profit or the profit and loss report, manage users, change business details, or back up and restore.

## Open it

Once GitHub Pages is turned on (repository Settings → Pages → Source: **GitHub Actions**) and this branch is merged, every push to `main` builds the app and publishes it at **https://nagulan2024.github.io/offline_wood_dealer_ravi/**. Open that link once on each phone or computer and install it. From then on it works offline. Business data never leaves the device: the site only serves the app itself.

## Double-click version (no install)

`npm run build:single` makes `dist-single/index.html`, one self-contained file. Copy the `dist-single` folder to any laptop and open `index.html` in Chrome or Edge: it works offline with no server and no install. Keep using the same browser on that laptop, because data is saved inside that browser.

## Run it locally

```bash
npm install
npm run dev        # development at http://localhost:5173
npm run build      # production build in dist/
npm run preview    # serve the build at http://localhost:4173
```

The `dist/` folder is a static site. Host it once on any HTTPS static host (Netlify, Vercel, Cloudflare Pages, GitHub Pages) or serve it on the local network, open it on each device, and choose **Install app** (Chrome/Edge address bar, Android menu, or Safari Share → Add to Home Screen). After that it opens and works offline.

> Data lives on each device separately. Use **Settings → Backup & restore** regularly and keep the backup file somewhere safe. A backup file can also move all data to a new phone or computer.

## Tech

React 19, TypeScript, Vite, Tailwind CSS 4, Dexie (IndexedDB), vite-plugin-pwa (Workbox), jsPDF + autotable, ExcelJS, lucide icons. Routing uses a hash router so the build works from any folder.
