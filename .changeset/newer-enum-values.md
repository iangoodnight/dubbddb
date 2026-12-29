---
'@dubbddb/web': patch
---

A person's page still loads in a tab that was open before an update,
or while one goes out, when the API sends something newer than the
page: a new kind of name, work, or role, a new kind of point or line
in the graph, or a longer name. The page shows a role that it doesn't
know as "Other", and leaves out of the graph what it can't draw. It
used to say only that the page couldn't load.
