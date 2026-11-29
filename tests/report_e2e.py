from playwright.sync_api import sync_playwright
INIT = open("latency.py").read().split('INIT = """')[1].split('"""')[0]
PREFS = "{latencyMs: 300, introChord: false, exerciseId: 'triad', start: 60, top: 68, voiceId: ''}"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--autoplay-policy=no-user-gesture-required"])
    pg = b.new_page(viewport={"width":412,"height":800}, device_scale_factor=2, is_mobile=True, has_touch=True); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.add_init_script(INIT); pg.goto("file:///home/claude/octavia/dist/index.html"); pg.wait_for_selector(".stage")
    pg.evaluate(f"localStorage.clear(); localStorage.setItem('octavia.prefs.v1', JSON.stringify({PREFS}))"); pg.reload(); pg.wait_for_selector(".stage")
    pg.click(".play-btn"); pg.wait_for_timeout(300); pg.click("button[aria-label='Arrêter']")
    pg.get_by_role("button", name="Activer le micro").last.click(); pg.wait_for_timeout(500)
    for run in (1, 2):
        pg.click(".play-btn")
        pg.wait_for_selector(".report", timeout=30000); pg.wait_for_timeout(400)
        print(f"séance {run}:", pg.locator(".report-big").inner_text().replace("\n",""), "|", pg.locator(".report-score-meta").inner_text().replace("\n"," / "))
        print("   message:", pg.locator(".report-headline").inner_text())
        if run == 1: pg.screenshot(path="/home/claude/report.png", full_page=True)
        pg.get_by_role("button", name="Fermer", exact=True).last.click(); pg.wait_for_timeout(300)
        pg.get_by_role("button", name="Remettre le score à zéro").click()
    print("historique:", pg.evaluate("localStorage.getItem('octavia.history.v1')"))
    print("errors:", errs); b.close()
