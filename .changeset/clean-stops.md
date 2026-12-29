---
'@dubbddb/api': patch
---

The API stops cleanly even when a client keeps its connection open, or
stalls partway through a request. One such connection used to hold it
for 10 seconds, after which it was killed with its databases open and
its last error reports unsent. An answer that it sends while it stops
now ends its connection, and a request that hasn't finished after 7
seconds is cut off.
