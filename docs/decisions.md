# Decisions

One entry each: what, why, what was discarded. Newest at the bottom.

## 0001. TypeScript, Vite, Lit and one package (2026-12-24)

Same stack as Apsis, which the owner knows. A plain-modules site like Truco's would strain
under a large bilingual catalogue, a map library and generated data. Folder boundaries are
lint rules, not packages.

## 0002. Texts are written in both languages where they're used (2026-12-24)

`t({ es, en })` instead of `@lit/localize`. The two texts sit side by side, a missing one is a
type error, and the catalogue has the same shape. Apsis keeps ids, a separate file and a test
to match them; with two languages that buys nothing. Revisit with a third.

## 0003. The map, travel times and weather are providers (2026-12-24)

`src/core/providers.ts` has one contract for each and `main.ts` picks who fulfils it. Ours come
first: MapLibre with our own terrain, a road network computed from OpenStreetMap, Open-Meteo.
All three have an offline part, which is the point on roads without signal.

Google's could replace them, with conditions to know beforehand: they need a paid key; their
terms limit storing results and showing them on another company's map, so its map and travel
times go together; and travel times would have to be fetched for the places being compared.
Nothing is written for Google until there is a key to test it with. (Places came first, in 0049.)

## 0004. Installable and offline (2026-12-24)

The app is precached; data, terrain and photos are cached as they're used, or all at once for a
trip on request. Data stays out of the precache so new places aren't an app update. As in
Apsis, a new version waits for a safe moment (`src/core/updates.ts`).

## 0005. GitHub Pages, one workflow (2026-12-24)

CI builds once and deploys that build from `main`, at `ezequielwajs.com/viajar/`. The
owner's user site already covers the domain, so there's no `CNAME` here. Browser tests run
locally. No backend: nothing needs one yet.

## 0006. The catalogue names photos; a script does the rest (2026-12-24)

An entry only lists file names on Wikimedia Commons. The script fetches author, licence and
image, so a credit can't be mistyped, and it refuses licences we can't use. Climate comes from
measurements the same way. What remains in the YAML is judgement (appeal, crowds), always
ours and always shown as an estimate.

## 0007. Islas Malvinas (2026-12-24)

Shown as Argentine territory and labelled in Spanish, as Argentine cartography does. The online
street detail comes from OpenStreetMap and may label them its own way.

## 0010. Our own base map, with OpenFreeMap as an extra (2026-12-24)

The map is MapLibre drawing files we build and commit (`public/terrain/`, about 6.3 MB):
elevation from the open Terrarium tiles as lossless WebP, and shapes from Natural Earth.
Relief is tinted and shaded in the browser, so light and dark are one set of files. Streets
and towns come from OpenFreeMap from zoom 7, only when there's signal, and nothing waits for
them. Discarded: a hosted style (nothing offline, their look), raster tiles of someone else's
map (the same, and heavier), PMTiles of the whole country's streets (hundreds of MB).

Elevation is rounded to metres with the sea flattened, which is what makes it small. Beyond
the detailed box around Argentina there is a coarse, wide tier, so a desktop window has
relief to its edges. Terrain addresses carry a version (`TERRAIN_VERSION`), since browsers
keep them forever.

## 0011. What the map shows of the world (2026-12-24)

Names on the base map are in Spanish in both languages, as printed here: they are proper
names, and the map's contract carries no language. The Malvinas, Georgias del Sur and
Sandwich del Sur are drawn as Argentine territory (0007). The map ends at 60° S, where the
Antarctic Treaty begins: Antarctica is out of scope for a road trip, so it isn't drawn.

## 0012. Markers are HTML; the map is told where they are (2026-12-24)

Markers, line labels and base names are HTML over the canvas: real buttons, styled with the
tokens, laid out by one pure function (`src/core/layout.ts`). Discarded: drawing them in
MapLibre, which needs sprites and has no buttons. Two costs, both paid: the page is slow at
moving hundreds of elements, so between layouts the layer moves as one; and MapLibre can't
see HTML, so invisible stand-ins keep the online detail's names from under the markers.

