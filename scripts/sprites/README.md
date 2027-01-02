# Match art pipeline

The game draws players from pre-rendered frames that match the pitch camera.
Phaser builds the match atlases from those frames when a game loads.
The standard teams use smooth layers. The classic player and stadium tools
below still support older assets and review pages.

## Smooth player layers

The 32 standard teams use smooth layers exported from the 3D models in their
galleries. The export scripts live outside this repository. Their
`HANDOFF.md` explains how to run them. The manifest marks these models
with `"palette": "smooth"`.

Each smooth body has six files, and some have up to three more, in `public/sprites/bloodbowl/<model>/layered/<body>/`.

| File | Frames | Used by |
| --- | --- | --- |
| `base.layer` | 78 idle, 20 run, 16 block, 18 pass, 16 fall and 21 cheer frames per facing | The match |
| `dodge.layer` | 6 dodge, 5 swing, 8 forward fall (`spill`), 6 barge and 6 stagger frames per facing | Matches with motion enabled |
| `kick.layer` | 7 `kick` frames per facing. `rust/data/kicks.txt` lists the bodies that have one; the others tilt | A foul, in matches with motion enabled |
| `loop.layer` | 32 `loop` frames per facing, one per 11.25° of a full turn. `rust/data/loops.txt` lists the bodies | The Doom Diver's loop when he lands within a run of the end zone, in matches with motion enabled |
| `plant.layer` | 8 `plant` frames per facing. `rust/data/plants.txt` lists the bodies; the others use `spill` | A thrown player who fails to land, in matches with motion enabled |
| `portrait/base.layer` | `idle/se/0` and `idle/e/0` | Menu stills |
| `portrait/motion.layer` | Every `idle/se` and `idle/e` frame | Menus on hover, focus or live art |
| `portrait/hero.layer` | `idle/se/0` at density 6 | Player page still |
| `portrait/hero-motion.layer` | Every `idle/se` frame at density 6 | Player page on hover |
| `stand.layer` | `idle/<facing>/0` and the last `fall` frame of each facing, cut from `base.layer` by `scripts/stand-layers.ts` when the site is built. Builds keep them in `node_modules/.cache/stand-layers` and make one again only when its art or that code changes. Never commit one. | The first seconds of a match, until the full art arrives |

The smooth installer runs `smooth/dodgePoses.js` on each gallery rig before
copying the layers. The extra frames share the base palette, anchor and
frame size. To rebuild one body, set `D` to the external smooth export folder
and run `node "$D/dodge/export.cjs" human_lineman/m="$D/out/human-fit/0m"`
from the game worktree. The exporter writes `dodge.layer` next to `base.layer`
in that output folder. See the exporter's `HANDOFF.md` for new gallery rigs.
Classic players use their existing run, block and fall frames for these moves.
A push plays the barge on the blocker and the stagger on the pushed player.

A smooth layer uses the same container as a classic one. The base header adds the
player's own `palette` (up to 223 colours, then 16 tones for each kit
colour). Plane 0 is the palette index plus 1, plane 1 is 8-bit alpha and
plane 2 is empty. In every portrait file, frame 0 of each facing is padded to
the box of that facing's whole idle, so a menu frames the idle from the
still.

`pnpm sprites:art-check` checks the files a smooth model must have, that
every coloured pixel has alpha and every empty pixel has none, and that each
portrait file holds exactly the frames of the layer it was cut from.

`pnpm sprites:roster-cards` draws 440 × 252 stills for the roster picker.
Standard teams use the same seven players and kit colours for the still and
the animated preview. The still remains visible until the canvas is ready.
Secret League cards use stills.

## The camera

Orthographic, 30 degrees above the ground, turned 45 degrees, at 25 pixels
per metre ("lo", what the game uses; "hi" is 50 for review pages). A pitch
square is 2.8 m (`SQUARE_M` in `team_models.py`), so it is a 99 x 49.5 px
diamond. `src/game/elements/GridUtils.ts` uses the same numbers; change one
and you must change the other.

