This long document is intended to share my thought process during the implementation of the app. 

# Product catalog modeling

The first important decision I had to make was how to model the product catalog. When I
examined `products.csv`, I noticed that several rows described variants of the same product.
I wanted those variants to share a parent that would hold the attributes they had in common.
That led me to split the catalog into two tables, `products` and `product_variants`.

## Choosing how to represent variant attributes

Most SKUs followed a `CODE-COLOR-SIZE` pattern. The code identified the parent product,
while color and size distinguished its variants. The next question was whether to give
`color` and `size` their own columns on `product_variants` or use an entity-attribute-value
(EAV) model along the lines of Akeneo or Plytix.

I chose fixed columns for two reasons. First, the challenge defined `products.csv` as the
source of truth. I took that to mean I could design for this catalog without having to
support other seed files that might introduce new variant attributes.

Second, an EAV model would have made both reads and writes more complex. The catalog
wasn't the core of the challenge, and I couldn't see a need for that flexibility in the
data I had.

## Handling incomplete data

Some rows had no product name. In production, I'd ask the person uploading the data
to correct it. I didn't want to guess what they meant or silently change their data.
For this challenge, I made fields such as `products.name` nullable so I could import
those rows with the missing values intact.

# Backend architecture

I chose a modular monolith and applied principles from Clean Architecture. I knew this
could look like overengineering for a project of this size. Part of my reasoning was
the setting. In a coding challenge for a hiring process, I wanted to demonstrate how
I approach backend design, and I thought this project gave me a good opportunity to do that.

## Separating business rules from external dependencies

Reading the brief, I noticed that most of the business rules were deterministic. They
covered SKU matching, offer validation, whose turn it was to negotiate, when to stop,
which offers were eligible and how to calculate purchase order totals.

Those rules sat alongside operations with very different characteristics. The application
had to read XLSX and CSV files and call language models whose responses could vary from
one call to the next.

I wanted to follow the *functional core, imperative shell* pattern. The core would make
business decisions from the data it received. The surrounding code would handle operations
such as reading a workbook or calling a model. Clean Architecture gave me a way to keep
related rules together while limiting their dependencies on the rest of the system.

## Keeping the AI provider replaceable

In a system where agents rely heavily on external models, I think it's especially important
to keep provider-specific code out of the application core. I wanted to make switching
providers as simple as possible without having to revisit the business rules.

# Testing and code quality

I wanted to move quickly without sacrificing code quality. I saw a well-tested codebase
and continuous integration as a way to get feedback on each change as I worked.

I focused unit tests on the core of the application, especially the business rules.
I used integration tests to check that the components worked together as expected.

To help the coding agent write cleaner TypeScript, I brought in a skill I'd already
been using on other projects.

# Multi-tenancy and brand isolation

As soon as I saw that `products.csv` contained products from more than one brand,
I knew the application needed to support multiple brands and keep their data separate.
I treated each brand as a tenant.

I started by filtering queries by brand in the application. I knew from Amber Factory's
tech stack documentation that Amber combined application-level filters with row-level
security (RLS) in the database. I decided to follow that approach and add RLS in
PostgreSQL. I wanted the database to enforce brand isolation even if I missed a filter
in a query. It was also an opportunity to demonstrate how I'd implement multi-tenancy.

Authentication was outside the scope of the challenge. Users can choose the active brand
freely. Once they select a brand, the application and database restrict reads and writes
to that brand's data.

# Quotation extraction

After looking through the four sample quotations, I was convinced I needed an LLM to
interpret the spreadsheets. The parser had to handle labels in different languages and
make sense of layouts I hadn't seen yet. The four examples gave me a starting point,
but I couldn't predict how the next supplier would structure a quotation.

The tradeoff was that an LLM could give me different answers for the same workbook.
I wanted the flexibility of a model to interpret the layout, but I also needed
deterministic checks on the data it extracted.

## Building a regression suite

The range of possible layouts was open-ended. Given the time I had, I decided the most
efficient way to improve extraction was to build up a regression suite as I went.

I borrowed an idea from data augmentation and created additional XLSX quotations that
presented the data in different ways. I used coding agents to help me run the evals,
investigate failures and fix the issues they exposed.

