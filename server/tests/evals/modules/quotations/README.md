# Quotation extraction evals

Follow the [Docker instructions](../../../../../README.md#tests). The runner reads the four
original workbooks from `/samples` (override with `SAMPLE_QUOTATIONS_DIR`). To run only the
three generated cases, omit the volume mount and append `-t "size matrix"` to the command.
Each case sends one workbook to OpenAI. Run these evals locally, outside CI.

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
