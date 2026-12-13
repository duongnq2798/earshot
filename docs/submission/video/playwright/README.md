# Playwright retakes (scenes 4, 5 and 7)

The first takes were driven through a browser extension, which draws its own orange cursor and action labels on the page.
`clean2.py` removes that overlay in post. Where it could not fill the covered text cleanly (scene 4's still cursor over
buttons, scene 7's typing), the scenes were shot again here instead:

- A separate Chrome profile is opened by hand once so the admin can sign in, then reopened with `--remote-debugging-port=9333`.
- Playwright attaches over CDP and sends real mouse and keyboard events. It draws no cursor of its own, so the script puts
  the same Windows-style pointer used in the cleaned scenes (`pointer_sprite()` in `clean2.py`, saved as `pointer.png`)
  on the page and moves it with every mouse event.
- ffmpeg records the screen (gdigrab, 24 fps, desktop y 31-949, so the page starts at take y 56 like the first takes).

`rec.mjs dry` opens the reply draft on FERN2-9 and presses Cancel; `rec.mjs take` records scenes 4 and 5 and posts the reply.
`rec7.mjs` records scene 7 (Rovo with the Earshot agent). `site.mjs` reads the site address from a local file that is not committed.
`fix_tip.py` removes a browser tooltip sliver from the top edge of the scene 4 take.