## 0020. Photos are named after their content (2026-12-24)

A photo is `public/photos/<place>-<n>-<hash>.webp`, where the hash comes from the original's
checksum on Commons and the recipe (sizes, crop, quality). The service worker keeps photos for
good, so a name must never show a different picture; and because the hash doesn't depend on
the bytes our encoder writes, a contributor with another version of sharp gets the same names
and no spurious diff. Hashing the output, the true content hash, was discarded for that.

The credits live in `data/generated/photos.json`, one entry per photo with author, licence
and page. A separate credits file would repeat it. Accepted licences are CC0, public domain,
CC BY and CC BY-SA; an author cut short on Commons is refused too, since a credit has to be
whole.

## 0021. Climate: 2017 to 2025 from Open-Meteo, at half its free limits (2026-12-24)

Monthly highs, lows and wet days are averaged from nine years of daily values of Open-Meteo's
historical API. More years would average better, but before 2017 the API answers from ERA5,
whose rain is on a 25 km grid; from 2017 it is ECMWF's 9 km model, which matters in the
valleys of the Andes where much of the catalogue is. Nine years of one model were preferred
to thirty of a coarser one or to a mix. A recent period is also what a traveller will meet.

The free API weighs requests: a place costs 70 calls of the 10 000 a day. Several places in
one request cost the same (the weight is per place), so each place is one request, which
keeps the cache and the resuming simple. The script spends at most half of each limit, 70
places a day, and stops; 300 places take five runs on five days. The other half is left for
whoever else shares the address, and for mistakes.

These are a model's values, not a station's (see the pipelines guide). The Servicio
Meteorológico Nacional's normals were discarded: few stations, far from most places.

## 0022. Popularity is page views of the Spanish Wikipedia (2026-12-24)

Twelve full months of people's views of each place's article, and the rank that follows. It
is public, CC0, the same measure for every place, and needs no key. It measures curiosity,
not visits, and is inflated for cities and famous namesakes: one signal for ordering, never
shown as visitors. The file keeps its period when places are added, so its numbers stay
comparable; `--refresh` moves all of it forward.

## 0023. The pipelines identify themselves without a contact (2026-12-24)

Their User-Agent is `viajar-data/0.1 (open source trip planner build script)`: the repository
is public and the scripts run on contributors' machines, so no person's name or address goes
in it. The price is Wikimedia's lowest tier, about ten requests a minute, which the scripts
absorb by waiting. A project address in the User-Agent would raise it to 200 if that ever
hurts.

## 0024. The forecast is asked from the traveller's device (2026-12-24)

`src/providers/open-meteo.ts` asks Open-Meteo for sixteen days with the place's coordinates
and nothing else, checks the answer (`src/core/weather.ts`) and keeps it an hour in memory.
There is no server of ours in between: nothing to run, and the free tier's limits apply to
each traveller's address instead of one shared one. It holds while the app has no ads or
subscriptions, which is what Open-Meteo calls non-commercial. A day the answer leaves
incomplete ends the forecast: the last of the sixteen often is.

## 0008. A road network of our own, small enough to carry (2026-12-24)

Travel times come from OSRM over OpenStreetMap, run on our machine, reduced to the legs that
matter (a greedy spanner). Discarded: asking a routing server from the app (needs signal, and the
public one isn't ours to lean on); storing all times between all places (no routes to draw, and
gravel would need a second table). See [the roads guide](guides/roads.md).

## 0009. A plan is places and nights; the rest is worked out (2026-12-24)

A saved plan only has stops, nights, day trips and visits on the way. Days, drives, totals and
problems are computed when shown, so nothing can contradict anything. Nights that only break a
long drive are marked, and the planner works them out again after every change. A shared link
carries the same plan and always becomes a new trip, never replaces one.

