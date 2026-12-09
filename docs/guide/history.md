# Your history

## Past months

In **Check-in**, choose **Add a past month** to enter an earlier month. Clovolio looks up that
month's rates where it can (ECB reference rates for currencies); type any that are missing.
Past months are marked "Backfilled".

## Spreadsheet import

If you already track your money in a spreadsheet, use **Accounts → Import from a spreadsheet** (also offered before your first check-in):

1. Upload an `.xlsx` or `.csv` file, or paste rows from Google Sheets. The first step shows an
   example and offers two example `.csv` files (one row per month, or months as columns) to start from.
2. Map the columns. **Long** layout: one row per holding per month. **Wide** layout: months as
   columns. A live preview shows the first rows as Clovolio reads them.
3. Check the preview: months, new platforms and holdings, totals, and rows that could not be read.
4. Check the rates: a table shows each month's own rates where Clovolio found them (ECB for
   currencies, price history for coins; coins need `COINGECKO_API_KEY` and cover about the last
   year). USD stablecoins without history start at that month's USD rate. Fill in the empty ones and
   correct any; each month keeps its own rates.
5. Import.

Mappings can be saved for next time.

## Timeline

**Timeline** opens with the latest total, the change against last month and a year ago, the
all-time peak and how far you are from it. The chart draws liquid net worth month by month, and a
dashed line adds your **illiquid assets** (a house, a car, a business share) for total net worth,
so a dip that paid for something you still own reads as what it was. Markers show months where a
floor was lowered.

Each month with life events gets a numbered pin; the **Events** list uses the same numbers and shows
the total that month. Select a pin to jump to that month. Above the chart, a readout shows one month's liquid net
worth, illiquid assets and total net worth; click, tap or drag across the chart, or use the arrow keys on it, to
pick another month. **Month by month** shows one year at a time with a short summary of that year;
use the year buttons, or the links at the bottom, to change years.

Life events mark the months that explain a change: a pilgrimage, school fees, a trip, a new baby.
An event is what happened and when: a name, a month and a year, past months included. Money you
spent is already in your liquid net worth, and what you own (a house, a car) is an illiquid asset.

## Illiquid assets

**Accounts** lists your illiquid assets: things you own but can't spend soon, such as a house (land
and building together), a car or a share in a business. Add one with the month you bought it (or a
month you know its value), that value and a yearly change: below zero loses value (a car, -15 %),
above zero gains (property, 5 %). Each kind suggests a rate; you can set any rate.

Between recorded values, an asset's value changes month by month at its yearly rate. Once a year,
the check-in and Accounts ask whether it is still worth about the same: keep it, or type what it is
worth now (an appraisal, the tax value, an offer); the line restarts from there. Mark an asset sold
in the month you sold it; the money then shows up in your liquid accounts. Goals never count
illiquid assets.

## Notes and lessons

Notes you write when realigning are listed on the timeline with their month and goal.
