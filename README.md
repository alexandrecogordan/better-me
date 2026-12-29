# Better Me

A private year tracker that runs in the browser and can be added to a phone's Home Screen.

- The readable code is in `src/`. The files at the top level are what the site serves.
- `database.sql` sets up the private table and photo folder.
- No personal goals or entries are stored here. They live in the database, behind a login.
- `server/better-me.js` sends the notifications and serves the private calendar link. `notifications.sql` sets up its timer.
