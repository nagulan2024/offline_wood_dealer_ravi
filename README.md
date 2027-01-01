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
| Login | First-run setup creates the owner. **Passwords are a 4-digit number** (typed twice to confirm), hashed (PBKDF2) on the server. After 5 wrong tries a username is locked for 5 minutes. Older, longer passwords still sign in until changed in Settings. Sessions expire after 30 minutes idle unless "keep me signed in" is ticked. |
| Dashboard | Home screen with two module cards that open their own dashboards: **Business** (sales and purchases today, income and payments this month) and **Cash & Capital** (owner: capital balance, capital put in, deposits, what others owe). Below: wood in stock, customer and supplier outstanding, profit this month, recent activity, quick add. |
| Business dashboard | One dashboard for the business module with a tab for each part, each showing only its own figures: **Sales** (today, this month, received, customer dues, 6-month chart, recent sales), **Purchases** (same for suppliers), **Income** (income and money received, 12-month chart), **Outgoing Payments** (lorry, labour, other; who was paid most; recent payments) and **Cash book** (owner: business money in and out, bank account balances).
| Purchases | Date, supplier, wood/item, lorry no, quantity in ton or kg, rate, **total = qty × rate**, amount paid, **balance = total − paid**, cash/bank/UPI. Pay later against a bill. **Payment date** (when money was paid, or when it will be; red when overdue) appear in the list, exports and bill PDF. Bill PDF. |
| Weighbridge | Inside the purchase and sales forms: gross weight (lorry + wood) and tare weight (empty lorry) in kg, **net = gross − tare** fills the quantity in ton or kg, so total = net × rate. Warns and refuses when gross is less than tare. Optional slip number and slip photo (phone camera or file). |
| Bill charges | Inside the purchase and sales forms, below quantity × rate: lines such as Driver charges, Loading charges or Commission, each marked **Add** (+) or **Deduct** (−). **Bill total = quantity × rate + additions − deductions**; balance, dues, cash book, reports, Excel and the bill PDF use that total. New bills start from the default charges in Settings → Default charges (out of the box: Driver charges added on sales, deducted on purchases). Lines left at 0 are not saved. |
| Sales | Same as purchases for customers, with "Receive" for later payments and a printable sales bill. |
| Income | Sales income pulled automatically from sales, daily and monthly, with chart. |
| Outgoing payments | Lorry charges, labour charges and other expenses: date, paid to, amount, cash/bank/UPI/cheque, vehicle, note. |
| Suppliers / Customers | Master lists with phone, address, opening balance, ledger and live outstanding. |
| Cash & Capital (owner) | The owner's own money, kept apart from the business, with its own dashboard. Enter the opening capital, then record **credits** (money coming in to cash or a bank account, such as rent or interest) and **deposits** (money going out, such as an FD), with the person name and a note. **Capital balance = opening + capital added + credits − deposits − capital withdrawn.** Shows money in and out for each person, a 6-month chart and the full list with a running balance, exportable to PDF, Excel and print. |
| Bank accounts (owner) | On Cash & Capital (capital held in each account, plus cash in hand) and on the Business dashboard, Cash book tab (business money in each account). Can also be added straight from any "Cash / bank" picker. Bank (54 Indian banks built in: public sector, private, small finance, payments and co-operative banks, or any other), account holder, account number, IFSC, branch, UPI ID, and a logo (a built-in badge in the bank's colour, or upload your own). Every "Cash / bank" choice (sales, purchases, Pay/Receive, lorry and labour payments, capital) lists the accounts by name, and lists, the cash book, exports and bills show which bank account was used, with its logo. |
| Reports | Daily accounts, monthly accounts, customer outstanding, supplier outstanding, profit and loss. |
| Settings | Business details, change password, users and roles, backup and restore, **full backup report as PDF, Excel (one sheet per section) or print**, phone access, sample data. |

Every list has date-range and name search filters, and exports to **PDF**, **Excel (.xlsx)** and **Print**.

### Roles (enforced by the server)

* **Owner**: everything.
* **Staff**: add and edit entries, see lists and reports. Cannot delete entries, see profit, the P&L report, capital or the cash balance, manage users, change business details, or back up and restore.

## Data and backup

All data is in `data/wood-dealer.db`. Backups are **Excel files (.xlsx)**: they open in Excel (a sheet per part of the data) and **Restore from file** loads them back. Older `.json` backups still restore. Turn on **Settings → Automatic backup** (daily, every 1, 2 or 4 weeks) to save a backup file to a folder by itself, such as a pen drive or your Google Drive or OneDrive folder; it keeps the last copies you choose. You can also use **Settings → Download backup** (a JSON file) and keep it somewhere safe; **Restore from file** loads it into any installation. You can also copy the `data` folder while the app is closed.

## Windows app (.exe)

`WoodDealer.exe` needs no Node.js: double-click it. On the first start it looks for older accounts in Downloads, Desktop, Documents and OneDrive, and copies the ones you choose (the old copy is not changed). It keeps the accounts in `WoodDealer\data` in your home folder. The "Windows app" workflow builds and tests it on Windows; see `windows/build.mjs`.

## If something goes wrong

- The app saves a copy of the accounts once a day in `data/safety` and keeps the last 7. It also saves one just before a restore or "Delete all business data".
- If the accounts file is damaged or missing at start-up, the app offers the newest good copy. Type `YES` to use it; the damaged file is kept.
- Errors are written to `data/app-log.txt`.
- These copies are on the same computer, so also set Settings > Automatic backup to a pen drive or Google Drive folder.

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
