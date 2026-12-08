# Atomic Chat thread turns

The server prepares a Chat thread turn before opening SSE and emits `done.thread` after Postgres commits the complete turn. A single transaction creates the Chat thread when needed, inserts both messages, updates its activity timestamp, and returns the saved Chat thread with its actual message count. Commits to the same Chat thread serialize on its row. AI execution stays outside that transaction.

Message order is stored separately from timestamps. Migration 004 gives existing messages an order matching their previous display order, and a database default covers inserts from the previous app during deployment. This preserves stored timestamps and eliminates timestamp ties from message ordering. Using distinct timestamps for new writes would still require handling existing ties.

The RPCs are reserved for the server's service role. Proposal status uses a separate atomic update of the status field. Applying a proposal still commits the itinerary first and returns a warning if updating the proposal status fails.

Apply migration 004 after 003 and before deploying the app. The backfill locks the message table until the migration commits. Check RPC availability before routing traffic to the new app. Drain in-flight Chat thread writes when switching app versions because the previous app writes the messages and activity timestamp in separate requests. Keep the additive migration in place for app rollback.
