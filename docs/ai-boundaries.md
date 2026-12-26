# AI Data-Access Boundaries

Ollie uses specialized responsibilities (journal, memory, pattern, recommendation, experiment, circle, discovery, verification). Each responsibility receives a filtered evidence pack from application code.

## Enforcement order

1. Authenticate the caller.
2. Load only rows the caller (or the circle, for circle AI) is allowed to see.
3. Build an evidence pack with record IDs, sources, and timestamps.
4. Run the built-in engine and, optionally, the DGX Spark gateway with that pack.
5. Verify the output cites evidence from the pack.
6. Store insights as `ai_interpretation` with provenance.
7. Write an audit event.

The model never receives a database handle, session cookie, or unrestricted user dump.

## Personal agents

May read the owner's journals, check-ins, goals, experiments, memories, and imported connector records when the owner's AI permission flags allow that category. Default flags allow journal, check-ins, goals, and experiments. Connector categories stay off until the user enables them in Privacy Center.

Answers to memory questions quote stored records and say when information is incomplete.

## Circle agent

May read:

- circle messages, polls, votes, activities, goals, challenges
- `circle_shares` the members created
- interests a member marked visible to that circle

Must not read:

- journals, check-ins, health or calendar imports, personal insights, private goals
- another circle's data
- unpublished public-profile drafts

## Discovery agent

May read published communities, events, activities, and public profiles. It never reads private or circle tables.

## DGX Spark gateway

The gateway is a transport, not a permission system. Before any HTTPS call to `DGX_SPARK_BASE_URL` or `DGX_SPARK_BACKEND_URL`:

- the evidence pack is already scoped
- secrets stay on the server
- the request includes only the pack plus the user's current question

If the gateway is unconfigured or unreachable, the built-in engine answers from the same pack. User-visible insights always include evidence, confidence, and provenance, whether or not DGX Spark phrased the prose.

## Corrections

Users can correct an interpretation. The correction is stored as user-reported data and future insights treat the original interpretation as disputed.
