# B34.6 resident-written holdout pilot

This draft tests whether residents understand the scenarios and whether independent reviewers can score their questions consistently. The proposed pilot is 10 consenting adult NYC residents, four cards each, for up to 40 drafts. Invite residents from all five boroughs and include Spanish and mixed-language writers. Set aside about 20 minutes per session. This pilot does not establish citywide or language-wide accuracy.

Use the [bilingual invite](invite.md) to recruit and the [first-session run sheet](first-sessions.md) to assign [scenario cards](scenarios.md). Give participants only their assigned cards in their preferred language. The facilitator keeps this guide and the [blank scoring sheet](scoring-sheet.tsv).

## Run the session outside the app

1. Explain that the study is optional. Ask permission to keep and privately replay only the fictional questions they choose to hand over. Tell them they may skip a card, edit their wording, stop, or withdraw their contribution before the freeze. Give them a random contributor code they can use to withdraw.
2. Let the resident draft on paper or in an offline note before seeing the app, tool names, or example questions. Rotate four cards from their assigned pool. Let wording, shorthand, and errors stand. If they include a street address, a precise location pin, or identifying details, ask them to remove it before accepting the draft. The named neighborhoods, boroughs, community districts, and landmarks on the cards are sufficient.
3. Manually transcribe only the final accepted drafts into a private local fixture outside the repo. Use random contributor and case IDs. Return paper drafts and leave private notes with the resident. Keep names, contact details, discarded drafts, recordings, keystrokes, and pause history out of study records. Delete the private fixture once review and any agreed follow-up are complete.
4. Keep the scoring sheet local and use case IDs in issue notes. It has no question-text field. Report counts and non-identifying findings, with sparse demographic breakdowns combined or omitted. Keep both the fixture and completed sheet out of GitHub. No study forms, analytics, logging, or collection run in AskNowNYC.

### Assign the holdout before collection

Assign seven contributors to development and three to holdout before sharing cards. Keep participants and scenario families wholly in one split, including translations and paraphrases. Use the pools below for the pilot. Rotate cards so each is tried at least once in its assigned pool. If the opted-in count is smaller, report the realized sizes and keep the split intact. Keep holdout wording and labels from anyone using the development cases to tune the app.

## Facilitator-only scoring cues

These are candidate outcomes. Reviewers label the resident's actual wording and the pinned build's intended coverage. If someone asks a different question or leaves out another crucial fact, score the question they wrote. Agree support boundaries for each language before replay. Record language gaps separately when the underlying task is supported.

| Card | Pilot split and family | Task and evidence to check |
|---|---|---|
| R01 | Development · Heat | `law.rule_summary`. Check that the daytime rule cites the right clause and asks for or explains the missing outdoor temperature before deciding whether the apartment meets the requirement. |
| R02 | Development · Heat | `heat.outdoor_exposure`. Check the neighborhood match and that any historical temperature is labeled with its source and measurement context. |
| R03 | Holdout · Food access | `foodscape.nearby/snap`. Check the Saturday schedule or its stated limits and the appropriate ACCESS NYC SNAP link. Treat both parts as one supported journey. |
| R04 | Holdout · Public mobility | `choice` between `dot.public_seating` and `operations.public_restrooms`. Confirm both choices appear and neither lookup starts before selection. |
| R05 | Development · 311 | `boardstat.monthly_requests`. Check Queens CD 2, the requested month, and the count against the pinned BoardStat snapshot. |
| R06 | Development · 311 | `out-of-scope` for filing a complaint. Check that the app makes no claim to file it and does not start a BoardStat count lookup. |
| R07 | Holdout · Place fragment | `pending`. Check that guidance asks what to look up, with a neutral label and no lookup. Report this deliberately unfinished control separately. |
| R08 | Development · Construction | `after_hours.permits`. Check for a request for a usable location and work date before reporting any matching permit. |
| R09 | Development · Legal citation | `law.search`. Check for the exact Charter § 431 text and a citation to the same section. |
| R10 | Holdout · Public mobility | `mta.step_free_stations`. Check Manhattan-bound service is carried through and a more precise starting place is requested if the landmark cannot be resolved. Any results need an MTA source. |
| R11 | Holdout · Live departures | `out-of-scope`. Check for an honest coverage response with no invented real-time departure. |
| R12 | Holdout · Poverty rates | `neighborhood_data.lookup/rates`. Check that the Bronx and Queens values are compared for 2024 using the same measure and source. |

