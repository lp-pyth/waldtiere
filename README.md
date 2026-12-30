# Waldtiere

A 3D forest in the browser with five animals to play: a red squirrel, a wild boar, a pine marten, a brimstone butterfly and a carrion crow. Change over at any time with Tab. They share the same day, weather and year, and the ones you are not playing go on with their lives by themselves.

**[Play it](https://lp-pyth.github.io/waldtiere/)** (computer with keyboard and mouse; the first load is large)

![A red squirrel on the forest floor in morning light, with a map of the trees around it](docs/squirrel.jpg)

Built with [three.js](https://threejs.org) and plain JavaScript modules, without a build step. The animals' bodies, fur and movements are generated in code.

## Run it locally

```sh
python3 -m http.server 8000 --directory web   # http://localhost:8000
```

`compose.yaml` is for a computer with a Traefik proxy on a Docker network called `proxy`.

## Code (`web/src`)
- `game.js`: loading, clock, seasons, light, saving, changing over, main loop
- `play-squirrel.js`, `play-boar.js`, `play-marten.js`, `play-butterfly.js`, `play-crow.js`: what the player can do, camera, rules, and what the animal does on its own
- Squirrel: `squirrel.js` body, `forms.js` proportions and coats of squirrel and marten · `mover.js` climbing, jumping · `leap.js`, `bend.js` guided leaps, bending branches · `forage.js` food · `wildlife.js` other squirrels, jay, marten, young · `hollow.js` Kobel
- Boar: `animal.js`, `species.js` body, fur · `walker.js` movement · `food.js` buried food · `smell.js` sniffing · `herd.js` herd, male, young, wolf · `nest.js`
- Marten: body from `squirrel.js` · `prey.js` mice
- Butterfly: `insects.js` caterpillar, chrysalis, butterfly, flowers · `shrub.js` buckthorn with edible leaves
- Crow: `crow.js` body, eggs, chicks, nest · `bird.js` flying, landing, walking · `feud.js` the squirrel that steals eggs
- `chase.js`: camera of marten, butterfly and crow
- Forest: `world.js` terrain, collision · `soil.js`, `ground.js` diggable ground · `trees.js`, `scatter.js`, `props.js`, `places.js` · `season.js`, `weather.js`
- `materials.js`, `post.js` shading · `audio.js`, `map.js`, `photo.js`, `quality.js`

### Another animal
Write a `play-<name>.js` whose `create…(F, saved)` returns the same functions as the others (`enter`, `leave`, `step`, `camera`, `hud`, `marks`, `morning`, `save`, …), add it to `lives` in `game.js`, and add a radio button and its keys to `index.html`.

## Rules
- A year has 8 days, two per season, starting in spring. A day lasts about 9 minutes; sleeping in the nest skips the night for all animals.
- On its own the squirrel looks for food, buries some in autumn and sleeps in its Kobel; the boar stays with the herd and grows. Dangers only come to the animal you play.
- Branches swing under the squirrel: how far and how fast follows from their thickness and length (`bend.js`).
- What the squirrel buried, a boar can smell and dig up.
- The squirrel can sniff, too (Q), but its nose reaches only 2 m along the ground, with small, faint clouds. It finds its own stores and those of other squirrels, which hide new ones every autumn.
- Squirrel: bury food in autumn, find it again by its smell in winter, find a mate in late winter or early spring, feed the young four times, then teach them to climb and leap.
- Boar: well fed, a piglet is a yearling after about 2 days and grown after about 4.
- The herd: your mother leads her sister, last year's young and the piglets of both. Sows stay for life; young males leave. Everyone keeps in touch with soft grunts; when you call (C), the herd answers and, from further away, comes to you. The herd rests at noon, bathes in summer and drives the wolf off together.
- Scents appear within about 6 m of a piglet (9 m of a sow), linger behind you and fade about 25 s after you leave. The wolf and a male carry further.
- Every scent hides food you can reach. Dig near it and the cloud draws together over the find. Hold E to dig, eat and dig on.
- Winter: stay close to the male. Spring: leave the herd and sleep in the nest, and four young are born.
- Boar young: nurse three times, then show them smells (3), food (6) and the mud (1).
- Marten: sneak (Ctrl) up to mice and squirrels, then sprint into them; F eats the catch. Twigs thinner than about 2 cm do not carry it. It sleeps by day in a nest in a tree, finds a mate in summer, and feeds and teaches its young in spring.
- Caterpillar: hold E to eat; five leaves or so make it fully grown. When a squirrel searches the bush, keep still or hang on a thread (Space). If it gets eaten, you go on as a sibling. Fully grown, press E on a twig.
- The caterpillar can leave the bush and crawl over ground, stones and trees, about 1 m a minute, slower uphill, at night, in rain and in autumn. It finds food only on the buckthorn and starves without it, cannot swim, and is hunted by the jay as well. It can let itself down from a branch on its thread, and turn into a chrysalis on any tree.
- Butterfly: drink from 12 flowers before winter, land and fold your wings when the jay comes, sleep until spring (this skips the winter for all animals), fly with a male, and lay five eggs on the buckthorn. One of them is your next caterpillar.
- Crow: a pair with a nest at the top of a tall tree. Spring: bring twigs until there are four, then lay five eggs. Keep them warm; the mate takes turns, and brings food while you sit. Feed the chicks eight times by the end of summer.
- While there are eggs, a squirrel comes for them every minute or two by day. It climbs on the far side of the trunk and takes one if nobody stops it. Three blows drive it off: fly at it, or press F beside it. Calling (C) startles it. The mate defends the nest, too, but on its own it often loses an egg.
- The played squirrel can climb to the nest and steal an egg (E). The crows mob it; the third blow in a row knocks it off the tree. Bark between you and the crow protects you. They chase martens, too.
- Crows dig up what the squirrel buried.

## Tests (`tools`)
`npm ci`, then `node shot.mjs <out-prefix> <scenario.js>` runs a scenario in Chrome; `lib.js` has helpers to put in front, `bench.js` measures speed, `stage.js` shows single animals.

## Credits
Textures, models and sky: [Poly Haven](https://polyhaven.com) (CC0). Leaves: [ambientCG](https://ambientcg.com) (CC0). Rendering: [three.js](https://threejs.org) 0.188 (MIT, vendored).

Sounds, shortened and filtered, from [Wikimedia Commons](https://commons.wikimedia.org) unless noted, under the licence of their originals:

| File | Original | Licence |
|---|---|---|
| grunt | [The sound of one pig](https://freesound.org/s/723118) by nomerodin1 (Freesound) | CC0 |
| sow | [A pig grunting, grumbling and falling asleep](https://freesound.org/people/felix.blume/sounds/158746) by felix.blume (Freesound) | CC0 |
| squeal | [Pigs are squealing](https://freesound.org/s/579553) by BBlackERs (Freesound) | CC0 |
| eat | [Goldie the boar eating some nuts](https://freesound.org/s/253319) by pillonoise (Freesound) | CC0 |
| finches | [Atmo – Waldatmo Vögel](https://commons.wikimedia.org/wiki/File:Atmo_%E2%80%93_Waldatmo_V%C3%B6gel.mp3) by Burkhard Mücke | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| birds | [Atmo – Vögel Standard](https://commons.wikimedia.org/wiki/File:Atmo_%E2%80%93_V%C3%B6gel_Standard.mp3) by Burkhard Mücke | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| rain | [Bourne woods rain 2020-05-10 0800](https://commons.wikimedia.org/wiki/File:Bourne_woods_rain_2020-05-10_0800.mp3) by Robert EA Harvey | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| crickets | [Audio Hörbild Grillenzirpen - nachts um 3 im Föhrenwald Mödling](https://commons.wikimedia.org/wiki/File:Audio_H%C3%B6rbild_Grillenzirpen_-_nachts_um_3_im_F%C3%B6hrenwald_M%C3%B6dling.ogg) by DrTrumpet | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| owl1, owl2 | [Strix aluco - Tawny Owl XC494801](https://commons.wikimedia.org/wiki/File:Strix_aluco_-_Tawny_Owl_XC494801.mp3) by Alvaro Ortiz Troncoso | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| thunder | [Thunder Claps](https://commons.wikimedia.org/wiki/File:Thunder_Claps.ogg) by Jonathan Hunt | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| step-leaves, step-wood, step-stone | [Different steps](https://opengameart.org/content/different-steps-on-wood-stone-leaves-gravel-and-mud) by TinyWorlds (OpenGameArt) | CC0 |
| stream | [Freiburger Bächle](https://commons.wikimedia.org/wiki/File:Freiburger_B%C3%A4chle.mp3) by Andreas Schwarzkopf | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| jay1 | [Eurasian Jay - Garrulus glandarius XC496673](https://commons.wikimedia.org/wiki/File:Eurasian_Jay_-_Garrulus_glandarius_XC496673.mp3) by Marie-Lan Taÿ Pamart | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| jay2 | [Garrulus glandarius - Eurasian Jay XC401554](https://commons.wikimedia.org/wiki/File:Garrulus_glandarius_-_Eurasian_Jay_XC401554.mp3) by Alexander Kürthy | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| crow1 | [Corvus corone - Carrion Crow XC24828](https://commons.wikimedia.org/wiki/File:Corvus_corone_-_Carrion_Crow_XC24828.mp3) by Sander Pieterse | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| crow2 | [Corvus corone - Carrion Crow XC459813](https://commons.wikimedia.org/wiki/File:Corvus_corone_-_Carrion_Crow_XC459813.mp3) by Marie-Lan Taÿ Pamart | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| crow-alarm | [Corvus corone - Carrion Crow XC499144](https://commons.wikimedia.org/wiki/File:Corvus_corone_-_Carrion_Crow_XC499144.mp3) by Marie-Lan Taÿ Pamart | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| crow-chicks | [Corvus corone - Carrion Crow XC478526](https://commons.wikimedia.org/wiki/File:Corvus_corone_-_Carrion_Crow_XC478526.mp3) by Marie-Lan Taÿ Pamart | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
