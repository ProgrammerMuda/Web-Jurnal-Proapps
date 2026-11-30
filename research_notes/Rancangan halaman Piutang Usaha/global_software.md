# Accounts Receivable (Piutang Usaha) UX in Global Accounting Software: Xero, QuickBooks Online, Zoho Books, NetSuite

Research date: 2026-11-26. Source-quality note: Zoho Books and QuickBooks Online (QBO) help pages could be fetched directly. Xero's official help (central.xero.com) returned empty pages to the fetcher, so the Xero points come from Xero marketing guides, Xero product-ideas forum posts, and third-party setup guides. These are flagged throughout. Items marked "[prior knowledge, unverified]" come from general product familiarity and were not confirmed by a source in this session. The report writer should treat them as hypotheses.

## 1. What does the AR landing page show?

### Takeaway
The vendors take two different approaches. Xero and QBO put an invoice list first, with status filtering at the top: QBO uses a coloured "Money Bar" and Xero uses status tabs. Zoho and NetSuite add a dashboard or report layer, such as receivables summaries and dunning portlets. In every product the first screen is built so the user can split unpaid invoices into overdue and not-yet-due, then act on a row (receive payment or send a reminder) without leaving the list.

### Cited Findings
- QBO Sales/Invoices page: the Money Bar "shows you the status and amounts of your sales transactions at a glance" and gives "an instant view of open and recently paid invoices." It also flags unbilled items such as estimates, time activities and charges. — [QBO: View sales transactions](https://quickbooks.intuit.com/learn-support/en-us/help-articles/view-sales-transactions/00/261800)
- Newer QBO help says the Money Bar can filter the table by transaction type, status, delivery method, date range and customer. — [QBO help (AU)](https://quickbooks.intuit.com/learn-support/en-au/manage-customers-and-income/view-sales-transactions/01/262831)
- QBO Money Bar segments, per a third-party guide: Unpaid splits into Overdue and Not due yet, Paid splits into Not deposited and Deposited, and overdue invoices show in orange. This guide dates from 2018, so the visuals may be out of date. — [Dummies: Managing invoice status in QBO](https://www.dummies.com/article/managing-invoice-status-quickbooks-online-252445)
- QBO transaction statuses: Open, Closed, Paid, Partially Paid, Overdue. The default view covers 365 days, and the Invoices page only appears if an invoice was created within the last 365 days. The list supports filters, column customisation, Excel export, and row-level actions such as "Receive payment" in the Action column. Print or packing slips can be run "individually or for a group you specify." Copy, delete, void and send are also available. — [QBO: View sales transactions](https://quickbooks.intuit.com/learn-support/en-us/help-articles/view-sales-transactions/00/261800)
- Xero distinguishes "outstanding" invoices (all unpaid, whether in term or overdue) from "overdue" ones (an invoice becomes overdue the day after its due date). Xero says software lets you see the status of all invoices on a single dashboard. — [Xero guide: Chasing outstanding invoices](https://www.xero.com/us/guides/chasing-outstanding-invoices/)
- Xero Small Business Insights reports that US small businesses were paid an average of 7.8 days late in Q4 2025. This is a useful framing for why overdue is the main view. — [Xero guide](https://www.xero.com/us/guides/chasing-outstanding-invoices/)
- Zoho Books Payments Received list supports filtering, custom views, sorting, rearranging columns, bulk actions and bulk updates. Row actions are edit, download, print, mail, attach files and delete. — [Zoho: Payments Received](https://www.zoho.com/books/help/payments-received/)
- Zoho Invoices list has custom views, for example All Invoices, which can be switched to a "Write Off" view. — [Zoho KB: view written-off invoices](https://www.zoho.com/en-fr/books/kb/year-end-accounting/view-written-off-invoices.html)
- NetSuite Dunning Overview dashboard (roles Dunning Director or Dunning Manager): a Total A/R Overdue portlet, a saved search of overdue customers that shows each customer's dunning procedure, plus portlets for customers and invoices with paused dunning and for recently sent or printed dunning letters. Charts include "Dunning Overdue Receivables by Age" and "by Customer". — [NetSuite: Using the Dunning Dashboard](https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_4035801314.html); [NetSuite: Dunning Overview](https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_4026576646.html)

### Inferences
- Common pattern: the summary strip is a set of buckets that act as filters. Clicking the "Overdue" figure filters the table, which ties the KPI directly to the worklist (QBO Money Bar, NetSuite portlets).
- Row-level "Receive payment" and "Send reminder" actions, plus bulk print and send, are the main ways these products speed up collections. The user goes from finding an overdue invoice to acting on it in one click.
- Xero's invoice list has status tabs: Draft, Awaiting approval, Awaiting payment, Paid, Repeating, with an Overdue figure or filter. Bulk actions include Print, Email, Mark as sent and Batch payment, and each tab shows its totals. [prior knowledge, unverified]
- QBO also has a separate "Customers" list with an Unbilled/Unpaid/Overdue money bar. Since 2024 there are AI "Payments Agent" or reminder suggestions in QBO (Intuit Assist). [prior knowledge, unverified]
- Zoho Books Home dashboard has a "Total Receivables" widget: a horizontal bar split into Current and Overdue (1-15, 16-30, 31-45, >45 days). [prior knowledge, unverified; matches the default buckets cited in section 2]

### Gaps
- Xero's official article on the Invoices page could not be fetched (the central.xero.com page body was empty), so the tab names and columns are not confirmed.
- No primary source confirmed the current (2025–2026) QBO Money Bar segment labels.
- The Zoho Invoices list column set was not confirmed from a primary source.

## 2. How is the aged receivables report structured?

### Takeaway
All four products offer a Summary report (one row per customer, columns are age buckets) and a Detail report (one row per invoice, grouped by customer). Both take an "as of" date, configurable buckets, and aging by due date or invoice date, with drill-down from the summary amount to the transactions.

### Cited Findings
- Zoho Books Receivables reports: Customer Balance Summary (invoiced, received, closing balance per customer), AR Aging Summary, AR Aging Details, Invoice Details, Retainer Invoice Details, Sales Order Details, Quote Details. — [Zoho: Receivables reports](https://www.zoho.com/books/help/reports/receivables.html)
- Zoho aging config: the user picks the interval length and number of intervals. Aging can run by Invoice Due Date or Invoice Date. Default buckets are Current, 1-15, 16-30, 31-45 and >45 days. "As of" can be a preset period or a custom date. Summary can be grouped by Salesperson or Currency, and Details by Customer, Salesperson or Currency. Clicking a customer in the Summary opens a drill-down. Credit notes can optionally be included in the aging reports. — [Zoho: Receivables reports](https://www.zoho.com/books/help/reports/receivables.html)
- Xero Aged Receivables Summary gives the total owed per contact. Unapplied credits are less visible there than in the Detail report. — [Poolwerx guide to Xero Aged Receivables (third-party)](https://poolwerx.freshdesk.com/support/solutions/articles/13000108203-xero-running-the-aged-receivables-report)
- Xero ageing periods are set in report options: by period (for example 1 Month, 2 Months) or by date range (for example Jan 2023). Ageing can be by due date or invoice date. The report date is picked directly or from presets such as end of last month or end of last quarter. Prepayments are not included in the report. — [Poolwerx guide (third-party)](https://poolwerx.freshdesk.com/support/solutions/articles/13000108203-xero-running-the-aged-receivables-report)
- Xero users have asked for a true "as at" option, meaning a report run at one date that shows what is still outstanding at another date. That suggests a limitation in how Xero's as-at date handles later payments. — [Xero Product Ideas](https://productideas.xero.com/forums/967133-reports-tax/suggestions/45571933-reporting-aged-receivables-reports-run-as-at-o)
- QBO's write-off guidance starts from the "Accounts receivable aging detail" report to identify bad debts, which makes the detail report the workflow's entry point. — [QBO: Write off bad debt](https://quickbooks.intuit.com/learn-support/en-us/help-articles/write-off-bad-debt/00/262030)
- NetSuite dunning charts break overdue receivables down by age and by customer. — [NetSuite: Dunning Overview](https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_4026576646.html)

### Inferences
- Recommended structure: a Summary view (customer × buckets: Current, 1–30, 31–60, 61–90, >90, Total) that drills down to a Detail view (invoice no, date, due date, days overdue, original amount, balance), with toggles for "as of", "aging by" (due date or invoice date) and "include credits/unapplied payments".
- A known pain point is credits and prepayments being hidden in the summary (Xero). Showing unapplied credits as a negative column or separate column per customer fixes it.
- QBO buckets are Current, 1–30, 31–60, 61–90 and 91+, with configurable "Days per aging period" and "Number of periods". [prior knowledge, unverified]

### Gaps
- No official Xero or QBO help pages on aging configuration were retrieved.

## 3. How are reminders and dunning configured and triggered?

### Takeaway
Each product uses org-level rules relative to the due date (N days before, on, or after), editable templates with placeholders, and a per-invoice override (send now, stop, or snooze until an expected payment date). NetSuite adds tiered "dunning procedures" assigned per customer, with pause controls. Customer statements as a collection tool are weaker. Xero users have long asked for automated or bulk statements.

### Cited Findings
- Zoho Books: three automated reminders by default, each sent X days before or after the due date. The suggested cadence is a few days before, on the due date, then after the due date. Recipients can be you, the customer, or both. Each reminder is a named template with "Insert Placeholders" and an "Enable this reminder" toggle. Manual reminders are on by default for all customers (open an overdue invoice, then Reminders, then Send Now). "Stop Reminders" works per invoice. "Expected Payment Date" has a "Don't remind about payment until then" checkbox to pause reminders. The path is Settings > Reminders > Invoices tab. — [Zoho: Reminders](https://www.zoho.com/books/help/settings/reminders.html)
- Xero: settings live at Invoice Settings > Invoice Reminders, enabled with the "Email customers when an invoice is…" checkbox. The default is three reminders at 7, 14 and 21 days overdue. The "Send if an invoice is" dropdown switches between "overdue by" and "due in". There is a "Don't send reminders for amounts less than" threshold. Only invoices marked as Sent trigger reminders. All of this comes from third-party guides and forum posts. — [Insightful Accountant](https://insightfulaccountant.com/accounting-tech/general-ledger/xero-in-on-xero-automate-your-business-with-invoice-reminder); [Keep: How to send invoice reminders in Xero](https://trykeep.com/newsroom/how-to-send-invoice-reminders-in-xero-a-comprehensive-guide); [Poolwerx setup guide](https://poolwerx.freshdesk.com/support/solutions/articles/13000105830-after-go-live-setup-invoice-overdue-reminder-in-xero)
- Xero reminders are reportedly capped at five, hard-coded to days relative to the due date. Users have asked for more reminders, repeating reminders for long-overdue invoices (more than 60 days), and per-contact-group setup. — [Xero Product Ideas: increase number of reminders](https://productideas.xero.com/forums/967115-invoices-quotes/suggestions/45148357); [Xero Product Ideas: contact group](https://productideas.xero.com/forums/939198-for-small-businesses/suggestions/45625966-invoice-reminders-set-up-for-a-contact-group)
- Xero statements: users cannot send statements to a contact group or smartlist, so they tag contacts and filter as a workaround. Xero Support reportedly confirmed there is no customer-facing "outstanding" statement limited to invoices that are unpaid and due, and auto-emailed statements were "in discovery" (posts around Oct 2024). The third-party app Statey fills the gap with scheduled weekly or monthly statements to groups (USD 25/month, Standard plan). — [Xero Product Ideas: Statements to Contact Groups](https://productideas.xero.com/forums/967130-contacts-documents/suggestions/44960572-contacts-statements-allow-to-be-sent-to-contact); [Statey on Xero App Store](https://apps.xero.com/us/function/debtor-tracking/app/statey)
- Xero says reminders can be scheduled a set number of days before or after the due date. — [Xero guide](https://www.xero.com/us/guides/chasing-outstanding-invoices/)
- NetSuite dunning: customers are assigned a dunning procedure, letters are sent or printed, and dunning can be paused per customer or invoice. The Dunning Overview shows paused items and recent letters. — [NetSuite: Using the Dunning Dashboard](https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_4035801314.html); [NetSuite Dunning Letters datasheet](https://www.netsuite.com.au/portal/assets/pdf/ds-ns-dunning-letters.pdf)
- A HighRadius claim that NetSuite's dunning dashboard is limited to multi-currency companies conflicts with Oracle docs, which state no such requirement. HighRadius sells a competing product, so the claim is unreliable. — [HighRadius blog](https://www.highradius.com/resources/Blog/resolving-netsuite-dunning-management-challenges/)

### Inferences
- The minimum viable design is an org-level reminder schedule (a list of rules: name, offset ±days from due date, template, recipient, on/off), plus per-invoice controls (Send now, Stop, Snooze until expected date) and per-customer opt-out.
- A minimum-amount threshold and a "Sent only" trigger stop reminders from going out on trivial or draft invoices.
- The "Expected payment date" pattern (Zoho) is a key collections-speed feature. It records a customer's promise-to-pay and suppresses noise until that date.
- Escalating tiers (NetSuite dunning levels) suit B2B with many customers. SMB tools use a flat 3–5 reminder schedule.
- QBO offers automatic invoice reminders (Settings > Sales > Reminders, up to 3 reminders, before/on/after the due date) and customer statements (Balance forward, Open item, Transaction statement), created in bulk from New > Statement. [prior knowledge, unverified]

### Gaps
- The official central.xero.com reminder article could not be retrieved.
- The QBO reminder and statement help pages were not fetched.
- Zoho customer statement options were not fetched.
- Plan gating for reminders was not confirmed for any vendor.

## 4. How is Receive Payment designed?

### Takeaway
Receive Payment is a single customer-centric form. You enter the amount received, and the form lists all of that customer's open invoices with a per-row Payment input (auto-filled oldest-first or by "Pay in full"). Existing credits can be applied in the same form. Running totals show Amount received, Amount applied and Amount in excess, and any excess is saved as an overpayment or credit. Zoho adds fields for bank charges and tax deducted at source (withholding).

### Cited Findings
- Zoho Record Payment fields: Customer Name, Amount (checkbox "Pay full amount" for the full outstanding balance), Deposit To account, a Tax Deducted checkbox with an account that tracks the withheld tax, and an allocation table where the amount is split across outstanding invoices. Row actions are "Pay in Full", and "Clear applied amount" resets all rows. Totals shown: Amount Received, Amount used for payments, Amount in excess. Excess is saved as an over payment, and the Payments Received list then shows different Amount and Unused Amount values. The form also offers notes, attachments and a "thank-you note" email to the customer. — [Zoho: Payments Received basic functions](https://www.zoho.com/books/help/payments-received/basic-functions.html)
- Zoho bank charges are entered in a "Bank charges" field when recording the payment on an invoice (Record payment > Customer payment), or by categorising the bank transaction. Existing payments can be edited to add a charge. — [Zoho KB: Record bank charges](https://www.zoho.com/books/kb/banking/record-bank-charges.html)
- Zoho payment-gateway fees (Razorpay, India) recorded both as invoice bank charges and as an expense cause double counting, which a journal entry has to correct. That shows the importance of a single source for fees. — [Zoho KB: Razorpay transaction fees](https://www.zoho.com/in/books/kb/gst/record-razorpay-transactionfees.html)
- Zoho overpayment refund flow: Sales > Payments Received, select the payment, then More > Refund, enter a full or partial amount, then Save. — [Zoho: Payments Received basic functions](https://www.zoho.com/books/help/payments-received/basic-functions.html)
- QBO Receive payment: + New > Receive payment, select the customer, then select credits and invoices. The overpayment amount can be entered against another open invoice. — [QBO: Handle a customer credit or overpayment](https://quickbooks.intuit.com/learn-support/en-ca/help-article/customer-refunds-credits/handle-customer-credit-overpayment-quickbooks/L1Z4OZkKB_CA_en_CA)
- QBO overpayment options: apply to an old or future invoice, refund the customer, or record it as a tip. Keeping the money on account means entering the full amount in "Amount received" and ticking only the invoices it covers. The remainder stays as an unapplied credit. — [QBO community: excess payments](https://quickbooks.intuit.com/learn-support/en-us/payments/re-excess-payments-from-customers/01/1319986/highlight/true); [QBO: Apply a credit from an overpayment](https://quickbooks.intuit.com/learn-support/en-us/customer-refunds-and-credits/apply-a-credit-from-an-overpayment/00/185759)
- QBO setting "Automatically apply credits" (Gear > Account and Settings > Advanced > Automation) automatically creates a payment that applies a credit memo to the oldest open invoice. It can be turned off. — [QBO help (search snippet, multiple articles)](https://quickbooks.intuit.com/learn-support/en-us/customer-refunds-and-credits/apply-a-credit-from-an-overpayment/00/185759)
- QBO community guidance on one payment covering multiple invoices: select all the invoices so the overpayment of one offsets another's remaining balance. — [QBO community](https://quickbooks.intuit.com/learn-support/en-us/reports-and-accounting/i-received-a-payment-for-multiple-invoices-in-the-payment-a/00/1056012)

### Inferences
- Recommended form layout: a header with Customer, Payment date, Method, Deposit-to account, Reference and Amount received. A table of open invoices has columns No, Date, Due, Original, Open balance and Payment input, with an auto-allocate-oldest-first control. A "Credits" sub-table lists credit notes and unapplied payments. Optional deductions are Bank fee (with expense account) and Withholding tax (with a prepaid-tax asset account, relevant for Indonesian PPh 23). A sticky footer summary shows Received, Applied, Excess → "save as customer credit".
- Discounts: QBO desktop has early-payment discounts, but QBO Online generally needs a credit memo or discount line. [prior knowledge, unverified]
- Xero handles bulk receipts with "Batch payment" on the Awaiting Payment tab: you select several invoices and record one deposit that matches a single bank line. Partial payment is entered on the invoice's "Receive a payment" panel at the bottom of the invoice view. [prior knowledge, unverified]
- GL posting for a receipt: Dr Bank (net), Dr Bank charges expense, Dr Prepaid tax / WHT receivable, Cr Accounts Receivable (gross). An overpayment is Cr a customer credit / unapplied payment liability or contra-AR. These are standard accounting entries and are not vendor-cited.

### Gaps
- No official QBO page describing every Receive Payment field (for example the columns of the "Outstanding transactions" table) was retrieved.
- Zoho's withholding field beyond the "Tax Deducted" checkbox (for example TDS in India) was not confirmed.
- Xero's receive-payment and batch-payment UI was not confirmed from an official source.

## 5. How are customer credits, overpayments and credit notes surfaced?

### Takeaway
Credits are stored as separate documents (credit memo or credit note, overpayment, prepayment or retainer) that carry an "unused/remaining" balance. They are surfaced in the Receive Payment form and can be allocated to open invoices automatically (QBO auto-apply) or manually. Products that hide them in summary AR reports (Xero) attract user complaints and third-party tools.

### Cited Findings
- QBO auto-apply turns a credit memo into a payment against the oldest open invoice. When the setting is off, credits appear in the Credits section of Receive payment. — [QBO: Apply a credit from an overpayment](https://quickbooks.intuit.com/learn-support/en-us/customer-refunds-and-credits/apply-a-credit-from-an-overpayment/00/185759)
- Zoho overpayments carry an "Unused Amount" visible in the Payments Received list. Zoho also has retainer invoices and unused retainers, reported in Retainer Invoice Details. — [Zoho: Payments basic functions](https://www.zoho.com/books/help/payments-received/basic-functions.html); [Zoho: Receivables reports](https://www.zoho.com/books/help/reports/receivables.html)
- Zoho aging reports can optionally include credit notes. — [Zoho: Receivables reports](https://www.zoho.com/books/help/reports/receivables.html)
- Xero: a user reports that overpayments and credits can be allocated to an invoice when it is first raised but "not later". In that case each overpayment or credit note has to be opened and allocated manually. — [Xero Product Ideas](https://productideas.xero.com/forums/967115-invoices-quotes/suggestions/46295548-sales-invoices-allocate-overpayments-and-credits)
- The third-party Xero app Allocat matches credit notes, prepayments and overpayments to invoices in bulk with one click. That suggests native bulk allocation is a gap. — [Allocat on Xero App Store](https://apps.xero.com/app/allocat)
- Xero Aged Receivables excludes prepayments. — [Poolwerx guide](https://poolwerx.freshdesk.com/support/solutions/articles/13000108203-xero-running-the-aged-receivables-report)

### Inferences
- Design implication: show a per-customer "Available credit" badge or column on the AR list and customer row. When a payment or invoice is opened for a customer with credit, prompt "This customer has Rp X unapplied credit — apply?". Offer a bulk "Apply credits" action (oldest-first).
- Net AR per customer = open invoices − unapplied credits. Show both gross and net to avoid hidden balances.

### Gaps
- The official Xero credit note allocation flow and QBO credit memo form fields were not retrieved.

## 6. How does the write-off / bad-debt flow post to the GL?

### Takeaway
QBO has no dedicated write-off button. The documented method is a "Bad debts" item mapped to a Bad Debt expense account, a credit memo using that item, and the credit applied to the invoice. Zoho has a native per-invoice "Write Off" action that zeroes the balance and posts to a Bad Debts account, with a "Write Off" invoice view. Neither supports an allowance or provision (reserve) method out of the box.

### Cited Findings
- QBO steps: identify debts in the AR aging detail report. Create a non-inventory item "Bad debts" mapped to the Bad debts account. Create a credit memo for the customer with that item and amount, adding "Bad Debt" in the statement message. Apply it via Receive payment (Credits section). Verify with an Account QuickReport on Bad debts. Intuit recommends consulting an accountant, and notes that the tax deduction generally applies to accrual-basis businesses. — [QBO: Write off bad debt (US)](https://quickbooks.intuit.com/learn-support/en-us/help-articles/write-off-bad-debt/00/262030); [QBO (CA) bad debt article](https://quickbooks.intuit.com/learn-support/en-ca/help-article/customer-refunds-credits/write-bad-debt-quickbooks-online/L88pSKtr9_CA_en_CA)
- QBO taxable invoices: set the bad debt item's tax category to nontaxable and handle tax on the memo if needed (NerdWallet). — [NerdWallet: How to write off an invoice in QuickBooks](https://www.nerdwallet.com/business/software/learn/how-to-write-off-an-invoice-in-quickbooks)
- QBO community thread on recovering a previously written-off debt. Recovery needs its own handling. — [QBO community: payment after bad debt](https://quickbooks.intuit.com/learn-support/en-us/reports-and-accounting/i-just-received-payment-on-something-that-i-marked-as-bad-debt/00/228743)
- Zoho: the "Write Off" action on the invoice details page sets the customer's balance due to 0 and adds the written-off amount to the Bad Debts account. Written-off invoices can be found via the Invoices "Write Off" custom view or an Account Transactions report filtered to Bad Debt. Saving that report as a custom report is plan-gated. — [Zoho KB: written-off invoices](https://www.zoho.com/us/books/kb/reports/written-off-invoices.md); [Zoho KB: view written-off invoices](https://www.zoho.com/en-fr/books/kb/year-end-accounting/view-written-off-invoices.html)
- Zoho community: one user reports that a write-off does not reduce the tax liability (Zoho Invoice), and another that it posts the full invoice total to bad debt. Both are anecdotal. — [Zoho community thread](https://help.zoho.com/portal/en/community/topic/invoice-for-samples-write-off?page=2)
- Zoho blog on accounting for bad debts. — [Zoho blog](https://www.zoho.com/general/blog/accounting-for-bad-debts.html)

### Inferences
- GL entry (direct write-off): Dr Bad Debt Expense, Cr Accounts Receivable. With an allowance method: Dr Allowance for Doubtful Accounts (CKPN), Cr AR. Indonesian SAK and PSAK 71 practice normally needs an allowance (CKPN) method. A native write-off action with a choice of the "expense" or "allowance" account, plus a reason, approval and a reversal for recovery, would go beyond what QBO and Zoho offer.
- Treatment of VAT (PPN) on written-off invoices needs an explicit design decision, since both vendors leave it to the user.
- Xero handles write-offs via a credit note to a bad-debt account, or "Mark as paid" against a bad-debt account. [prior knowledge, unverified]

### Gaps
- No Xero or NetSuite write-off documentation was retrieved.

## 7. How is AR reconciled to the GL, and which KPIs are shown (DSO, overdue %, collection effectiveness)?

### Takeaway
None of the SMB tools researched (Xero, QBO, Zoho) document a built-in DSO or CEI KPI on their AR screens. KPIs are mostly bucket totals: overdue versus not-yet-due amounts, and receivables by age. NetSuite describes AR dashboards that can include DSO and AR turnover. AR-to-GL reconciliation is implicit in SMB tools, where the subledger and the control account are the same data, rather than being a dedicated screen.

### Cited Findings
- NetSuite says an AR dashboard can include KPIs such as AR turnover and days sales outstanding, alongside aging reports. — [NetSuite: AR dashboard article](https://netsuite.com/portal/resource/articles/accounting/accounts-receivable-ar-dashboard.shtml)
- NetSuite's official Dunning dashboard docs list overdue-by-age and by-customer charts, and no DSO portlet was found. A third-party blog claims the dashboard shows DSO trends, which conflicts with the official docs. — [NetSuite: Dunning Overview](https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_4026576646.html); [Zone & Co: NetSuite invoice collections](https://www.zoneandco.com/articles/invoice-collections-in-netsuite-guide)
- Zoho receivables reports do not mention DSO. The Customer Balance Summary (invoiced, received, closing) is the closest per-customer reconciliation view. — [Zoho: Receivables reports](https://www.zoho.com/books/help/reports/receivables.html)
- Zoho's Account Transactions report filtered by account (for example Bad Debt) is the documented way to tie AR-related postings back to the GL. — [Zoho KB: written-off invoices](https://www.zoho.com/us/books/kb/reports/written-off-invoices.md)
- Vendors such as HighRadius and Tesorio sell DSO and collections dashboards on top of NetSuite, which implies native KPI coverage is limited. — [Tesorio blog](https://www.tesorio.com/blog/improving-netsuite-ar-processes-a-practical-blueprint-for-netsuite-collections-workflow-automation-and-netsuite-dunning-automation); [HighRadius](https://www.highradius.com/product/collections-automation-software/erp/netsuite/)

### Inferences
- Opportunity for the PROAPPS design: show DSO (AR ÷ credit sales × days), overdue % (overdue ÷ total AR), and collected this period versus due this period (a simple CEI) in the AR summary strip. Global SMB competitors mostly do not show these.
- Reconciliation pattern: Aged Receivables total as at date X should equal the AR control account balance on the Balance Sheet at X. A "difference" check card, such as a Rp 0 check mark or a red variance that drills down to manual journals posted directly to AR, is a common accountant need. In Xero and QBO, manual journals to AR are a known cause of aging-versus-balance-sheet mismatches. [prior knowledge, unverified]

### Gaps
- No primary documentation was found for AR-to-GL reconciliation screens in Xero, QBO or Zoho.
- No vendor-sourced DSO or CEI widget was found in Xero, QBO or Zoho during this session.
- FreshBooks was not researched because of the tool-call budget.
- 2025–2026 AI collection features (for example Intuit Assist payment reminders, Xero JAX) were not verified.