## Classic player tools

| File | What it does |
| --- | --- |
| `blender_players.py` | Materials, the rig of empties, poses (idle, run, block, fall, cheer), the render loop and the Blood Bowl light style (`bloodbowl`). |
| `model_kit.py` | Body presets, rigs and around fifty parts (helmets, pads, horns, tails, weapons). |
| `team_models.py` | One spec per model (`MODELS`), each roster position's model (`TEAMS`) and review kits. |
| `sideline_models.py` | Seated assistant coaches and apothecaries, cheerleaders with pom-poms, scarf-wearing fans and goblin stretcher bearers, using the match rigs and kit masks. |
| `render_sideline.py` | Renders sideline crew in the two dugout facings and medics in all eight walking facings, and saves their source `.blend` files. |
| `check_models.py` | Builds every spec against stub Blender objects and checks every roster position has a model. Run it after editing specs. |
| `render_models.py` | Picks the smallest frame that holds a model in every facing and frame, then renders it. |
| `batch_render.py` | Headless batch with `--style`, `--anims` and `--sizes`; skips finished models, so it resumes. |

Each frame renders twice: a colour pass with kit in grey, and a mask pass
with primary kit red and secondary kit green. `build_sheets.py` splits them
into a figure layer and two kit layers; Phaser tints the kit layers with the
team's colours.

```sh
# on the Blender machine
blender -b --factory-startup --python batch_render.py -- OUT --style bloodbowl --anims idle,run,fall,cheer --sizes lo
```

To render just the sideline models, run `render_sideline.py -- OUT` inside
Blender, then pack them with
`python3 scripts/sprites/build_game_assets.py bloodbowl OUT -`. This adds the
crew to the existing manifest and preserves the player and stadium assets.
Their dedicated staff terraces are drawn by `SidelineTerrace` alongside the
reserve boxes, leaving the touchline exit lane and all player slots clear.

## Stadium

`stadium.py` builds the bowl around the pitch: stands, crowd, corners,
boards, floodlights, scoreboard and both dugouts with their reserves, KO,
injured and sent-off boxes. It takes a layout (the game uses `corners`) and
renders colour and mask passes plus a `meta.json` with where square (0, 0)
and every dugout square land.

```sh
blender -b --factory-startup --python stadium.py -- OUT corners
```

## Beach Bowl, Street Bowl, Gutter Bowl and Deathbowl

The game uses the Cycles renders from `grounds/ground.py`. Each venue keeps the
camera and square positions in its existing `meta.json`. The two Gutter Bowl
layouts share a pumping station. Render both to keep the market stalls and
sewer pits on their own squares.

Run these commands from the repository root with Blender 5.1, an OptiX GPU
and Pillow. Use an absolute output path. When rendering on another machine,
copy `scripts/sprites`, the exported layouts and the five JSON files there.

```sh
out="$PWD/bowl-renders"
mkdir -p "$out"
pnpm exec tsx scripts/sprites/venue_layouts.ts > "$out/layouts.json"
for venue in beach street gutter-street gutter-sewer deathbowl
do
  cp "public/venues/$venue/meta.json" "$out/$venue.json"
  blender -b --factory-startup --python-exit-code 1 \
    --python scripts/sprites/grounds/ground.py -- "$venue" full "$out" || exit 1
  python3 scripts/sprites/grounds/pack.py "$out" "$venue" || exit 1
  if [ "$venue" = deathbowl ]; then
    blender -b --factory-startup --python-exit-code 1 \
      --python scripts/sprites/grounds/ground.py -- "$venue" distance "$out" || exit 1
    python3 scripts/sprites/grounds/pack_distance.py "$out" "$venue" || exit 1
  fi
  cp "$out/$venue/"*.webp "public/venues/$venue/"
done
```

