# Marvels POS — architecture and operator guide

## What runs where

Marvels POS is a browser application. The POS interface, styles, assets and
service worker are static files. A browser keeps its working copy in IndexedDB.
In hybrid mode the connected Google Apps Script web app validates requests and
reads or writes the store's Google Sheet. The Sheet belongs to the account that
created it. Each installation should have its own Sheet and deployment.

| Location | Purpose |
| --- | --- |
| https://marvels.pro/ | Product information and documentation |
| https://marvels.pro/install/ | Installer entry point; availability depends on release approval |
| https://deebong.github.io/POS-v3-staging/ | Staging POS, not a production store |
| https://deebong.github.io/POS-v3-staging/showroom.html?industry=grocery | Isolated browser demo |
| https://bill.marvels.pro/ | Branded invoice gateway when configured |
| public/pos/ | POS source, templates, assets and browser tests in the platform repository |
| public/pos/apps-script/Code.gs | Generated Apps Script deployment source |
| scripts/apps-script/Code.base.txt | Backend source; build with node scripts/build-apps-script.mjs |
| public/pos/apps-script/Storefront.gs | Storefront backend source included in Code.gs |

The private platform repository is https://github.com/deebong/POS-platform-v3 .
Public staging and release repositories are https://github.com/deebong/POS-v3-staging
and https://github.com/deebong/POS-v3 . A staging commit is not a production
release. GitHub Pages serves the public files; Apps Script deployment is a
separate operation. Editing Code.gs in GitHub does not update an existing
Google deployment.

## Start a store

1. Ask the owner about their business type, tax registration, receipt format,
   opening stock, devices, number of counters and internet reliability. Show
   the industry demo with sample data first. Agree who owns the Google account,
   Sheet, hosting and backup access.
2. Use the approved installer when the release is available. Choose the
   storage mode and create or connect the owner's dedicated Sheet. For manual
   setup, follow the installer instructions to paste the reviewed Code.gs into
   that Sheet's Apps Script project and deploy a web app. Record the deployment
   URL and use the one-time setup code from the editor. Never share the code in
   public issues or screenshots.
3. Set a unique administrator login and PIN, configure store details, GST
   registration and payment methods, then add staff with the least access
   needed. Replace all sample credentials. Check a test bill, quote, sync and
   backup in a disposable installation before opening the counter.
4. Import the appropriate catalog, check prices and tax rates with the owner,
   and verify stock counts. Demo data is sample data and needs review before
   use. Show staff how to find a sale, return an item and recover a backup.
5. Review the backup location and permissions. Export a separate snapshot and
   test recovery in a disposable copy. Keep production records out of tests.

## Quotes and online orders

A quote records proposed items and prices. It does not collect payment or
reduce inventory. Review validity, customer details, HSN and tax treatment
before sharing. Print or save as PDF, download a document, or open a
user-initiated share option. A quote is not a tax invoice. Confirm local tax
requirements with the owner's accountant.

Go Live generates an index.html storefront from the chosen design and connected
catalog. Preview it on a test host before publishing it to the owner's domain.
The browser can see the web app URL used for public catalog and order requests.
Do not put private API keys or staff credentials in the HTML. An order request
is stored in OnlineOrders for staff review. It does not charge a customer or
deduct stock until staff complete billing. Review requests in Go Live under
PRO settings and use the dashboard shortcut where available. Confirm stock and
payment with the customer before issuing an invoice.

The WhatsApp option opens the customer's WhatsApp with a prepared message to
the configured store number. The customer must send it. No paid messaging API
is required. Email is collected for order contact when provided. Marketing
consent is optional and stored separately. Collecting consent does not send
newsletters or receipts automatically. Establish retention and unsubscribe
procedures before using contact data for marketing.

## Security and recovery

Use separate Sheets and deployments for development, QA and production. Protect
Google accounts with MFA, restrict Sheet sharing, and remove departing staff.
Use unique staff PINs and strong account passwords. Never publish setup codes,
session tokens, OAuth credentials or backups. Treat browser storage and exported
files as sensitive. A device with access to a signed-in browser can expose
local data.

Review the deployed script version and permissions after every update. Check
role denial on the server, not just the visibility of menu items. Back up before
upgrades and test a restore in an isolated Sheet. Review backup integrity and
the selected target before any real recovery. A restore can overwrite data.
Do not run a production restore as a test.

If secrets were ever committed, treat them as exposed. Removing a file does
not revoke a secret or remove it from history. Have the authorized owner rotate
the affected credentials and review history, deployment logs and access.
Keep secrets in the hosting provider's protected configuration outside the web
root or an appropriate secret manager. Never include them in issue reports.

## Developer setup

Install Git and a supported Node.js version for the repository's test scripts.
For public review, clone the public staging repository. For private development,
ask the repository owner for least-privilege access and authenticate through
your own GitHub account using an SSH key or the GitHub CLI's interactive login.
Do not put a personal access token in a clone URL or commit one to a file.

```sh
git clone https://github.com/deebong/POS-v3-staging.git
gh auth login
gh repo clone deebong/POS-platform-v3
cd POS-platform-v3
git switch -c feature/short-description
node scripts/build-apps-script.mjs
node scripts/verify-release-candidate.mjs
```

Use the public clone for reading and demos. The private clone requires explicit
repository access. Keep the two working directories separate. Check the
repository README and branch before editing. Review the diff for secrets and
generated changes, run tests, and open a pull request. Ask for a review before
merging. Never deploy from a developer branch directly to a customer's Sheet.

The browser code lives in public/pos/js. Storefront presentation lives in
storefront.html and js/storefront-theme.js. Quote rendering lives in
js/quote-document.js. Change backend source files and regenerate Code.gs rather
than editing the generated file alone. Test permission denial and offline
behavior as well as the normal path. Give extensions scoped permissions and
test them against disposable data. Consult the license and asset terms before
redistributing a theme or plugin.

## Invite and support

Invite a developer to a specific repository with the minimum role needed.
Use individual accounts and review access periodically. Share a sanitized
fixture and a reproduction instead of customer exports. For owners, provide a
short handover covering login recovery, stock entry, printing, sync status,
backup location and who to contact if the counter goes offline.

## Release checklist and open work

Run the automated suite on the exact commit. Separately verify a disposable
Apps Script deployment, authenticated sync, role denial, quote sharing,
order review and a non-destructive backup check. Obtain independent security
and tax review, validate the endpoint and licensing distribution, and test
two counters and the physical printer when available. Record evidence and
blockers before approving a production promotion.

Current follow-ups include customer receipt and newsletter delivery with
consent and unsubscribe handling, deeper VillageFresh feature comparison,
independent security and GST review, and real hardware checks. The public
VillageFresh page can be inspected at https://dunuts.xyz/test/1/index.html .
Its private Apps Script and PHP proxy cannot be inferred from the page. Request
sanitized source for a backend comparison, with secrets and customer data
removed. Review any proxy for authentication, rate limiting, input validation
and SSRF before reuse.
