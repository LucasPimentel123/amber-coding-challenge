# Quotation extraction evals

These evals check whether the app extracts accurate prices, quantities and terms from
unfamiliar XLSX layouts and warns buyers when data is missing or ambiguous.

## How to run

Set `OPENAI_API_KEY` in the root `.env` and run all 28 cases from the repository root.
The evals make paid OpenAI calls and run outside CI.

```sh
docker compose run --rm --no-deps --build server bun run test:evals quotation-extraction
```

The suite reads 25 workbooks from [formats/](formats/) and generates three size matrices in memory.

## Coverage

- **4 challenge quotations** cover stacked offers, quantity tiers, multiple sheets and swapped headers.
- **3 size matrices** check that changing labels or removing one price preserves every size.
- **21 additional formats** cover merged cells, inconsistent headers, multilingual labels,
  localized numbers, formulas, duplicate SKUs, missing prices and a catalog with no offer.

## Evaluation methodology

The suite compares extracted offers against independently defined values for SKUs, quantities,
prices, discounts, totals, supplier, date, currency, payment terms and lead time.

Each case prints JSON. Check `silent` first. Any discrepancy without a matching warning fails
the test. Review `flagged` discrepancies even when a test passes. The `warnings` list can also
include genuine gaps in the workbook, such as a blank price.

The 21 format cases also fail on `flagged` discrepancies and verify item order and exact
source cells. Selected cases check warning codes and affected cells.

## Results

**28/28 cases passed** with `gpt-6.2-sol` across 33 scenarios and 231 line items, with no
silent or flagged discrepancies. Each workbook ran once. Results can vary across runs.

In a separate [model comparison](results/extraction-runs.md#model-comparison), Luna took
58% less time on average across the four challenge files but missed two rows in one file.
The verifier flagged the omissions. Terra matched Sol's accuracy and took longer.
Sol remains the default.
