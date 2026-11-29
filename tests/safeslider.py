from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome")
    ctx = b.new_context(viewport={"width":412,"height":780}, device_scale_factor=2.625, is_mobile=True, has_touch=True)
    pg = ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto("file:///home/claude/octavia/dist/index.html"); pg.wait_for_selector(".stage")
    cdp = ctx.new_cdp_session(pg)
    vol = lambda: pg.locator("#volume").get_attribute("aria-valuenow")
    def swipe(x0, y0, x1, y1, steps=12):
        cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x0, "y": y0}]})
        for i in range(1, steps + 1):
            cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x0 + (x1 - x0) * i / steps, "y": y0 + (y1 - y0) * i / steps}]})
            pg.wait_for_timeout(16)
        cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
        pg.wait_for_timeout(300)
    pg.locator("#volume").scroll_into_view_if_needed(); pg.wait_for_timeout(300)
    t = pg.locator("#volume").bounding_box(); tr = pg.locator("#volume").locator("xpath=..").bounding_box()
    cx, cy = t["x"] + t["width"]/2, t["y"] + t["height"]/2
    print("volume départ:", vol())
    y_before = pg.evaluate("scrollY"); swipe(cx, cy, cx + 6, cy - 220); print("scroll vertical depuis la pastille -> volume:", vol(), "| page défilée:", pg.evaluate("scrollY") != y_before)
    pg.locator("#volume").scroll_into_view_if_needed(); pg.wait_for_timeout(300); t = pg.locator("#volume").bounding_box(); tr = pg.locator("#volume").locator("xpath=..").bounding_box(); cx, cy = t["x"] + t["width"]/2, t["y"] + t["height"]/2
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": tr["x"] + 20, "y": cy}]}); cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []}); pg.wait_for_timeout(200)
    print("tap sur la piste -> volume:", vol())
    swipe(cx, cy, tr["x"] + tr["width"] * 0.25, cy); print("glisser horizontal sur la pastille -> volume:", vol())
    print("errors:", errs); b.close()
