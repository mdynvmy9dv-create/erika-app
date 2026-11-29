# Kindroid history migration

Keep the original Kindroid export in a private location. Normalize a copy to UTF-8 JSON, retaining each speaker, timestamp with its offset, and original message text. Confirm the roles and timezone when the source format is ambiguous.

```json
{
  "messages": [
    {
      "role": "assistant",
      "timestamp": "2026-11-28T20:30:00-08:00",
      "text": "Synthetic example"
    }
  ],
  "memories": ["Synthetic example memory"]
}
```

Use batches of up to 250 messages and 100 memories, each under 1.5 MB. In **Model settings → Import Kindroid history**, choose the file, select **Check file**, and review the counts before selecting **Import checked file**. The check performs no writes. The import reports newly inserted records.

Messages deduplicate by role, timestamp normalized to UTC, and normalized text. Memories deduplicate by normalized, case-insensitive text. Existing text and timestamps are preserved. Updates with changed text or timestamps are treated as distinct entries. Imports append records and do not replace earlier rows. After a partial failure, rerun the same batch. A final export can include records already imported.

Use synthetic samples in staging. Before the approved production transition, normalize the latest Kindroid export and repeat the import on the production destination. Keep the original export for reference. The importer handles text messages and text memories. Media attachments need a separate transfer.

The owner dashboard can preview and upload a normalized JSON batch. Include
`records` for original backstories, relationship history, directives, journal
entries and other source information. Each row has `kind` (`backstory`,
`relationship`, `directive`, `journal` or `other`), `text`, and an optional
timezone-qualified `timestamp`. Original text and timestamp strings remain
available in the private source archive. These records are retained for review
and are separate from the memories currently used in conversations.
