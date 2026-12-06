# AskNowNYC search performance

Measured 2026-12-06 on corpus build `2fcdf6ca58660e54`, with 1095 sections and 5,630 passages.

Both engines received the original question across all three books. BetaNYC’s unmodified MCP keyword ranker searched the selected whole sections. AskNowNYC returned its production hybrid passage rankings. A hit requires every annotated citation or citation prefix in the correct book within the first five or ten displayed results. Repeated passages occupy a result slot. AskNowNYC’s MiniSearch-only results provide an additional comparison.

14 of 15 section-retrieval questions fall within the snapshot. The all-section-question denominator counts missing authorities as misses. Two more upstream questions test chapter and version tools. AskNowNYC expands residential heating questions with minimum-temperature terminology. The winter-heating question was known during development. These scores measure retrieval. The [separate answer evaluation](b3/README.md) covers a limited sample of questions.

| Questions | BetaNYC top 5 | BetaNYC top 10 | Hybrid top 5 | Hybrid top 10 | AskNowNYC keyword top 5 | AskNowNYC keyword top 10 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| In scope | 13/14 (92.9%) | 13/14 (92.9%) | 14/14 (100.0%) | 14/14 (100.0%) | 14/14 (100.0%) | 14/14 (100.0%) |
| All section-retrieval questions | 13/15 (86.7%) | 13/15 (86.7%) | 14/15 (93.3%) | 14/15 (93.3%) | 14/15 (93.3%) | 14/15 (93.3%) |

## Per-question ranks

| ID | Original question | Expected authority | Scope | BetaNYC keyword | AskNowNYC hybrid | AskNowNYC keyword |
| --- | --- | --- | --- | ---: | ---: | ---: |
| Q01 | Which Charter section sets up the Independent Budget Office? | Charter § 259 | In scope | 1 | 1 | 1 |
| Q02 | Where is the City Administrative Procedure Act's rulemaking section in the Charter? | Charter § 1043 | In scope | 1 | 1 | 1 |
| Q03 | What does the Charter say about the Uniform Land Use Review Procedure? | Charter § 197-c | In scope | 1 | 1 | 1 |
| Q04 | Which Charter section covers civilian complaints against police officers? | Charter § 440 | In scope | 1 | 1 | 1 |
| Q05 | Which Charter section sets up community boards? | Charter § 2800 | In scope | 1 | 1 | 1 |
| Q06 | Which Charter section creates the Office of Administrative Trials and Hearings? | Charter § 1048 | In scope | 2 | 1 | 1 |
| Q07 | What are Chapter 1 and Chapter 2 of the Charter about? | Charter chapters 1 and 2 | Chapter overview | — | — | — |
| Q08 | Where is NYC's Open Data Law in the Administrative Code? | Administrative Code § 23-50… | In scope | 1 | 1 | 5 |
| Q09 | What is the penalty for a sidewalk shed left up too long? | Administrative Code § 28-220.1 | In scope | 1 | 1 | 1 |
| Q10 | How long can a sidewalk shed stay up? | Administrative Code § 28-220.1 | In scope | 1 | 1 | 1 |
| Q11 | Which Charter sections deal with the sinking fund? | Charter § 292 | Outside the corpus | — | — | — |
| Q12 | How current is the law text this server has? | Corpus version information | Version check | — | — | — |
| Q13 | Is it illegal to leave my car engine idling? | Administrative Code § 24-163 | In scope | 1 | 1 | 1 |
| Q14 | How warm does my landlord have to keep my apartment in winter? | Administrative Code § 27-2029 | In scope | Miss | 1 | 1 |
| Q15 | Where is smoking banned in NYC? | Administrative Code § 17-503 | In scope | 5 | 1 | 1 |
| Q16 | How many terms can a city council member serve? | Charter § 1138 | In scope | 3 | 1 | 5 |
| Q17 | Who appoints the police commissioner? | Charter § 431 | In scope | 1 | 1 | 4 |

[Pinned BetaNYC questions](https://github.com/BetaNYC/nyc-charter-laws-rules/blob/c12ccc8ff95eb4cb225b0884fe95896c60ae90e4/eval/questions.json) · [BetaNYC search code](https://github.com/BetaNYC/nyc-charter-laws-rules/blob/c12ccc8ff95eb4cb225b0884fe95896c60ae90e4/src/corpus.ts) · [Ranked source IDs and checksums](../public/data/search-performance.json)

Run `npm run evaluate` to repeat the comparison. Use `npm run evaluate -- --write` to update both the downloadable results and this report.