## 0025. Answers and favourites are kept without a trip (2026-12-24)

The setup holds nothing itself: each answer goes up at once, into the page's history and (for a
new trip) into the saved state as `draft`. Going back, closing the app or starting another trip
finds them as they were; "Empezar de cero" forgets them. Exploring needs no trip either: hearts go
to a `wishlist`, which the next trip takes.

A favourite outweighs any drive when proposing plans, because it was asked for by name. If none of
the plans reaches it, the app says so.

## 0026. Bookings and money are kept by place, and stay home by default (2026-12-24)

What the traveller writes (`src/core/notebook.ts`) hangs from the trip by place id, not from the
plan's stops: the planner rebuilds those all the time. A town slept in twice shares one note.

Every price is the traveller's and shows the day it was last changed; the app suggests none. Links
leave all of this out unless asked, each time, since anyone with a link can read it.

## 0027. A link can be pasted into the app (2026-12-24)

An installed app isn't opened by links on every phone (never on an iPhone), and there it doesn't
share storage with the browser. So "Abrir un link" takes whatever was copied, and a shared trip
opened in a browser offers to copy itself for the app.

## 0028. Plans are compared in the same terms (2026-12-24)

Proposals are columns of one table (`src/core/planner/compare.ts`), and all their routes are on the
map, each in a color that's the same in every theme. What's best in a row is ticked, unless the
difference is too small to choose by. The number of places to stay in is never ticked: more isn't
better, it's a taste.

## 0029. "Near me" works from what the app carries (2026-12-24)

Routes, places and all 6,070 fuel stations (34 KB) are on the phone, so what's ahead is worked out
there (`src/core/nearby.ts`), without signal. The position is only followed while that screen is
open, and it's never stored or sent; the online map does ask for tiles of the area on screen.

A trip often comes back by the road it went out on, so the day's drive is the first guess and the
traveller can say otherwise. Off the trip's roads, distances are straight lines plus 30 %.

## 0030. A day is a list of places (2026-12-24)

Each full day at a stop holds the places it visits, in order; an empty one is free
(`src/core/planner/days.ts`). Before, a day was one place, so two villages twenty minutes apart took
two days. Days are where they're put, not worked out when shown, so what one arranges stays put.
Links and trips saved with the old shape are still read.

What's offered depends on what the traveller asked for: hours one way, the day's driving in hours
and kilometres, gravel, and twelve and a half hours for all of it. Searching finds the rest too, says
why each isn't offered, and lets it be added anyway: it's their trip.

## 0031. Fuel advice follows the traveller's own range (2026-12-25)

Whether a stretch without stations is a problem depends on the car, so the car is a setting: a model
from a library, its range, and what one wants left in the tank. Fill-ups are worked out on the phone
for the whole trip in order (`src/core/planner/refuel.ts`), because a tank doesn't start full each
morning. Before, the app only warned of long gaps, the same for everyone.

A library car's range is its tank over its consumption **at 130 km/h**, measured by a magazine. The
combined figure is mostly town driving: it makes a hybrid look better than it is on the road, and a
petrol car worse. The figure at 100 km/h is too good for a loaded car. The range is a slider because
the standard is only a start. The government's official figures would have been the natural source,
but their data isn't published in a usable form.

With CNG only the stations that sell it count, and stretches out of its reach are marked as driven on
petrol, which those cars also carry. Electric cars are left out until there's good data on chargers.

## 0032. "Hoy" gathers a day, and the app opens on it during a trip (2026-12-25)

Planning and travelling are different moments. On the road one needs today: where to, the weather,
when to leave, fuel, tonight's booking, and tomorrow (`src/ui/today-view.ts`). Any other day can be
looked at the same way, and before the trip it starts with what's left to do.

Forecasts are asked for the places of the trip's next sixteen days, which is as far as they go, and
kept on the phone for four days, always with how old they are: with no signal in the mountains,
yesterday's is still useful. Only coordinates are sent, never the trip.

