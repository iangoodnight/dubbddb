# 0027. The API sheds load once its event loop has gone a second without catching up

- Status: accepted
- Date: 2026-12-28

## Context

When requests arrive faster than the API can answer them, taking them
all makes everyone wait, and soon nobody gets an answer in time.
Refusing some at once keeps the rest fast. The API has meant to do
that from the start, with `@fastify/under-pressure` and two limits: a
mean event loop delay of 1,000 ms, and an event loop utilization of
98%. Neither notices an API that has fallen behind
([#146](https://github.com/iangoodnight/dubbddb/issues/146)).

Two things about where the API runs
([ADR 0019](0019-production-on-fly.md)) bear on the choice:

- **A machine has two speeds.** Fly's shared CPUs run at a full core
  while their burst balance lasts, then at a sixteenth of one, 5 ms in
  every 80.
- **A failed health check costs more than a refused request.** Fly's
  proxy routes only to a machine whose `GET /health` passes, and
  checks it every 30 seconds. Production keeps one machine running.

The options were measured on the API as production runs it, in a
container at each of those speeds, with a made-up catalog of 2,700
credits. Page views arrived at a fixed rate, whether or not the
earlier ones had been answered. Each was a person's page and their
neighborhood, and one in ten was of someone with 300 characters, whose
page takes about 20 times the CPU of the others. On a laptop, the API
carried about 150 of them a second at a full core, and about 4 when
slowed.

| Page views a second | Measured             | Before   | `interval` mode | A second behind |
| ------------------- | -------------------- | -------- | --------------- | --------------- |
| 130, full core      | Refused              | 0%       | 7%              | 3%              |
| 170, full core      | Answered within 2 s  | 39%      | 71%             | 91%             |
| 310, full core      | Answered within 2 s  | 15%      | 31%             | 49%             |
| 4, slowed           | Refused              | 2%       | 21%             | 17%             |
| 12, slowed          | Answered within 2 s  | 24%      | 29%             | 46%             |
| 12, slowed          | Health checks failed | 37 of 75 | 8 of 75         | 0 of 150        |

The percentages are means of two to ten runs, and every option got the
same arrivals. The last two columns are the first alternative below
and the decision, both with `/health` exempt.

## Decision

- **The measure is how long the event loop has gone without catching
  up:** without one moment when nothing was waiting to run. Node adds
  those moments to the loop's idle time, so for as long as that total
  stands still, the API is behind.
- **The limit is one second.** Past it, every request gets
  `503 unavailable` with `Retry-After`, until the loop catches up.
  `applyLoadShedding()`, in `apps/api/src/load-shedding.ts`, checks it
  as each request arrives. It replaces `@fastify/under-pressure`,
  which has no such measure.
- **`GET /health` is exempt.** It reports on the databases, not on the
  load. Refusing it would take a busy machine out of Fly's rotation
  until a later check passes, when the loop may catch up within a
  second.

## Considered alternatives

- **The plugin's `interval` mode,** which reads the utilization of the
  last second alone. It needs a few lines of config and no code. But a
  second of full use isn't a second of falling behind: in a run at 130
  page views a second, 43% of its readings passed 98%, while 99% of
  requests were answered within a second. Another threshold doesn't
  help, since as many readings passed 95% or 99%.
- **The two limits, as before.** By default the plugin averages the
  utilization since the server started, so after one quiet hour it
  takes 49 hours of full load to pass 98%. The mean delay stays low
  because a busy API takes many short turns of its loop: at a full
  core it never passed 90 ms, even with readers waiting 19 seconds. On
  a slowed machine, where one large page alone can hold the loop for
  0.7 s, that limit refused 23% of page views in one run at a load the
  machine could carry.
- **A limit on the requests in progress.** At a full core, 100 at once
  did better than the limit chosen. But the right number depends on
  the machine's speed, and it has two. On the slowed machine, neither
  50 nor 100 refused anybody at three times the load it could carry,
  since most requests were waiting in connections that the API hadn't
  accepted yet.
- **The age of the oldest request in progress.** It counts only from
  when the API reads a request, so it misses the same wait. In a run
  at 12 page views a second on the slowed machine, it answered 7%
  within a second, where the limit chosen answered 20%.
- **Half a second, or two.** Half a second is less than one large page
  can take on a slowed machine, which would then refuse readers
  because of a single page. Two seconds refuses fewer near capacity,
  but at 310 page views a second it answered only 27% within 2 s, and
  `/health` failed 18 of 80 times.

## Consequences

- Past its capacity, the API goes on answering about as many readers
  as it can carry. Refusing a request takes about 0.2 ms of CPU, where
  answering a typical one takes about 1 ms.
- Near its capacity, it refuses some readers who would have been
  answered after a few seconds: on the slowed machine at 4 page views
  a second, 17% on average, and between none and 39% from one run to
  the next.
- A large burst is taken for a second, then refused until the API has
  answered what it took. Of 300 page views at once, about 15% were
  refused.
- The limit is a length of time, so a machine of another speed needs
  no new number, as long as no page takes it a second by itself. The
  rates above are a laptop's, and Fly's cores may be slower.
- It doesn't notice a slow database, since the event loop is idle
  while it waits for one. `/health` does.
- The code is the API's own to maintain. Its tests keep a real event
  loop busy.

## Links

- [#146](https://github.com/iangoodnight/dubbddb/issues/146): the
  issue this ADR was written under
- [ADR 0019](0019-production-on-fly.md): production on Fly.io
- [Node: `eventLoopUtilization()`](https://nodejs.org/api/perf_hooks.html#perf_hookseventlooputilizationutilization1-utilization2)
- [Fly.io: CPU performance](https://docs.fly.io/machines/cpu-performance)
- [Fly.io: health checks](https://docs.fly.io/reference/health-checks)
- [RFC 9110, section 15.6.4](https://www.rfc-editor.org/rfc/rfc9110#section-15.6.4):
  `503 Service Unavailable`
