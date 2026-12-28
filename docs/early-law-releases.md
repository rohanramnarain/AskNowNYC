# Early law search releases

Archived December 1–6, 2026 measurements. See the [current README](../README.md) for the shipping build.

## Status on December 1, 2026

The November 27 snapshot has **1,095 sections with full text** and **5,630 passages**. A separate catalog has **22,637 title and citation records** across the NYC Charter, Administrative Code, and Rules. The full-text selection includes housing, sanitation, waste collection, street use, traffic, parks, noise, local government, consumer and worker protections, and business. Exact citations outside the full-text selection can open the publisher’s version through the catalog. The catalog contains reference metadata and does not supply legal passages.

The snow-clearing and window-guard summaries now come directly from the applicable clauses. The snow summary preserves the overnight pause and the frontage and frozen-pavement exceptions. The window-guard summary preserves the duty to honor a written request and the fire escape and required-exit exceptions. Off-leash hours, overnight apartment heat, park idling, and sidewalk shed permits and renewals also use source-backed summaries. A changed or missing clause withholds its summary. The reply can still show source text and publisher links.

## December 3 retrieval update

Exact citations now bring the requested subdivision to the top when it is separately indexed. When the same number refers to several laws, the reply shows the matching indexed sections and relevant publisher links. The collection panel reports full-text coverage by book. The November 27 snapshot has full text for 1,095 of the 16,694 text-bearing sections in the source indexes. See the [coverage audit and next expansion candidate](docs/b2-corpus.md).

The default remains hybrid search. When the browser reports that Data Saver is on, AskNowNYC uses the keyword index and available rule summaries without downloading MiniLM files for that question. Exact citations use the local catalog and passages without loading the semantic model or building the keyword index. [Device profile](evaluation/pilot/retrieval-device-profile.md)

## December 4 answer update

The reply can ask for a fact that changes which rule applies, such as where a vehicle was idling. Adding that detail runs a fresh search for the current question. When the evidence falls short, the reply can still show relevant sources or say there is too little evidence to answer. A legal citation outside the full-text selection can still lead to the publisher.

Known rules with verified summaries lead with the answer and put a clickable citation beside it. The historical B3 release used Qwen to check some general answers. The current app uses existing verified rules and displays sources for other questions. A verified rule can ask for a missing fact when the cited law makes it relevant. The question then includes a citation that opens and highlights the legal text. A genuine clause can still be incomplete or inapplicable to a particular situation. The [B3 evaluation](evaluation/b3/README.md#source-conditions-and-clarifications) records answer, clarification, and abstention outcomes separately from retrieval.

## December 5 accuracy update

Questions that name a section or subdivision now keep answer evidence within that citation. The reply can withhold an answer when the named text does not resolve the question. Reviewed summaries account for off-leash location exclusions, the conditions that limit overnight heat, and the notice required for a private-driveway tow. Window-guard answers withhold conclusions about explicitly one- or two-unit buildings when the retrieved law concerns multiple dwellings. [Accuracy checks and replay instructions](evaluation/b3/README.md#accuracy-and-continuation-check)

One reviewed follow-up carries a cited condition into the next local search. For the electronics collection fee rule, the app can apply a clear reply to the exact verified clause. If the reader's reply leaves the agreement or eligibility uncertain, the app preserves those conditions or withholds a conclusion. Broader legal coverage still needs independent review.

## December 6 answer update

The app now has source-backed summaries for cash bill denominations, public drinking at permitted events, and the replacement deadline for a defective carbon monoxide detector. Answers can cite the precise paragraph when their highlight is within a single paragraph of a combined passage. The weekend-repair follow-up applies a verified distance to the law’s threshold and withholds a conclusion when the distance is uncertain. [Fresh browser results and replay](evaluation/b3/README.md#december-6-fresh-holdout)

A broader browser evaluation covers everyday questions involving housing notices, parking exceptions, noise, sanitation, and consumer and workplace rules. For reviewed scenarios the app can ask for one controlling fact and attach the exact clause before the reader responds. It checks the supplied detail against the verified rule and withholds conclusions that it cannot verify. [Everyday-question evaluation](evaluation/b3/README.md#everyday-questions-and-exceptions)