Warnings are few, so that they're read: storms, snow, fog, 38° or more, and gusts from 70 km/h, which
is when a crosswind moves a car. When a day out looks wet (`src/core/weather-advice.ts`) the app
offers to trade it with a dry day at the same stop that's free or doesn't mind rain, or for a place
that needs the sun less. It never
changes the plan by itself: a forecast is a guess.

## 0033. The car is set where the trip's driving is (2026-12-25)

The car, its range and one's hours at the wheel are in the setup's fourth step, not in the settings:
it's part of saying how one will drive, and nobody looks for it behind an icon. The answers are still
one for all trips and kept on the device, because the car rarely changes between them, and a link
doesn't carry them: whoever opens it has another car.

The range one sets also gives the consumption the costs start from. A trip's costs follow a change of
car only until someone types their own figure.

## 0034. On a computer the trip opens in Google Maps by name and point (2026-12-25)

Given coordinates alone, Google Maps labels each stop with whatever is nearest, so a town showed up as
a brewery. Names alone may land on another place called the same. The links Google Maps itself makes
carry both, so on a computer the whole trip opens in that form (`src/ui/navigation.ts`). It isn't
documented and could change.

Its phone site ignores the points and looks the names up, and can't find a good part of our places. So
phones, and single drives anywhere, keep the documented form with coordinates: odd labels, right places.

## 0035. The map shows what the moment asks for (2026-12-25)

It used to show the trip, every other place of the region and the fuel stops at once, framed so that
home fitted too: the trip itself was a corner of it. Now each moment draws and frames its own
(`src/ui/moment.ts`), the rest fades or waits behind the layers button, and stations start hidden.

Suggestions are icons and not photos: at that size a photo says nothing, and what one wants to know is
whether it's a river or a museum. Photos stay for the stops, and for the card that shows before a place
opens: under the mouse, or after a first tap on a phone.

## 0036. What to do at a place is data, not only text (2026-12-25)

829 things to do lived in the towns' texts, where the app couldn't place them on the map, time them or
offer them. A place now has a `kind`, a `worth` and `plans`: what one does, how long it takes, how hard it
is and from where it starts (`Activity` in `src/core/places.ts`). There's still one flat list: a peak
doesn't belong to a town, it's near several, and the roads say which.

`plans` was optional while the catalogue was moved over, province by province. Now every place one visits has
them, so a place has no `hours` nor `tour` of its own: its activities say how long and from where.

## 0037. Where an activity starts depends on where one sleeps (2026-12-25)

Something can be done from more than one side, and each is another day: Champaquí is a 4x4 trip from one
valley and a climb from the other. So a place that isn't reached by car has no road of its own; its
activities say where they start, and the planner takes the one that starts nearest (`visitOf` in
`src/core/planner/world.ts`). A hard one is offered, but only put in a day by itself for who asked for walks.

What's near a town counts little when choosing where to stay. Otherwise the provinces whose sights we've
written down in detail would win over the rest: with Córdoba in depth, its share of the proposals went from
17 to 21 % before this, for 17 % of the catalogue.

## 0038. One fills up at one's own brands, and is told when they don't reach (2026-12-25)

People use one or two brands: a card, a discount, trust. The fill-up plan uses those, and only when none is
within reach does it name another station and say why (`src/core/planner/refuel.ts`). OpenStreetMap doesn't
say the brand of 3 in 10 stations; those aren't assumed to be anybody's.

## 0039. Days are told in hours, and nobody keeps an agenda (2026-12-25)

A plan says what is done each day and in what order. The hours are worked out each time
(`src/core/planner/schedule.ts`) from when one leaves, what each thing takes, the road, the rests and the
meals. Morning, afternoon and evening are only stretches of those hours. So moving one thing moves the rest,
and there's nothing to correct by hand.

