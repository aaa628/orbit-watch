# Orbit Watch

**29,500 real objects in orbit, and the near misses coming next.**

About 29,500 satellites, rocket bodies and pieces of junk circle the Earth, most of them at about eight times the speed of a rifle bullet. Orbit Watch shows them on a live 3D Earth, works out which pairs are about to nearly hit each other, and lets you ride along when they do.

Built for GenHacks 2026.

## What you can do

- **Watch a near miss.** Pick one from the list or the timeline. Time slows down as the two objects close in, until the last few metres take seconds.
- **Ask "What if they hit?"** See the wreck break into about 900 pieces and wrap the planet over the next day.
- **Find any satellite** and ride along with it, or check it against every other object for the next 24 hours, right in the browser.
- **Move through three days** on the timeline. Each red flash on the globe is two objects passing within a kilometre.

## Run it

Needs Node 20 or later.

```bash
npm install
```

```bash
npm run dev
```

Orbit data is included. To get today's (it takes a couple of minutes, most of it searching for near misses):

```bash
npm run data
```

## How it works

**Finding near misses.** 29,514 objects make 436 million pairs, far too many to compare second by second. `scripts/screen.js` steps all of them through time together and cuts space into cubes slightly wider than two objects can close in half a step. Only objects in neighbouring cubes can meet before the next step, so only those are compared, then each candidate is solved exactly. Three days take about 90 seconds on four cores.

**Checking one satellite in the browser.** Two objects can only close at the sum of their top speeds. So when a pair is 5,000 km apart, the search safely leaps ahead minutes at a time (`findPasses` in `src/orbits.js`).

**Drawing 29,500 moving objects.** Web workers run the SGP4 orbit model for two moments, and the graphics card fills in the smooth curve between them. Close-ups are drawn in a separate scene measured in kilometres from the meeting point, because ordinary graphics precision breaks down at the scale of a whole planet.

**The collision.** A simplified form of NASA's standard breakup model decides how many pieces there are and how hard each is thrown. Each piece then follows its own orbit, including the slow twist caused by the Earth's bulge.

## Is it right?

`npm run validate` compares our closest approaches with [SOCRATES](https://celestrak.org/SOCRATES/), CelesTrak's own prediction service. On 26 December 2026, 16,567 of its predictions used the same orbit measurements as ours. **99.98% agreed within 50 metres and 50 milliseconds**, with a typical difference of 0.4 metres.

`npm test` checks both searches against a slow brute-force comparison of every pair.

## Limits

- Public orbit data is off by about a kilometre and drifts further each day. The *maths* agrees with CelesTrak to metres, but real distances are uncertain by far more. This is not a collision warning service.
- Satellites that can steer may move. Passes between two Starlink satellites are left out for that reason: they adjust constantly, so predictions between them are mostly false alarms.
- Some dead satellites aren't in the lists used here.
- The Space Station, Hubble and about 20 others use NASA's 3D models of the real craft. Other satellites borrow a similar NASA model, and the card says which. Starlink, rockets and debris were drawn in code from their general design (`src/models.js`). All are shown much larger than life. The collision assumes two 500 kg objects.

## Credits

Built with Claude Code. Spacecraft: [NASA 3D Resources](https://github.com/nasa/NASA-3D-Resources) (free and without copyright), simplified and with some surfaces redone; NASA doesn't endorse this project. Orbits: [CelesTrak](https://celestrak.org). Earth textures: [Solar System Scope](https://www.solarsystemscope.com/textures/) (CC BY 4.0), two of them as combined by the [three.js](https://threejs.org) project; resized and recompressed. Stars: [HYG database](https://github.com/astronexus/HYG-Database) (CC BY-SA 4.0). Libraries: three.js and [satellite.js](https://github.com/shashwatak/satellite-js). Typeface: [B612](https://b612-font.com), designed for aircraft cockpits.
