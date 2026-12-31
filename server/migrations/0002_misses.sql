-- Places people open in Google's search that we have no page for: Google's id and how many times.
CREATE TABLE misses (
  place TEXT PRIMARY KEY NOT NULL,
  times INTEGER NOT NULL,
  -- In days since 1970.
  last INTEGER NOT NULL
);
