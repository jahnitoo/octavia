from playwright.sync_api import sync_playwright
URL = "file:///home/claude/octavia/dist/index.html"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--autoplay-policy=no-user-gesture-required","--use-fake-ui-for-media-stream","--use-fake-device-for-media-stream"])
    pg = b.new_context().new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(URL); pg.wait_for_selector(".stage")
    pg.get_by_role("button", name="Activer le micro").last.click(); pg.wait_for_timeout(800)
    print("casque:", pg.locator(".hint").text_content())
    pg.get_by_role("button", name="Des haut-parleurs", exact=True).click(); pg.wait_for_timeout(800)
    print("hp:", pg.locator(".hint").text_content())
    pg.click(".play-btn"); notes=set()
    for i in range(12):
        pg.wait_for_timeout(250); notes.add(pg.locator(".tuner-note").text_content())
    print("tuner pendant lecture:", notes, "errors:", errs)
    b.close()
