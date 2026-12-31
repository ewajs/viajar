# The data pipelines

Three scripts fill in what the catalogue only names: photos, climate and popularity. They are
run by hand after adding or changing places, and their results are committed, so building the
app needs no network.

```
npm run data:photos        # a minute or two
npm run data:climate       # 70 places a day: see below
npm run data:popularity    # about ten places a minute
npm run data               # compiles, and lists the places still missing something
```

All three:

- **only fetch what's new.** A place that hasn't changed costs nothing, so running them again
  is always safe, and that is also how to resume one that stopped halfway.
- **keep raw answers in `.cache/`** (git-ignored). Deleting it only means fetching again.
- **write `data/generated/*.json`** with one line per place, sorted by id: a new place is one
  line in the diff, and two branches that add different places merge without conflicts.
- **go on when something fails**, say what failed at the end and exit with an error. What was
  already there is kept.
- **ask one thing at a time**, as `viajar-data/0.1 (open source trip planner build script)`,
  and wait when a server says so (`scripts/data/net.ts`). Only requests to Wikimedia also carry this
  repository's address: it asks for a contact, and allows 200 requests a minute with one instead of ten. If
  you run them from a fork, put yours.

`npm run data` reads the three files, copies them to `public/data/` for the app and warns
about every place a script hasn't reached, or whose photo list, position or article changed
since. It fails only when `photos.json` names a picture that isn't in `public/photos/`.

## Photos

`data/places/*.yaml` (`photos`) → `public/photos/`, `data/generated/photos.json`

For each file name, the script asks Wikimedia Commons who made it and under which licence,
downloads a 1280 px rendition and writes two WebP files:

| File                                          | Size      | Used for          |
| --------------------------------------------- | --------- | ----------------- |
| `public/photos/<place>-<n>-<hash>.webp`       | 960 × 640 | a place's card    |
| `public/photos/thumb/<place>-<n>-<hash>.webp` | 240 × 160 | the map and lists |

Both are cropped to 3:2 around what draws the eye (sharp's "attention" strategy), at quality 72. That comes to about 100 KB a photo; a place with two weighs twice that.

`<n>` is the photo's position in the place's list. `<hash>` comes from the original's
checksum on Commons and the recipe (sizes and quality), so the name changes whenever the
picture would: the app caches photos for good (ADR 0020). Files no place uses any more are
deleted.

`photos.json` has, for each place, its photos in order: `file`, `thumb`, `author`, `licence`,
`licenceUrl` and `page` (the file's page on Commons). It is all the app needs to credit them:
there's no separate credits file.

**Licences.** Accepted: CC0, public domain, CC BY and CC BY-SA, any version. Everything else
is refused and named: non-commercial and no-derivatives licences, the GFDL alone, and files
whose author Commons doesn't state or states cut short (imports from Panoramio do that:
"Pablo Nazareno Alvar…"). Choose another photo for those. CC BY and BY-SA ask for the author,
the licence and a note that the picture was changed: the app must show the three wherever a
photo is seen whole, and say it was cropped. The WebP files stay under their original
licence, not the code's MIT.

**Checking them.** A crop chosen by a program can miss: look at the new pictures before
committing. A portrait original, a close-up or a backlit photo usually comes out badly; the
fix is another file name in the YAML.

## Climate

`data/places/*.yaml` (`pos`) → `data/generated/climate.json`

For each place, the average daily high and low and the days with at least 1 mm of rain or
snow, by month, over 2017–2025, from
[Open-Meteo's historical weather API](https://open-meteo.com/en/docs/historical-weather-api)
(CC BY 4.0, free for non-commercial use, no key). The numbers are averaged by
`monthlyClimate` in `src/core/weather.ts`.

A place is fetched again only when its `pos` changes; `climate.json` keeps the position each
entry was measured for.

**Limits.** The free API allows 600 calls a minute, 5 000 an hour and 10 000 a day for a
network address, and a request counts for more than one call: 14 days of 10 variables are one
call, and it grows with both. Nine years of three variables are 70 calls for each place. The
script keeps count in `.cache/climate/usage.json` and spends half of each limit at most:

- it spaces requests (a place every 14 seconds),
- after 35 places in a clock hour it waits for the next one,
- after 70 places in a day (UTC) it stops and says how many are left. Run it again the next
  day.

So 54 places take about an hour, and 300 take five days of running it once (four, if the
first 54 are in). If Open-Meteo itself says the quota is spent (something else used it), the
script stops the same way.

**What the numbers are.** A weather model's reconstruction on a 9 km grid, adjusted to the
place's altitude: not a weather station. It tends to count more wet days than a station
would, mostly summer storms in the mountains, and a deep valley or a summit can differ from
its grid cell. Good for "January is hot and stormy, July is dry and freezing at night"; not
for tenths of a degree.

The coming days aren't here: the app asks for those live
([`open-meteo.ts`](../../src/providers/open-meteo.ts)) and keeps the last answers on the phone.

### Corrected by the stations

The model rains too often. `npm run data` corrects it (`scripts/data/correct.ts`, ADR 0045) with what weather
stations measured from 1991 to 2020: `data/generated/normals.json`, from `npm run data:normals`, to run once per
edition of the WMO's normals. So `data/generated/climate.json` is the model's, and `public/data/climate.json` is
what the app shows. A station counts as next to a place within 20 km and 150 m of height, and corrects up to 100 km
around. Far from all of them the page gives no number of rainy days.

## Popularity

`data/places/*.yaml` (`wikipedia`) → `data/generated/popularity.json`

How many times people (not bots, on any device) opened the place's article on the Spanish
Wikipedia over twelve full months, from the
[Wikimedia pageviews API](https://doc.wikimedia.org/generated-data-platform/aqs/analytics-api/reference/page-views.html)
(CC0), and the place's `rank` in the catalogue by it (1 is the most viewed).

Titles are checked first: a redirect is followed (and noted, so the YAML can be corrected),
and a title without an article is a problem.

New places are measured over the period the file already has, so every number in it is
comparable. Once or twice a year, move the whole file to the latest twelve months:

```
npm run data:popularity -- --refresh
```

**What it doesn't say.** It measures curiosity about an article, not visitors:

- A city's article is read for a thousand reasons besides travel: Córdoba and Mendoza top
  the list for being cities.
- An article about something bigger than the place, a province, a whole mountain range,
  counts all of it. So does a famous namesake: Aconcagua is looked up by climbers and
  students everywhere, the Difunta Correa as a popular saint, not as a stop on Ruta 141.
- A very small number usually means the title is not the article people read (a stub next to
  the real one). Check it on Wikipedia.

Use it to order places of the same kind, as one signal among others, and never show it as a
count of visitors.

## After adding places

1. `npm run data` until the catalogue passes.
2. `npm run data:photos`, and look at the new pictures.
3. `npm run data:popularity`.
4. `npm run data:climate`; if it stops at the daily budget, commit what there is and run it
   again the next day.
5. `npm run data` once more: it should have nothing left to warn about, except places that
   name no photo or article yet.
6. Commit `data/generated/` and `public/photos/` together with the places.

## Google's place ids

`VITE_GOOGLE_MAPS_KEY=$(gh variable get GOOGLE_MAPS_KEY) npm run data:google` finds what Google calls each
new place, so its search opens our page instead of its card. It looks each one up by name around our point, and
takes it only if the name and the distance agree (`scripts/data/same-place.ts`); the rest are listed, and not asked
again until `.cache/google.json` is deleted. Only the ids are kept: Google allows nothing else (decision 0049).
The ids are free; checking them takes a request each from a free allowance of 5,000 a month.
