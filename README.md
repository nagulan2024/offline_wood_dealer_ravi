# Wood Dealer Manager

Accounts software for a wood (timber) dealer: purchases, sales, income, lorry and labour payments, outstanding dues, profit and loss, with password login for owner and staff.

| Part | Technology |
| --- | --- |
| Front end | React 19, TypeScript, Tailwind CSS, Vite |
| Back end | Node.js (22.13 or newer) with Express 5 |
| Database | SQLite, one file at `data/wood-dealer.db` (Node's built-in `node:sqlite`, nothing native to install) |

It runs on the dealer's own computer and needs no internet. Phones and other computers on the same Wi-Fi can use it from the browser.

## Start it (Windows, Mac, Linux)

1. Install **Node.js LTS** from https://nodejs.org (one time).
2. Double-click **`start.bat`** on Windows, or **`start.command`** on Mac (on Linux run `./start.command`).
   The first start installs and builds the app (needs internet once). After that it opens in the browser at http://localhost:3000.
3. Keep that window open while using the app. Close it to stop.

On a phone, open the address shown in that window or in **Settings → Open on phones** (for example `http://192.168.1.5:3000`). The phone must be on the same Wi-Fi.

## Modules

| Module | What it does |
| --- | --- |
| Login | First-run setup creates the owner. Passwords are hashed (PBKDF2) on the server. Sessions expire after 30 minutes idle unless "keep me signed in" is ticked. |
| Dashboard | Cash balance (owner), wood in stock (tons bought − sold), customer and supplier outstanding; today and this month: sales, purchases, expenses, profit; 6-month chart; customer and supplier dues; recent activity; quick add. |
| Purchases | Date, supplier, wood/item, lorry no, quantity in ton or kg, rate, **total = qty × rate**, amount paid, **balance = total − paid**, cash/bank/UPI. Pay later against a bill. Bill PDF. |
| Weighbridge | Inside the purchase and sales forms: gross weight (lorry + wood) and tare weight (empty lorry) in kg, **net = gross − tare** fills the quantity in ton or kg, so total = net × rate. Warns and refuses when gross is less than tare. Optional slip number and slip photo (phone camera or file). |
| Sales | Same as purchases for customers, with "Receive" for later payments and a printable sales bill. |
| Income | Sales income pulled automatically from sales, daily and monthly, with chart. |
| Outgoing payments | Lorry charges, labour charges and other expenses: date, paid to, amount, cash/bank/UPI, vehicle, note. |
| Suppliers / Customers | Master lists with phone, address, opening balance, ledger and live outstanding. |
| Cash & Capital (owner) | Opening capital with date, add or withdraw capital, and a cash book of every money movement with a running balance. **Cash balance = capital added − capital withdrawn − supplier payments + customer receipts − lorry − labour − other expenses**, also split by cash, bank and UPI. |
| Bank accounts (owner) | On the Cash & Capital page: bank (25 common Indian banks built in, or any other), account holder, account number, IFSC, branch, UPI ID, and a logo (a built-in badge in the bank's colour, or upload your own). Every "Cash / bank" choice (sales, purchases, Pay/Receive, lorry and labour payments, capital) lists the accounts by name, and lists, the cash book, exports and bills show which bank account was used, with its logo. |
| Reports | Daily accounts, monthly accounts, customer outstanding, supplier outstanding, profit and loss. |
| Settings | Business details, change password, users and roles, backup and restore, **full backup report as PDF, Excel (one sheet per section) or print**, phone access, sample data. |

Every list has date-range and name search filters, and exports to **PDF**, **Excel (.xlsx)** and **Print**.

### Roles (enforced by the server)

* **Owner**: everything.
* **Staff**: add and edit entries, see lists and reports. Cannot delete entries, see profit, the P&L report, capital or the cash balance, manage users, change business details, or back up and restore.

## Data and backup

All data is in `data/wood-dealer.db`. Backups are **Excel files (.xlsx)**: they open in Excel (a sheet per part of the data) and **Restore from file** loads them back. Older `.json` backups still restore. Turn on **Settings → Automatic backup** (daily, every 1, 2 or 4 weeks) to save a backup file to a folder by itself, such as a pen drive or your Google Drive or OneDrive folder; it keeps the last copies you choose. You can also use **Settings → Download backup** (a JSON file) and keep it somewhere safe; **Restore from file** loads it into any installation. You can also copy the `data` folder while the app is closed.

## For developers

```bash
npm install
npm run server     # API + built app on http://localhost:3000 (run npm run build first)
npm run dev        # Vite dev server on http://localhost:5173, forwards /api to :3000
npm test           # API tests (node:test, in-memory SQLite)
npm run build      # build the front end into dist/
```

| Path | What |
| --- | --- |
| `server/db.js` | SQLite schema and helpers |
| `server/auth.js` | Password hashing, sessions, role checks |
| `server/app.js` | REST API (`/api/...`) |
| `server/index.js` | Starts the server, serves `dist/`, prints phone addresses |
| `src/` | React front end; `src/lib/api.ts` and `src/lib/store.ts` talk to the server |

Settings: `PORT` (default 3000) and `DB_FILE` (default `data/wood-dealer.db`) environment variables.
