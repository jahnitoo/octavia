from playwright.sync_api import sync_playwright
INIT = open("latency.py").read().split('INIT = """')[1].split('"""')[0]
PREFS = "{latencyMs: 300, introChord: false, exerciseId: 'triad', start: 60, top: 68, voiceId: ''}"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--autoplay-policy=no-user-gesture-required"])
    pg = b.new_page(viewport={"width":412,"height":800}); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.add_init_script(INIT); pg.goto("file:///home/claude/octavia/dist/index.html"); pg.wait_for_selector(".stage")
    pg.evaluate(f"localStorage.clear(); localStorage.setItem('octavia.prefs.v1', JSON.stringify({PREFS}))"); pg.reload(); pg.wait_for_selector(".stage")
    pg.click(".play-btn"); pg.wait_for_timeout(300); pg.click("button[aria-label='Arrêter']"); pg.wait_for_timeout(900)
    replay = lambda: pg.get_by_role("button", name="Réécouter", exact=True)
    print("sans micro, après lecture -> bouton Réécouter:", replay().count())
    pg.locator(".mic-cta").click(); pg.wait_for_timeout(500)
    pg.click(".play-btn"); pg.wait_for_timeout(700)
    print("pendant la lecture -> badge REC:", pg.locator(".roll-rec").count())
    pg.click(".play-btn"); pg.wait_for_timeout(1300)  # pause
    print("après pause -> Réécouter:", replay().count())
    size1 = pg.evaluate("fetch(document.querySelector('.report-take a, a[download]')?.href || '').then(r=>r.blob()).then(b=>b.size).catch(()=>0)") 
    pg.click(".play-btn"); pg.wait_for_timeout(400)
    print("relance après pause -> Réécouter (doit disparaître):", replay().count())
    pg.wait_for_selector(".report", timeout=30000); pg.wait_for_timeout(1200)
    href = pg.locator(".report-take a").get_attribute("href"); name = pg.locator(".report-take a").get_attribute("download")
    info = pg.evaluate(f"fetch('{href}').then(r=>r.blob()).then(b=>[b.size, b.type])")
    print("bilan -> prise:", info, name)
    pg.get_by_role("button", name="▶ Réécouter la prise").click(); pg.wait_for_timeout(800)
    print("lecture de la prise ->", pg.locator(".report-take .pill.voice").inner_text())
    pg.get_by_role("button", name="Fermer", exact=True).last.click(); pg.wait_for_timeout(300)
    pg.locator(".preset-arrow").last.click(); pg.wait_for_timeout(400)
    print("changement d'exercice -> Réécouter:", replay().count())
    print("errors:", errs); b.close()
