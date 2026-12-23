# Quotes, industry previews and dashboard styles

This feature branch is based on the staging POS. Production and the live Apps Script deployment have not been changed.

## Quotes
- In POS / Billing, add items and choose Price quotation. Create a quote, print/save PDF, copy its link or open WhatsApp with the link.
- Quotes use server prices and tax rates. They do not create invoices, take payment or reserve stock. Links expire after 15 days. Staff can review responses, rotate links or withdraw quotes from Quotes in billing.
- A customer can adjust the quoted quantities and send a request. Staff load the selection at current prices and apply any approved discount before charging.
- The downloadable online store offers Request price quote. Admins can open the request from Online store settings and prepare a quotation in billing.
- Shared quotes require an online Apps Script connection and the updated Code.gs. Local-only and Direct Sheets modes are outside this preview. Share links depend on quote.html being hosted alongside the POS.

## Industry showcase
Open demos.html for isolated, in-memory samples of grocery, oil milling, cosmetics, clothing, drones, computer hardware, wholesale and refurbished workstations. The computer preview includes a sample PC builder. The demo studio is linked from PRO settings. Demo sales never touch a real store.

The landing site's link to demos.html still needs to be added to the Marvels marketing site. The preview does not install sample products into customer inventory.

## Dashboard styles
Store profile & appearance offers Classic, Contour and Prism. Preview and save as an admin. The styles affect the dashboard and respect the store brand colour and dark mode.

## Staging verification
Run node tests/quote-test.cjs. Deploy the updated Code.gs as a new version only to a disposable QA Apps Script project, sync the POS, then check quote creation, customer edits, review, withdrawal and storefront request handoff. Regenerate the downloadable storefront after updating. Check both dashboard styles on desktop and mobile before release.

Physical printing and automatic WhatsApp Business delivery remain separate checks. A public quote link is a bearer link: anyone holding it can view the quote and submit its one response. Rotate or withdraw if shared accidentally.
