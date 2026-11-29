from playwright.sync_api import sync_playwright
INIT = open("latency2.py").read().split('INIT = """')[1].split('"""')[0]
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--autoplay-policy=no-user-gesture-required"])
    pg = b.new_page(viewport={"width":1400,"height":1000}); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.add_init_script(INIT); pg.goto("file:///home/claude/octavia/dist/index.html"); pg.wait_for_selector(".stage")
    k = pg.locator(".piano button[aria-label='C3']").bounding_box()
    pg.mouse.click(k["x"]+k["width"]/2, k["y"]+k["height"]-15)  # le faux micro écoute le son du clavier
    pg.get_by_role("button", name="Activer le micro").last.click(); pg.wait_for_timeout(500)
    pg.get_by_role("button", name="Mesurer").click(); pg.wait_for_timeout(5 * 3500 + 1500)
    print("mesure (retard simulé 1200 ms):", pg.locator(".latency-actions + span").text_content(), "| curseur:", pg.locator("#latency").input_value())
    print("errors:", errs); b.close()
