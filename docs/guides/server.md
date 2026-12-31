# The server

`server/` is a Cloudflare Worker with a D1 database at `viajar-api.ezequielwajs.com`. It keeps
the trips two people plan together, and says where Google's short links go: the app, its data and everyone's other trips
don't need it. Why it's like this is in [decision 0047](../decisions.md).

- `trips.ts`: reading and changing a trip, and forgetting the ones nobody opens in 400 days.
- `misses`, a table: how many times people opened, in Google's search, each place we don't have.
  `npx wrangler d1 execute viajar --remote -c server/wrangler.jsonc --command "SELECT * FROM misses ORDER BY times DESC LIMIT 50"`
  says what to add next. Only ids: `https://www.google.com/maps/place/?q=place_id:<id>` opens one.
- `links.ts`: where a short Google Maps link goes. It only follows those, and keeps nothing.
- `index.ts`: which pages may call it, and the weekly clean-up.
- `src/core/wire.ts`: what the app and the server say to each other.

## What it knows

A trip's id, its version, its encrypted text and the day it was last used. The key is in the link,
after the `#`, which browsers never send. It doesn't log requests: the address has the trip's id.
A short Google Maps link somebody writes in a booking is seen in passing, to follow it, and isn't
kept or logged either; it comes without the trip.

Whoever makes a request shows their IP address, which is only counted, for a minute, to slow down
abuse.

## Running it

- `npm run server:dev`: here, at `http://localhost:8787`, with a database of its own.
- `npm test`: its tests run on Cloudflare's own runtime, locally.
- `npm run server:deploy`: applies the migrations and deploys. By hand, from a computer signed in
  with `npx wrangler login`; pushing to `main` doesn't deploy it.

A change to `wire.ts` has to work with the app versions still open on people's phones: deploy the
server first, and only add.

## What it can cost

The account is on Workers Paid, which includes 10 million requests a month, and 50 million rows written and 5 GB
in D1. Past that it's charged, so there are limits per address and minute, a size limit per trip,
and no new trips once the database reaches 1 GB. They slow abuse down rather than rule out a charge.