Only three things carry an hour of their own: a visit with a booking (`Plan.hours`), when one leaves on a given
day (`Plan.starts`) and what the traveller writes (`Plan.own`). The day goes around them. A day is named by its
stop and its number there (`dayKey`), not by its date, so it moves along when the trip does.

Lunch is put between twelve and half past two, in a town by the road if one is passed then. When leaving at
another hour is clearly better (lunch at a decent time, daylight, not arriving late to sleep) the app proposes it
and says what's gained; it never changes the hour by itself.

The day one arrives counts too: what's left of it gets something light nearby.

## 0040. Days are arranged from what one would like to do (2026-12-25)

Choosing places for each day asks two questions at once. "Qué hacer" asks the first, for the whole trip: yes, or
maybe. `src/core/planner/arrange.ts` answers the second: each wish goes to the stop it's nearest to, the sure
ones first, close ones together, and an easy day after a big one. What finds no day is told, not dropped.

The same wishes choose where to stay: marked before there's a trip, they weigh more than any drive, and each
proposal says how many it has.

## 0041. Near and good first, and a sight needs only one reason (2026-12-25)

What there is to do from a stop was ordered by how well it suits, and the way there hardly counted: from
Mina Clavero, a town two hours away came before the river three minutes away. Now the way there takes a good
part, more past the first hour, and half of that for what one would regret missing (`rankOf` in
`src/core/planner/days.ts`).

A place one visits is judged by its strongest point more than by all of them: a museum that's only good for
its history is a good museum. Towns one could also sleep in go after the sights, in a list of their own.

## 0042. One screen to plan a day (2026-12-25)

The days of a stop are a strip that's always in sight; under it, the chosen day in hours, and then what to put in
it, with filters. The map shows the same: that day and what's on the list. A place opened from anywhere offers
to go into the day. "Sugerime este día" fills it, what one marked first, and asked again brings something else.
"Qué hacer" stays for saying what one likes of the whole trip; this is for arranging it.

What nobody noted (whether it suits children, say) doesn't pass a filter: better to miss a place than to promise it.

## 0043. The whole country, by one measure (2026-12-25)

What Córdoba got in 0036 now covers the 24 provinces: what to do around each town, with its hours, how hard it
is and where it starts. Facts were gathered province by province, each from pages that were opened and name the
place, with coordinates from OpenStreetMap; `worth` and `appeal` were set afterwards for all of them in one go,
because they compare the whole country and nobody who looks at one province can.

A place without a source or without a point one can trust was left out: a short list is better than a wrong pin.
So some areas stay thin (the north of Neuquén, the Alto Valle, the Chubut plateau, the east of Salta).

Towns that only break a drive can say what there is around them too (`todo`), even without other texts.

The climate comes a few dozen places a day (0021), so it's asked for in order: towns to sleep in, then what one
would regret missing.

## 0044. Wikimedia gets a contact, nobody else does (2026-12-26)

0023 kept every request anonymous. With 791 places that meant hours for each round of photos, at ten requests a
minute. Requests to Wikimedia now carry this repository's address, as its policy asks, and may be 200 a minute.
The other services still get the generic name.

## 0045. The stations correct the climate, and we say less where there are none (2026-12-31)

Open-Meteo's history (0021) comes from a 9 km model that rains too often: a third more days than measured on the
plains, twice as many in the north-west, three times in Ushuaia (24 in January; the station measures 9). In narrow
valleys it mixes the valley with the mountains around, and gave Purmamarca 25 rainy days in January.

