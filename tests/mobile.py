from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for name, ex in [("default", None), ("octave-half", "Octave et demie : 2 accords, descente en 7e de dominante")]:
        ctx = b.new_context(viewport={"width":412,"height":780}, device_scale_factor=2.625, is_mobile=True, has_touch=True)
        pg = ctx.new_page(); pg.goto("file:///home/claude/octavia/dist/index.html"); pg.wait_for_selector(".stage")
        if ex: pg.get_by_role("button", name=ex).tap(); pg.evaluate("window.scrollTo(0,0)"); pg.wait_for_timeout(500)
        bb = pg.locator(".play-btn").bounding_box()
        print(name, "bas du bouton play:", round(bb["y"]+bb["height"]), "px / 780 visibles", "| débordement horizontal:", pg.evaluate("document.documentElement.scrollWidth > innerWidth"))
        pg.screenshot(path=f"/home/claude/mobile-{name}.png")
        ctx.close()
    b.close()
