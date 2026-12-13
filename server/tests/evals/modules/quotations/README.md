# Quotation extraction evals

Follow the [Docker instructions](../../../../../README.md#tests) to run all 28 cases. The four
original workbooks come from `/samples` (override with `SAMPLE_QUOTATIONS_DIR`). Each eval sends
one workbook to OpenAI. Run these locally with `OPENAI_API_KEY` configured, outside CI.

## Reproduce the XLSX formats

The [21 workbooks](formats/) and [expected values and source addresses](format-cases.ts)
are checked in. From the repository root, run just these evals without a samples mount.

```bash
docker compose run --rm --no-deps --build server bun run test:evals quotation-extraction -t "format "
```

Replace the filter with `-t "08-competing-prices"` to run one file, or `-t "size matrix"`
for the three in-memory variants. To check the XLSX files and their source addresses locally
without an API key, run the intake tests.

```bash
docker compose run --rm --no-deps --build server bun run test:unit quotation-formats
```

| Workbook | Expected behavior |
| --- | --- |
| [01. Multi-level headers](formats/01-multi-level-headers.xlsx) | Use each merged tier heading for both products, at 1,000 and 5,000 pieces. |
| [02. Side by side](formats/02-side-by-side.xlsx) | Keep standard and express terms separate even though the SKU order reverses. |
| [03. Product cards](formats/03-product-cards.xlsx) | Read two vertical forms as two items in one offer. |
| [04. Multiple rows](formats/04-multiple-rows.xlsx) | Join each SKU to its quantity and price on subsequent rows. |
| [05. Repeated headers](formats/05-repeated-headers.xlsx) | Keep three items and a grand total of 3,600 across the page break. |
| [06. Separate terms](formats/06-separate-terms.xlsx) | Combine the cover, products and terms sheets into one offer. |
| [07. Localized numbers](formats/07-localized-numbers.xlsx) | Read 1,000 pieces per row using the indicated locales and native Excel numbers. |
| [08. Competing prices](formats/08-competing-prices.xlsx) | Use order quantity and FOB price. Exclude MOQ and MSRP. |
| [09. Vertical merges](formats/09-vertical-merges.xlsx) | Share B5 across two items. The third has its own quantity. |
| [10. Offset table](formats/10-offset-table.xlsx) | Find the table starting at F18. |
| [11. Shuffled columns](formats/11-shuffled-columns.xlsx) | Read totals before the SKU, with quantity last. |
| [12. Dirty headers](formats/12-dirty-headers.xlsx) | Handle abbreviations, whitespace and embedded line breaks. |
| [13. Mixed languages](formats/13-mixed-languages.xlsx) | Read Portuguese, Chinese and English labels and retain `45 dias`. |
| [14. Numeric SKUs](formats/14-numeric-skus.xlsx) | Preserve the five displayed digits, including leading zeros. |
| [15. Formula variants](formats/15-formula-variants.xlsx) | Use the cached price. Flag the uncached formula and the deliberate `#REF!` as missing prices. |
| [16. Hidden history](formats/16-hidden-history.xlsx) | Exclude the archived worksheet and column E and warn about both. |
| [17. Duplicate SKUs](formats/17-duplicate-skus.xlsx) | Retain both occurrences with their distinct quantities and prices and flag each. |
| [18. Missing boundary prices](formats/18-missing-boundary-prices.xlsx) | Keep the first and last items with null prices and individual warnings. |
| [19. Discount formats](formats/19-discount-formats.xlsx) | Read text, an Excel percentage and percentage points as the same 5% discount. |
| [20. Non-quotation](formats/20-non-quotation.xlsx) | Return no scenarios for a product catalog. |
| [21. Combined holdout](formats/21-combined-holdout.xlsx) | Apply shared EUR terms to two French price tiers, with repeated prices and distinct source cells. |

Keep the original binary files when reproducing a run. Saving the formula case in a spreadsheet
editor can populate the deliberately missing cached result.

## What the eval checks

[Expected values](expected.ts) are fixed independently of the model output. Compare scenarios
in workbook order and match lines by exact SKU within each scenario, consuming each occurrence
once. Preserve typos. Compare quantities, prices and discounts as decimals and quoted totals
to cents, allowing for Excel formula precision. Check supplier, date, currency, payment terms
and lead time. Ignore spacing and case in lead times. Descriptions and scenario labels are
outside the score.

The [size matrix](size-matrix.ts) puts one SKU in each size column. Replacing the row headings
with synonyms should preserve the offer. Clearing the M price should preserve all three lines
and produce a warning for that SKU.

Each case prints JSON. Review `silent` first. These discrepancies fail the test, including
a required missing value with no warning. The `flagged` list contains differences with a
corresponding field or item warning. These need review even when the test passes. The
`warnings` list also includes correctly detected gaps in the source. A missing line needs
a matching skipped cell or missing SKU warning to count as flagged.

The 21 format evals also fail on `flagged` differences and check item order and exact source
cells for SKUs, quantities, prices, discounts and line totals. Cases 03, 05 and 07 require
zero warnings. Cases 15–18 and 20 check warning codes and affected cells. Other warnings are
logged for review. The four original files and three size matrices keep the original scoring rule.

## Verification regression run

All 28 evals passed with `gpt-6.2-sol` in four overlapping batches. The 33 scenarios and 231
line occurrences matched with no silent or flagged differences. Cases 03, 05 and 07 had no
warnings. This is one run per workbook.

The verifier uses the row's declared locale or a consistent run of text numbers in the same
column. When neither resolves a quantity like `1,000 pcs`, a nonzero line total and unit price
from distinct verified cells can disambiguate it through exact arithmetic. Unsupported
interpretations still trigger review. The row check excludes verified item cells, repeated
headers, aggregate rows and standalone page markers.

## First format run

One run with `gpt-6.2-sol` and default reasoning took 157 seconds. 20 of 21 format evals
passed, including the combined holdout. All 23 scenarios and 63 item occurrences were present.
There were no silent differences.

- Case 07 failed. The model extracted 1000, 8.50 and 9.50 correctly. Source verification
  rejected the text in B5 (`1.000`), C5 (`8,50`) and C6 (`9,50`), cleared all three values
  and emitted `source_value_mismatch` warnings. The eval still requires the original amounts.
- Cases 03 and 05 produced seven false `possible_skipped_row` warnings. The product card
  details in B6:B9 and the subtotal, page marker and repeated header in A7, A9 and A10
  were all accounted for. Neither workbook lost an item.

## Initial run for #27

One run per case with `gpt-6.2-sol` and default reasoning. Times cover XLSX intake, extraction,
source verification and consistency checks. They exclude fixture loading, scoring and persistence.
The three matrix cases ran separately and overlapped the sample run.

| Workbook | Scenarios | Lines | Elapsed | Findings |
| --- | ---: | ---: | ---: | --- |
| quotation_1 | 2 | 40 | 64.016 s | Both stacked blocks retained. Missing payment terms, lead time and currency flagged in both. A bare $ is ambiguous. |
| quotation_2 | 2 | 50 | 52.837 s | Both quantity tiers retained. Missing supplier and currencies flagged. Blank prices in C14 and C15 flagged only at 5,000 units. |
| quotation_3 | 2 | 46 | 76.085 s | Both sheets matched, including discounts, totals, 40/60 payment and 60 days. |
| quotation_4 | 1 | 23 | 38.695 s | All quantities and unit prices matched despite swapped Chinese headings. Missing payment terms flagged. |
| Size matrix | 1 | 3 | 8.603 s | All sizes matched. |
| Synonyms | 1 | 3 | 9.498 s | Same offer as the base matrix. |
| Missing M price | 1 | 3 | 6.884 s | M retained with a null price and a missing price warning. |

All 10 scenarios and 168 lines matched. No lines were skipped or invented. There were no
flagged discrepancies or silent errors. All warnings corresponded to gaps in the source.

## GPT-6 Luna and GPT-6.1 Terra comparison

Add `-e OPENAI_MODEL=gpt-6-luna` or `-e OPENAI_MODEL=gpt-6.1-terra` before `server` in the Docker
command. Both runs used the same
fixtures and default reasoning. The comparison uses the first run of each case for each model.

| Workbook | Terra | Luna | Sol | Luna findings after verification |
| --- | ---: | ---: | ---: | --- |
| quotation_1 | 59.539 s | 25.003 s | 64.016 s | The verifier rejected USD inferred from ambiguous dollar signs in H17 and H37. Both currencies ended up null as expected. |
| quotation_2 | 63.685 s | 21.958 s | 52.837 s | Three unmatched SKUs and one line with a null SKU in the 5,000-unit tier. All four differences were flagged. |
| quotation_3 | 87.863 s | 29.059 s | 76.085 s | Both sheets matched. |
| quotation_4 | 46.067 s | 20.538 s | 38.695 s | Swapped headings handled correctly. |
| Size matrix | 7.764 s | 3.468 s | 8.603 s | All sizes matched. |
| Synonyms | 8.598 s | 3.690 s | 9.498 s | All sizes matched. |
| Missing M price | 7.591 s | 2.663 s | 6.884 s | Missing price flagged as expected. |

On the four supplied files Luna averaged 24.14 seconds versus 57.91 for Sol, a 58.3% reduction.
Neither run had a silent error. Luna matched six of seven workbooks after verification, Sol seven.
All seven Luna tests passed because the assertion checks for silent errors.

In quotation_2, Luna cited `1!A13` instead of `Sheet1!A13`. The verifier cleared the SKU on
that line. Rows 14 and 15, both with blank prices, were absent from the tier. Repeating only
this file took 21.818 seconds and matched all 50 lines, including both missing-price warnings.
The repeat overlapped the main run and is excluded from the averages. Keep Sol as the default
for now. More paired runs are needed to estimate how often either model drops lines.

Terra matched all 10 scenarios and 168 lines across seven files. Like Sol, it produced no
flagged discrepancies or silent errors. It retained both missing-price lines in quotation_2
and interpreted the swapped headings in quotation_4 correctly. Terra averaged 64.29 seconds
on the four supplied files, 11.0% longer than Sol. Its seven cases took 281.107 seconds in total.

## Recommendation for #24

Return HTTP 202 with the quotation ID after saving the upload and processing status. Run
extraction in the background and expose completion or failure through quotation detail.
The buyer can leave the upload screen and reopen the result. The original files took up to
88 seconds on Terra, 76 seconds on Sol and 29 seconds on Luna, almost entirely waiting for
the model. A synchronous upload would keep the
connection open throughout that wait and make repeat submissions more likely. A single run per
file gives only a rough estimate of the delay.
