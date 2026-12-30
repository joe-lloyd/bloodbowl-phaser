import json, sys, shutil, pathlib
src, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
names = {"menus": "Menus", "typing": "Typing", "setup": "Setting up", "pitch": "Around the pitch", "blitz": "A blitz", "pass": "A pass", "sidelines": "Both sidelines", "end": "Options and end turn", "card": "Every button"}
clock = lambda s: f"{int(s) // 60}:{int(s) % 60:02d}"
chapters = json.loads((src / "chapters.json").read_text())
buttons = "\n".join(f'    <button type="button" data-at="{c["at"]}"><b>{names[c["name"]]}</b> {clock(c["at"])}</button>' for c in chapters)
shutil.copy(src / "controller.mp4", out / "controller.mp4")
shutil.copy(src / "card.png", out / "every-button.png")
if (src / "poster.jpg").exists(): shutil.copy(src / "poster.jpg", out / "poster.jpg")
poster = "poster.jpg" if (src / "poster.jpg").exists() else "every-button.png"
(out / "index.html").write_text(f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Play with a controller</title>
<style>
  :root {{ color-scheme: dark; --bg: #07131c; --panel: #102430; --line: #314854; --text: #f7f3e7; --muted: #b2c8d2; --amber: #ffbf47; }}
  * {{ box-sizing: border-box; }}
  body {{ margin: 0; background: var(--bg); color: var(--text); font: 16px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }}
  main {{ max-width: 1500px; margin: 0 auto; padding: 28px 16px 64px; }}
  h1 {{ font-size: 28px; margin: 0 0 16px; }}
  video, img {{ display: block; width: 100%; height: auto; aspect-ratio: 16 / 9; border: 1px solid var(--line); border-radius: 10px; background: #000; }}
  nav {{ display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0 28px; }}
  button {{ font: inherit; color: var(--muted); background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 8px 14px; min-height: 44px; cursor: pointer; }}
  button b {{ color: var(--text); }}
  button:hover, button:focus-visible {{ border-color: var(--amber); outline: none; }}
</style>
</head>
<body>
<main>
  <h1>Play with a controller</h1>
  <video id="film" controls playsinline preload="metadata" poster="{poster}"><source src="controller.mp4" type="video/mp4"></video>
  <nav aria-label="Chapters">
{buttons}
  </nav>
  <img src="every-button.png" alt="A controller with every button labelled">
</main>
<script>
  const film = document.getElementById("film");
  for (const button of document.querySelectorAll("[data-at]"))
    button.addEventListener("click", () => {{ film.currentTime = Number(button.dataset.at) + 0.05; film.play(); film.scrollIntoView({{ block: "nearest" }}); }});
</script>
</body>
</html>
''')
print(out, (out / "controller.mp4").stat().st_size // 1_000_000, "MB")
