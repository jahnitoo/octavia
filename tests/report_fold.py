from playwright.sync_api import sync_playwright
# Faux chanteur à 300 ms de retard mais retard de voix réglé à 120 ms : beaucoup d'erreurs, bilan bien rempli.
INIT = open("latency.py").read().split('INIT = """')[1].split('"""')[0]
PREFS = "{latencyMs: 120, introChord: false, exerciseId: 'octave-half', start: 48, top: 70, voiceId: '', direction: 'up'}"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--autoplay-policy=no-user-gesture-required"])
    pg = b.new_page(viewport={"width":412,"height":780}, device_scale_factor=2.625, is_mobile=True, has_touch=True); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.add_init_script(INIT); pg.goto("file:///home/claude/octavia/dist/index.html"); pg.wait_for_selector(".stage")
    pg.evaluate(f"localStorage.clear(); localStorage.setItem('octavia.prefs.v1', JSON.stringify({PREFS})); localStorage.setItem('octavia.history.v1', JSON.stringify({{'octave-half':[{{date:'2026-11-28T10:00:00Z',score:41,notes:30,speed:1}}]}}))"); pg.reload(); pg.wait_for_selector(".stage")
    pg.click(".play-btn"); pg.wait_for_timeout(300); pg.click("button[aria-label='Arrêter']")
    pg.get_by_role("button", name="Activer le micro").last.click(); pg.wait_for_timeout(500)
    pg.click(".play-btn"); pg.wait_for_selector(".report", timeout=40000); pg.wait_for_timeout(500)
    h = pg.evaluate("(() => { const r = document.querySelector('.report'); return [r.scrollHeight, r.clientHeight]; })()")
    print("hauteur du bilan:", h[0], "px pour", h[1], "visibles ->", "TIENT" if h[0] <= h[1] else "DÉBORDE")
    print(pg.locator(".report-body").inner_text())
    pg.screenshot(path="/home/claude/report-fold.png")
    print("errors:", errs); b.close()
