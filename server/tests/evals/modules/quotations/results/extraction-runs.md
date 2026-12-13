# Quotation extraction results

## Verification regression run

**28/28 cases passed** with `gpt-6.2-sol`. Across 33 scenarios and 231 line items, there were
no silent or flagged differences. The run covered each workbook once in four overlapping
batches. Cases 03, 05 and 07 produced no warnings.

### What changed after the first format run

The first run of the 21 additional formats took 157 seconds with `gpt-6.2-sol` at default
reasoning effort. It passed 20 cases, including the combined holdout. All 23 scenarios and
63 line items were present, with no silent differences.

- **Localized numbers (07)** failed verification. The model read the values correctly,
  but the verifier cleared `1.000`, `8,50` and `9,50` and emitted `source_value_mismatch`.
  The updated verifier uses locale, consistent column formatting or verified arithmetic
  to resolve ambiguous numbers.
- **Product cards (03) and repeated headers (05)** produced seven false
  `possible_skipped_row` warnings. The verifier now excludes verified item cells, repeated
  headers, aggregate rows and standalone page markers from the skipped-row check.

## Initial extraction trials

The first `gpt-6.2-sol` run used default reasoning effort. All 10 scenarios and 168 line
items matched. All warnings corresponded to gaps in the source. Timings include XLSX intake,
extraction, source verification and consistency checks. They exclude fixture loading,
scoring and persistence. The matrix cases ran separately and overlapped the sample run.

| Workbook | Scenarios | Lines | Elapsed | Findings |
| --- | ---: | ---: | ---: | --- |
| quotation_1 | 2 | 40 | 64.016 s | Both stacked blocks retained. Missing payment terms, lead time and currency flagged in both. A bare $ is ambiguous. |
| quotation_2 | 2 | 50 | 52.837 s | Both quantity tiers retained. Missing supplier and currencies flagged. Blank prices in C14 and C15 flagged only at 5,000 units. |
| quotation_3 | 2 | 46 | 76.085 s | Both sheets matched, including discounts, totals, 40/60 payment and 60 days. |
| quotation_4 | 1 | 23 | 38.695 s | All quantities and unit prices matched despite swapped Chinese headings. Missing payment terms flagged. |
| Size matrix | 1 | 3 | 8.603 s | All sizes matched. |
| Synonyms | 1 | 3 | 9.498 s | Same offer as the base matrix. |
| Missing M price | 1 | 3 | 6.884 s | M retained with a null price and a missing price warning. |

## Model comparison

The comparison uses the first run of each case per model at default reasoning effort.
To reproduce it, add `-e OPENAI_MODEL=gpt-6-luna` or `-e OPENAI_MODEL=gpt-6.1-terra` before
`server` in the [full suite command](../README.md#how-to-run).

| Workbook | Terra | Luna | Sol | Luna findings after verification |
| --- | ---: | ---: | ---: | --- |
| quotation_1 | 59.539 s | 25.003 s | 64.016 s | The verifier rejected USD inferred from ambiguous dollar signs in H17 and H37. Both currencies ended up null as expected. |
| quotation_2 | 63.685 s | 21.958 s | 52.837 s | Three unmatched SKUs and one line with a null SKU in the 5,000-unit tier. All four differences were flagged. |
| quotation_3 | 87.863 s | 29.059 s | 76.085 s | Both sheets matched. |
| quotation_4 | 46.067 s | 20.538 s | 38.695 s | Swapped headings handled correctly. |
| Size matrix | 7.764 s | 3.468 s | 8.603 s | All sizes matched. |
| Synonyms | 8.598 s | 3.690 s | 9.498 s | All sizes matched. |
| Missing M price | 7.591 s | 2.663 s | 6.884 s | Missing price flagged as expected. |

On the four supplied files, Luna averaged 24.14 seconds versus 57.91 for Sol, a 58.3%
reduction. Terra averaged 64.29 seconds, 11.0% longer than Sol. Sol and Terra matched
all seven workbooks without discrepancies.

Luna passed all seven tests because none of the discrepancies were silent. In
`quotation_2`, Luna cited `1!A13` instead of `Sheet1!A13`, so the verifier cleared the SKU.
Rows 14 and 15, both with blank prices, were missing from the 5,000-unit tier.

A repeat of that file took 21.818 seconds and matched all 50 lines, including both
missing-price warnings. The repeat overlapped the main run and is excluded from the
averages. More paired runs would be needed to estimate how often a model drops lines.
