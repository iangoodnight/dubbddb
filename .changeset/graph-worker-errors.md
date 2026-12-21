---
'@dubbddb/api': patch
---

The graph worker reports a job that fails to Sentry, on its first
attempt and on the attempt that uses up its tries, naming the job's
task, the row it projects, and the attempt. It now runs from the API's
code, as `node apps/api/src/worker.ts`.
