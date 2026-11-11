---
title: SST report
description: Set your SST taxable periods and registration numbers, see a summary of your SST-02 return to copy into MySST, and mark returns as filed.
order: 51
ask: How much service tax do I owe for this taxable period?
screen: /finance/sst-report
---
The SST Report is a summary of your SST-02 return, to copy into MySST. Nothing is sent to Customs (JKDM) from here. You also keep your SST settings on this screen.

## Who can do this

- Everyone in the workspace can see the SST settings and the return.
- Only owners and admins can change the SST settings, the typed-in figures, and mark a return as filed. Others see "Only an owner or admin can change SST settings."
- In the demo workspace nothing can be changed.

## Steps

### Set up SST

1. Open **SST Report** under **Compliance** in the Bendahara menu.
2. In **SST settings**, choose the pair of months under **Periods follow**: the two months of each taxable period, from your Customs (JKDM) registration.
3. Under **Service tax counted on**, choose **Payment received** or **Invoice issued (approved by Customs)**. **Payment received** is the default, and it is the basis the law asks for.
4. Type your **Service tax no.** and **Sales tax no.** If your company details have an SST number and both numbers here are still empty, you can click **Use for service tax** or **Use for sales tax**.
5. Click **Save**.

Until the taxable period is set, the screen asks you to set it to see your return.

### Read the return

1. Choose **Service tax** or **Sales tax**, and the **Taxable period**, at the top.
2. The return shows **Part A** (the business and the period), **Part B1** (Sales / Service Details: taxable services or goods, by kind), **Part B2** (value and tax at each rate) and **Deductions and tax payable** (items 13 and 14).
3. Sales tax is counted when the goods are sold, by the invoice date. Service tax is counted on the basis you chose.

**Payment basis** counts the tax when the money arrives: the service return follows the receipts, and the note under Part A says so. A credit note issued since lowers what its invoice still owes, and that fall comes out as 13(a) rather than a smaller Part B2 line.

Part D (sales / services exempted from tax / non-taxable service, item 18 on a sales return) is worked out once invoice lines can carry an exemption reason. Imported services and debit notes are not counted yet. Items 15 and 16 (late payment penalty) are worked out by Customs in MySST, so they are not shown.

### Before you file

Under the return, Bendahara may show "Not on the form" notes. Check each one before you copy the figures into MySST:

- Service tax: "… at a rate with no item on this return. Either the rate is wrong or the line needs another tax type. Fix it before you file."
- Sales tax: "… at a rate with no item on this return. If the rate or tax type is wrong, fix it before you file. If it is a Part C (item 17) good, a Schedule 2 good taxed at a rate other than 5% or 10%, add it on the form yourself: this return does not count Part C yet."
- "… no SST tax type. Set one before you file."
- "item 14 is below zero because this period's deductions are more than its tax. Check with Customs (JKDM) how to claim it before you file."

### Type in figures from Customs

In **Typed-in figures**, owners and admins can enter figures from Customs' approvals and your own records, then click **Save**:

- Service tax: **11(e) Credit and charge cards (number)**, **13(c) Approved service tax deduction (RM)** and **13(d) Bad debt relief (approved) (RM)**.
- Sales tax: **13(b) Sales tax deduction (RM)**, **13A Adjustment under sales tax deduction (RM)** and **13(d) Bad debt relief (approved) (RM)**.

These figures save against the period and tax type they were typed for. Saving them on a return that is marked filed is refused until the mark is taken off.

### Mark a return as filed

Bendahara cannot see MySST, so you mark a return as filed yourself. In **Periods**, each period shows its due date and what is payable, with **Open**, **Not filed** or **Marked filed**. Once a period has ended, click **Mark as filed**. Click **Undo** to take the mark off.

A voided invoice or credit note counts in no return. While a return is marked filed, its figures cannot change without anyone noticing: an invoice or credit note on it cannot be voided, and a draft dated inside its period cannot be posted or issued.

- A sale that falls through after filing is corrected with a credit note, which goes in 13(a) of the period it is dated in.
- An invoice or credit note that should never have been issued is an amended return (Pindaan): click **Undo** to take the mark off, void it, and file the amended return in MySST.
- A credit taken back after filing is a debit note, which Bendahara does not issue yet.
- A draft invoice dated inside a filed period: date it in the current period, or take the mark off and file an amended return.
- A draft credit note dated inside a filed period: date it in the current period. A credit note for tax declared in an earlier return is deducted in the period it is issued.
- A draft receipt dated inside a filed period, on payment basis: date it in the current period. A receipt already on a filed return is voided only after taking the mark off, and the amended return follows.

On a workspace that counts service tax on **Payment received**, a receipt is held to the same rule, because there the return follows the receipts: posting one dated inside a filed period would add its share of the invoice's tax, and voiding one already on the return would take the share away, so both are refused. On **Invoice issued** basis a receipt moves no return figure, so nothing is refused.

## Check before you file

The return follows what Bendahara does, which is not always the same as the official rules. These are the rules at the time of writing; check with Customs (JKDM) for the current ones.

- **Service tax by invoice date.** By law, service tax is due when payment is received, or once 12 months pass without payment. Counting it by invoice date needs written approval from Customs' Director General. Choose **Invoice issued (approved by Customs)** only if you have that approval.
- **Exchange rate.** For an invoice in another currency, Customs Public Ruling 3/2026 asks for the selling rate at the time of supply, from one source, used consistently. Bendahara fills in Bank Negara Malaysia's 5 pm selling rate. If you type your own rates, keep to one source.
- **Credit notes.** Bendahara splits a credit note's tax in the same proportion as its invoice. On an invoice with lines at both 6% and 8%, or with some lines exempt, check that the credit note's tax matches the lines you actually credited.
- **Rounding.** SST is rounded line by line, so a total can differ by a few sen from tax worked out on the whole invoice.
- **Specific-rate sales tax.** Goods taxed at a specific rate (item 17 on the SST-02 form, per litre or per kilogram) are not supported. Work those out yourself.

## Common problems

- **"You can mark a return as filed once its period has ended."**
- **"This return is marked filed. Undo the mark to change its figures."**
- **"Only an owner or admin can mark a return as filed."**
- **"This invoice is on the … return, which is marked filed. Issue a credit note instead. …"** or **"This credit note is on the … return, which is marked filed. …"** See **Mark a return as filed** above.
- **"This invoice is dated in the … return, which is marked filed. …"** or **"This credit note is dated in the … return, which is marked filed. …"** when you post or issue a draft. See **Mark a return as filed** above.
- **"This receipt is dated in the … return, which counts service tax on the money received. …"** or **"This receipt is on the … return, which counts service tax on the money received. …"** when you post or void a receipt, on a workspace that counts service tax on payment received. See **Mark a return as filed** above.

## Related

- [Products and services](/docs/bendahara/products)
- [Invoices](/docs/bendahara/invoices)
- [Accounting settings](/docs/bendahara/settings)