Use `proof` in place of `full` for a smaller preview and skip the last two
commands in the loop. A full render saves a Blender scene, a colour pass and a
team mask. The packer writes a base, a tint layer per team and a menu card.
Only the WebPs belong in the game.

`venues.py` and `deathbowl.py` still supply the pitch markings, obstacles and
dugouts. If the rules change the layout, update the metadata with those
scripts first. Run `pnpm exec vitest run __tests__/unit/venueSidelines.test.ts`
to compare the dugout squares with the game.

Deathbowl uses four tint layers. The mask encodes north as red, east as green,
south as blue and west as white. Each team has a reserves box beside its arm
of the cross and a 26 by 3 strip behind its end line. The four strips turn
around the pitch in a 29 by 29 square. The game defines their positions in
`arenaDugoutStrips` in `src/game/presentation/venueSidelines.ts`.

## Sevens and the view beyond the stands

Copy the original Blender scripts from `~/htmlify/bloodbowl/pitch-life-2026-12-12/source/`
on old-mac to a trusted directory on the render machine. Set `SEVENS_SOURCE` to
its absolute path. Crown Market supplies the shared grid, dugouts and fallback art.
Render both passes together. The distance pass covers four world pixels per texel
for tall screens and wider views, matching `DISTANCE_SCALE` in `Stadium.ts`.

```sh
out="$PWD/bowl-renders"
mkdir -p "$out"
for venue in fair forge keep crypt bloom spire; do
  cp public/stadium/grounds/fair/meta.json "$out/$venue.json"
  for pass in full distance; do
    blender -b --factory-startup --python-exit-code 1 \
      --python scripts/sprites/grounds/ground.py -- "$venue" "$pass" "$out" "$SEVENS_SOURCE" || exit 1
  done
  python3 scripts/sprites/grounds/pack.py "$out" "$venue" || exit 1
  python3 scripts/sprites/grounds/pack_distance.py "$out" "$venue" || exit 1
  for layer in base home away distance; do
    cp "$out/$venue/$layer.webp" "public/stadium/grounds/$venue/"
  done
done
python3 scripts/sprites/sevens_card.py
```

## Day and night

The commands above render the default lighting. The four indoor grounds
(`gutter-sewer`, `forge`, `spire` and `deathbowl`) always use this lighting.
For the other seven grounds, render a second version in a separate output
directory with the same layouts and metadata. Append `--alternate` to the
arguments of `ground.py` for each pass, including `distance` where used.
For example, render Crown Market at night with
`-- fair full "$out" "$SEVENS_SOURCE" --alternate`.

Run the same packers. Copy the base, team layers and any distance layer
into a subdirectory of the original ground. Use `day/` for crypt and
street. Use `night/` for fair, keep, bloom, beach and gutter-street.
Both versions share the same menu card and metadata. The match seed
selects one set of layers at load time.

Night and indoor renders bake local light and fog glow into the WebPs.
Keep the mask pass free of glow so team colours stay within their outlines.

## Into the game

```sh
python3 scripts/sprites/build_game_assets.py bloodbowl RENDERS_DIR -
```

This writes `public/sprites/bloodbowl/<model>/` atlases (quantised to 256
colours) and `src/game/presentation/spriteManifest.json`, which
maps every roster position to its model. The script refuses to write a
manifest whose frames disagree with the existing one.

Rebuild the Sevens menu card and loading backdrop from Crown Market with
`python3 scripts/sprites/sevens_card.py`.

A change that moves frames, such as a pose that reaches higher, also changes the manifest:
delete `spriteManifest.json` before building, so the new frames are not
checked against the old ones.

## Review pages

`build_roster_page.py`, `build_stadium_page.py`, `build_theme_assets.py` and the `team-roster/`,
`stadium-page/` and `match-ui/` folders build the static review pages used
while designing the look. They are a record of that work, including the Neon
direction the game no longer ships, and are not loaded by the game.
