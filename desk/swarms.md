# Register a swarm in Desk

The same protocol works for oversee and swarm. It needs the Desk frontend. Stock clients keep ordinary threads, groups and pins.

1. Choose a lead, one dedicated Review conversation and any existing or new workers in one native group on one T3 environment. Verify the thread IDs and group with `t3_thread_read`. Leave unrelated peers out. Keep each thread in at most one roster.
2. From the lead, use `t3_thread_launch` to open a regular top-level conversation titled `Review · Calendar` (substitute the swarm name). Include an opening prompt so T3 records the lead as the first sender. Keep this title format. A suitable opening prompt is “Keep this title. Echo each complete ## Review list from me verbatim for phone readers. For ## Swarm and ## Dissolve swarm, acknowledge briefly and leave the Review list unchanged.”
3. From the same lead, call `t3_thread_send` with the Review thread ID, `mode: "queue"`, and the following two-line message. Replace the sample strings with actual local worker IDs. Use one stable clientRequestId per change and reuse it only for retries. Verify the sender and delivery with `t3_thread_read`.

```text
## Swarm
["worker-one","worker-two"]
```

Send the whole array again whenever membership changes. Use `[]` to keep just the lead and Review. Send exactly `## Dissolve swarm` to restore ordinary rows. Leave group membership, settlement and pins alone. Publish the normal `## Review` list separately, including after a roster change if any request targets a removed worker. The Review conversation can stay pinned on a phone.

**Reusing Review.** Desk trusts the first user-role message's local MCP sender. For an existing ordinary Review conversation started by someone else, the user can send `## Swarm lead ACTUAL_LEAD_ID` directly from web, desktop or mobile to reset ownership. Then the designated lead sends a fresh roster. An agent cannot appoint itself through that command.

Desk reconstructs the view from the conversation. It skips malformed snapshots, duplicate roles and snapshots with unavailable or out-of-group members, stopping at dissolution. A moved thread can become eligible again if returned to the group. Existing manually configured rosters take priority. Among overlapping automatic rosters, the older Review conversation takes priority. This is a display rule, not a server permission boundary.