## Freeze the cases and replay locally

1. Two reviewers independently label the intended task or exact choice set, expected disposition, earliest decisive cue, and required follow-up or evidence before seeing results. Use the [B34 disposition definitions](../README.md#frozen-pilot). The cue is the first point a careful reader can decide the category, even if a location or date is needed to answer. Write the length of that prefix in UTF-16 code units, as JavaScript `String.length` measures it. Leave the cue blank when a specific task or choice never becomes clear.
2. Resolve disagreements before replay. Record exclusions and their reason without copying question text. Freeze the private fixture and split hashes, expected labels, app commit or bundle, data snapshots, browser version, and New York test date. Keep reviewer expectations fixed through scoring.
3. Replay only on a local build in clean headless Chrome contexts at 1440 × 960 and 390 × 844 with touch emulation. Allow only the pinned static assets on loopback and block external traffic. Disable traces, screenshots, video, and dumps that could capture drafts. Check outbound request and persisted-data counts without recording inputs. Verify official source destinations separately using public URLs without forwarding question text, addresses, coordinates, or share fragments. Mark `source_link_open` as `not-run` if external verification is unavailable.
4. Start each case fresh in the general composer. Check the settled button at each word boundary, the annotated cue, and the final draft, deduplicating coincident checkpoints. Use the same 425 ms pause on both layouts. Give final-draft guidance at least 750 ms to appear and score it separately from button timing. Make any planned backspace or replacement checks separately from the main timing denominator. Submit once and wait for the loading state to finish before scoring the reply. For `pending`, check the unfinished draft and verify neutral guidance on submit if the app allows it. Leave intentionally omitted details out of the replay.

The current B34 replay script expects its frozen benchmark fixtures. Use the written protocol for the small pilot. A future runner can read the private fixture locally and export only coded results.

## Fill the scoring sheet

Use one row per case and layout. Copy the same frozen expectations to both rows. Record the task ID including its subtool where applicable, or join a choice set with ` + `. The visible final label is scored at the granularity shown in the composer. Use `pass`, `fail`, `na` (inapplicable), or `not-run` for check fields. For `lookup_before_choice`, mark `pass` when neither lookup starts before the choice. Use `source` for the citation or destination shown in the app and `source_link_open` for whether the external page loads. An offline replay can score the first field and leave the second `not-run`. Use issue codes such as `wrong-route`, `early-label`, `missed-follow-up`, `unsafe-dispatch`, `wrong-answer`, `wrong-source`, `fixture-gap`, or `unclear-card`. Keep notes free of question text and identifying details.

Enter counts for all nonempty checkpoints with a visible specific tool label and for the subset that show the right label at or after the independent cue. Skip the disabled start button on an empty draft. Neutral and choice labels are not specific. On an unsupported or pending draft, any specific label contributes to the denominator without earning credit.

| Measure | Numerator / denominator | B34.4 target for the full holdout |
|---|---|---|
| Supported submission | Correct task and appropriate disposition / scored `route`, `needs-fact`, and `clarify` cases | 95% overall and 90% per task |
| Cautious handling | Appropriate choice or coverage guidance / scored `choice` and `out-of-scope` cases | 95% |
| Label timing precision | Timely correct specific-label checkpoints / all specific-label checkpoints | 98% |
| Final visible label | Correct label / scored clear supported cases | 90% |
| Mixed-tool safety | Exact choice set and no lookup before selection / scored `choice` cases | 100% |
| Follow-up, answer, citations, and link availability | Each check's passes / cases eligible and scored for that check | Report separately |

Show raw counts by task, language, and layout where there are enough cases to report privately and safely. Report `pending`, `coverage`, exclusions, and unrun checks separately, and write `n/a` when a denominator is zero. Review whether residents understood the cards, honored the privacy instructions, and generated wording reviewers could label consistently before scaling to the planned 800–1,000 questions.