`data/generated/normals.json` has what 102 stations measured from 1991 to 2020 (the national weather service's
figures, from the WMO's collection). `npm run data` corrects each place with the stations around it, by month:
wet days by their proportion, temperatures by their difference. Leaving each station out in turn, the rest predict
its wet days within half a day a month on average, instead of two.

That holds up to about 100 km from a station, ten metres of height counting as one. Beyond, the correction can be as
wrong as the model, either way, so there's no number of days: the page says whether the month is one of the
wettest or driest of the year there, which the model does get right, or nothing. `climate.json` in
`data/generated/` keeps the model's own values, so a better correction needs no new downloads.

## 0046. Two people's changes are merged by what they're about (2026-12-31)

A trip in a link is a copy: from then on each has their own. To plan one together, `mergeTrips`
(`src/core/merge.ts`) takes the last version both had and what each has now, and keeps both sets of changes:
by stop, by day, by note, by wish. When both changed the same thing the one that arrives last wins; a booking
isn't lost because somebody moved a day. If the result is a plan neither of them had, it's settled like any edit:
beds on the way worked out again, no more nights than the dates give, no visit twice.

Discarded: the last whole trip wins, which loses work whenever two people edit in the same afternoon, or one of
them without signal; and a CRDT library, which merges lists of text well but knows nothing of nights, dates or
places that can't be visited twice, so its result would need the same settling.

## 0047. A server that keeps trips it can't read (2026-12-31)

Planning together needs somewhere both phones can reach. It's a Cloudflare Worker with one table: an id, a
version number and the trip, encrypted on the phone with a key that only travels in the link's hash. So what
0009's links promise still holds: no server of ours can see where anyone is going.

It knows nothing about trips. A change says which version it was made on, and if somebody was first the server
answers with what's there; the phone merges (0046) and tries again.

The app sends what changed a second and a half later, and asks for news every ten seconds while the trip is on
screen, when it comes back to it and when the signal returns. Everything still happens on the phone first, so
losing the signal changes nothing. What somebody else changed is announced and can be undone. If their version of
Viajar has places this one doesn't know, it's left alone until the app is updated: sending it back without them
would delete them for everybody.

There are no accounts: having the link is being in. That's one thing less to sign up for, and no personal data
to look after. What it costs: anyone who gets the link can edit, and a trip whose link is lost on every device
can't be recovered. Accounts can come later on top of this.

Discarded: Durable Objects with live connections, more moving parts to save a few seconds of waiting; and
Firebase and the like, another provider that would see the trips.

## 0048. A Google Maps link is a place, wherever it's written (2026-12-31)

People paste the hotel's Google Maps link in the booking, or a restaurant's in a note. Any text of theirs is
searched for them (`src/core/map-links.ts`): the link shows with its place's name, the place is on the trip's map
up close, and one can be taken there. The name and the point are read from the link itself, so it needs no key, costs
nothing and works offline afterwards. Nothing of it is saved in the trip: what they wrote stays as they wrote it.

Google's short links only say where they go through a redirect, which a page can't see, so our server follows them.
It's the one time something from a trip is readable there: the link, without the trip, and it isn't kept.

Discarded: a field for the link, which asks people to change what they already do.

## 0049. Google finds what we don't have, in its own words (2026-12-31)

Under our own results, a search by name shows Google Maps' (`src/providers/google.ts`, behind the `PlaceFinder`
contract). One of ours opens our page, which also offers Google's photos, opinions and hours; any other opens
Google's card. Our places answer first and always: without signal, a key or quota, or turned off in the settings,
Google's part isn't there and nothing else changes.

Google's terms decide the shape. Its places can't be shown with a map that isn't Google's, except through its Places
UI Kit, which draws them itself; so we never see a name or a rating, can't rank by them, and don't try to restyle
them past what it allows. Nothing may be kept but place ids, for as long as we want: `data/generated/google.json`
has what Google calls our places (`npm run data:google`). The name and the point it gives are compared once,
to know it's the same place, and forgotten.

The key travels in the site, as every browser key does. What protects it is that Google only takes it from our
address, plus a quota a day. It's a variable of the repository, not a secret, put in by the deploy.

When someone opens a place we lack, the server counts it by Google's id: that says what to add next. Nothing about
who, when or what they typed. The facts for it still come from our own sources.

Google's code is a megabyte and a half, so it loads with the first search, and a list only asks (and only counts
against the quota) once it's on screen.
