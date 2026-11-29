from playwright.sync_api import sync_playwright
INIT = open("latency.py").read().split('INIT = """')[1].split('"""')[0]
PREFS = "{latencyMs: 300, introChord: false, exerciseId: 'triad', start: 60, top: 68, voiceId: ''}"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--autoplay-policy=no-user-gesture-required"])
    pg = b.new_page(viewport={"width":412,"height":800}, device_scale_factor=2.625, is_mobile=True, has_touch=True)
    pg.add_init_script(INIT); pg.goto("file:///home/claude/octavia/dist/index.html"); pg.wait_for_selector(".stage")
    pg.evaluate(f"localStorage.clear(); localStorage.setItem('octavia.prefs.v1', JSON.stringify({PREFS}))"); pg.reload(); pg.wait_for_selector(".stage")
    pg.click(".play-btn"); pg.wait_for_timeout(300); pg.click("button[aria-label='Arrêter']")
    pg.locator(".mic-cta").click(); pg.wait_for_timeout(500); pg.click(".play-btn"); pg.wait_for_timeout(1500); pg.click(".play-btn"); pg.wait_for_timeout(1500)
    pg.locator(".transport-pills").screenshot(path="/home/claude/pills.png")
    for el in pg.locator(".transport-pills .pill").all():
        bb = el.bounding_box(); print(repr(el.inner_text()), {k: round(v) for k, v in bb.items()}, el.evaluate("e => getComputedStyle(e).lineHeight + ' ' + e.scrollHeight"))
    b.close()