The model's output could vary, but the scoring rules stayed the same. I could compare
each extraction against the expected values for that workbook and rerun earlier cases
to see whether a fix for one layout had broken another. I repeated that process until
I was satisfied with the range of layouts covered and the results.

## The maintenance tradeoff

I was more confident in the extraction results than in the long-term maintainability
of the verification code. Many checks relied on complex regular expressions that
would be difficult to maintain in production. For a development environment and the
time available in this challenge, I was comfortable with that tradeoff.

# File processing and background extraction

## Keeping uploads inside the API

For the challenge, I was running a single API instance locally in Docker, with no
production data. I decided to store the original XLSX alongside the quotation in
PostgreSQL and let the API read it. Adding object storage and a separate worker felt
unnecessary for that environment.

The main drawback was that parsing a large workbook could block the API and consume
a lot of memory. In one test, a 5 MB workbook containing 1.5 million cells took
3.6 seconds to parse and used 1.1 GB of memory. A limit on the upload size alone
would have let that file through.

I limited uploads to 10 MB and checked the sizes declared in the XLSX archive before
SheetJS opened it. I allowed up to 50 MB of uncompressed content overall and 5 MB for
the parts SheetJS would parse. After parsing, I limited the input to the model to
10,000 populated cells.

## Why extraction runs in the background

In the first extraction trials, the default model took 39 to 76 seconds to process
each of the four sample quotations. I didn't want the buyer to have to keep the upload
page open for that long. The API saves the workbook and returns the quotation ID with
HTTP 202. The buyer can follow the progress or come back to the quotation later.

I kept the queue in memory because a single Bun process could handle one extraction
at a time. That let me avoid adding a message broker. Only the brand and quotation IDs
wait in memory. On startup, the API rebuilds the queue from pending records in PostgreSQL.

The model call runs outside a database transaction. Once verification finishes, the API
saves the results and final status together. If the process stops after the model responds
but before the results are saved, the API can repeat the model call on restart.

## Duplicate uploads and retries

I used a SHA-256 hash of the file contents to identify duplicate uploads within each
brand. Uploading the same bytes under a different filename returns the existing quotation.
Saving the workbook again in a spreadsheet editor can change its bytes, so this check
only catches identical files.

Retrying a failed extraction is a separate action that reuses the stored workbook.
The API schedules the retry only if it successfully changes the quotation's status from
failed to processing. That keeps two simultaneous retry requests from queuing the same
work twice.

## What I'd change for production

The size checks rely on the archive's declared sizes, and the parser still runs in a
process with database access. Storing every upload in PostgreSQL also means the database
grows with every new file.

Before processing real supplier files, I'd move uploads to object storage, scan them
and run the parser in an isolated worker with its own resource limits and no database
credentials. I'd make workbook intake a step in a durable workflow. With multiple API
instances, I'd also need a shared way for a worker to claim a pending extraction.

# AI negotiations

## Agent autonomy

I wanted the buyer's priorities and changes in supplier capacity to shape the conversation.
A fixed discount schedule would have decided much of the outcome before the agents exchanged
a message. I let the Brand Agent choose whom to contact and what to ask for, and each
supplier decide when to concede or hold firm.

I kept the round limits and offer eligibility rules in code. When Supplier 2 reports that
it can only fulfill 60% of the order, the application reassesses its earlier offers and
the Brand Agent can adjust its strategy without restarting. The agent weighs the buyer's
preferences when recommending an eligible final offer.

## Negotiation orchestration

With two tools and at most eight supplier interactions, I chose a TypeScript loop that
handles one reply at a time. That way, each reply can inform the next request, even
within the same round. PostgreSQL already held the history I needed to resume a negotiation.
Adding LangGraph checkpoints would have meant keeping a second copy of that state in sync.

## Supplier simulation

The brief gave each supplier a relative price position. I used that ordering to set a
different range for each supplier's price floor. At the start of a negotiation, I drew
one multiplier per supplier and saved it so the floor stayed consistent across rounds
and retries. Each supplier could offer a discount by reducing its markup over that floor.

I treated the stated lead times and payment terms as the best terms each supplier could
offer. For example, Supplier 2 could open at 40 days and negotiate down to 25. Quality
ratings stayed fixed.
