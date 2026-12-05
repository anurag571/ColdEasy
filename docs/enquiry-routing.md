# Enquiry routing

Instant alerts are queued on the lead row. The `lead-alerts` function emails the route below. Signup and notify-me are counts in the daily digest only.

| Lead | alert_route |
|---|---|
| Product enquiry, bulk, contact | sales |
| Partner, distributor, affiliate, and a contact whose `answers.enquiry_type` is `media` | partners |
| Privacy (data requests), digest rows older than 48 hours, and burst notices | escalation |

The owner edits recipients at `#/admin/settings/alerts`. Use role inboxes (`sales@`, `partners@`, and an escalation inbox on `coldeasy.in`) that forward to the people who answer them, so a staff change does not need a code change.

On staging the table is ignored. Mail goes only to the staging test address, with `[STAGING]` on the subject.
