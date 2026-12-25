# The catalogue

One YAML file per province in `data/places/`, each a list of places. `npm run data` checks it
all and names every problem. The reference for each field is `Place` in
[`src/core/places.ts`](../../src/core/places.ts); this page is about judgement.

## Three roles

- **`stay`**: worth sleeping in. Has `nights` (what we'd suggest). It's a base for day trips.
- **`visit`**: seen on a day trip or on the way: a park, a canyon, a road. Its `plans` say what one does.
- **`stopover`**: a town that only breaks a long drive. Needs no texts or sources; a `todo` if there's
  something around it.

`pos` is where the car ends up: the town square, the park's entrance or car park, never the
middle of a park. Travel times start and end there.

A town one sleeps in can be visited too: the role only says whether one sleeps there.

One entry is one place, with one pin. Two that go together are two entries: never "X and Y" in a name.

## What to do there

`plans` says it: a line (`what`), the `hours` it takes, `effort` (1 anyone, 2 some, 3 only for who's used
to it), the part of the day it's `best`, and the `months`
it's worth it if what one goes to see isn't always there (whales). One is enough; two or three when they're really different days,
like Champaquí in a 4x4 or on foot. `from` is where the car stays when it isn't there. A trek of several
`days` is told and never put in a day. Nothing that's only for the ski season: the app could suggest it in
January, so it goes in `todo`.

`kind` is the one thing it is, for its icon. `worth` is what the map shows first: 3 is what one would
regret missing, 2 is worth going to, 1 is for who's already near. Few are a 3.

## Estimates

`appeal` (0 to 5) and `crowd` (1 to 5 for each month, January first) are our judgement, and the
app shows them as such. They compare the **whole country**,
not the province: 5 is among the ten best in Argentina at that, 4 is worth a detour for it, 3 is a
good reason to be there, 1 or 2 is "there's a bit". Leave out what's incidental. Most places have one
or two high values and add up to 9 to 14; a region scored more generously than the others takes over
the proposals. For crowds, 5 is Mar del Plata in
January and 1 is having it to yourself.

Everything else with a number needs a source.

After adding or re-scoring places, run `npm run data:balance`: it plans trips for ten kinds of
traveller from several cities, in four seasons and three lengths, and compares each region's share of
the proposals with its share of the catalogue.

## Texts

- `about`: two sentences. What it is and why someone would drive there. Concrete, no brochure
  adjectives ("mágico", "imperdible", "breathtaking").
- `todo`: two to four things to do, starting with a verb in Spanish's infinitive.
- `tip`: what a friend who has been there would warn you about, and that doesn't expire.
- None of them talks about our research ("we found no hours", "sources disagree"): say what to do about it,
  "check the hours before going".
- `notes`: what does expire (opening season, price, state of a road), with the day it was
  `checked` and its `url`.
- Spanish is Argentine, with voseo. Every text is ours: facts can come from anywhere, sentences
  can't. Never copy or closely paraphrase, Wikipedia included.

## Access

`paved` (all the way), `gravel` (a last stretch a low car can take with care), `rough` (it asks for
a high vehicle; those who avoid gravel aren't offered it) or `tour` (you
can't or shouldn't drive there: a boat, a guide or a 4x4 is needed). With `tour` every activity says
in `from` which town it leaves from, and its `hours` count the whole outing. If it closes for the winter, `closedMonths` lists
every month it can't be counted on. `car` says whether you need your own.

## Photos

File names on Wikimedia Commons, without `File:`, best first, one or two. Landscape, sharp, and
of the place itself. `npm run data:photos` fetches them with their credits, and refuses
licences we can't use: see [the pipelines guide](pipelines.md).

## Cars

[`data/cars.yaml`](../../data/cars.yaml) is the library in the setup's last step: tank and measured consumption
of cars common in Argentina. Take both from one test of one version, by someone who measured it, and
link that page. The figures at 100 and 130 km/h matter most: the app uses the fastest. If a car's
figures can't be found, leave it out: "Otro auto" lets anyone set their own range.

## Drafts

`draft: true` means nobody has checked the entry against its sources yet; the app says so.
Remove it only after checking the coordinates, the access and every claim in the texts.

## Example

See `barreal` in [`san-juan.yaml`](../../data/places/san-juan.yaml).
