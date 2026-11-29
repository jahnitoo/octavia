from playwright.sync_api import sync_playwright
INIT = open("latency.py").read().split('INIT = """')[1].split('"""')[0]
PREFS = "{latencyMs: 300, exerciseId: 'octave-half', start: 48, top: 72, voiceId: '', direction: 'up', introChord: false}"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--autoplay-policy=no-user-gesture-required"])
    pg = b.new_page(viewport={"width":412,"height":780}, device_scale_factor=2.625, is_mobile=True, has_touch=True); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.add_init_script(INIT); pg.goto("file:///home/claude/octavia/dist/index.html"); pg.wait_for_selector(".stage")
    pg.evaluate(f"localStorage.clear(); localStorage.setItem('octavia.prefs.v1', JSON.stringify({PREFS}))"); pg.reload(); pg.wait_for_selector(".stage")
    pg.screenshot(path="/home/claude/d3-idle.png")
    bb = pg.locator(".play-btn").bounding_box(); print("bas du play (micro coupé):", round(bb["y"]+bb["height"]))
    pg.click(".play-btn"); pg.wait_for_timeout(300); pg.click("button[aria-label='Arrêter']")
    pg.locator(".mic-cta").click(); pg.wait_for_timeout(500)
    bb = pg.locator(".play-btn").bounding_box(); print("bas du play (micro actif):", round(bb["y"]+bb["height"]))
    pg.click(".play-btn"); pg.wait_for_timeout(3700)
    pg.screenshot(path="/home/claude/d3-play.png")
    print("points de voix tracés:", pg.evaluate("document.querySelector('.roll-voice') ? document.querySelector('.roll-voice').getAttribute('d').split(/[ML]/).length : 0"),
          "| barres jugées vertes:", pg.evaluate("[...document.querySelectorAll('.roll-bar')].filter(r => (r.style.stroke||'').includes('61, 220, 132') || r.style.stroke === 'rgb(61, 220, 132)' || r.style.stroke==='#3ddc84').length"))
    print("errors:", errs); b.close()
