-- Trips planned together, encrypted: nothing here says whose they are or where they go.
CREATE TABLE trips (
  id TEXT PRIMARY KEY NOT NULL,
  version INTEGER NOT NULL,
  data TEXT NOT NULL,
  -- The day it was last changed or opened, in days since 1970: old ones are deleted.
  used INTEGER NOT NULL
);
