from playwright.sync_api import sync_playwright
URL = "file:///home/claude/octavia/dist/index.html"
INIT = """
(() => {
  let delayed = null;
  const orig = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (dest, ...rest) {
    if (dest instanceof AudioDestinationNode && !this.context.__tap) {
      const ctx = this.context; ctx.__tap = true;
      const d = ctx.createDelay(2); d.delayTime.value = 1.2;
      const out = ctx.createMediaStreamDestination();
      orig.call(this, d); orig.call(d, out); delayed = out.stream;
    }
    return orig.call(this, dest, ...rest);
  };
  navigator.mediaDevices.getUserMedia = async () => delayed;
})();
"""
def run(pg, latency):
    pg.evaluate(f"""(() => {{ const el = document.querySelector('#latency');
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      set.call(el, '{latency}'); el.dispatchEvent(new Event('input', {{ bubbles: true }})); }})()""")
    pg.locator("#latency").dispatch_event("change")
    pg.get_by_role("button", name="Remettre le score à zéro").click() if pg.get_by_role("button", name="Remettre le score à zéro").count() else None
    pg.click(".play-btn"); pg.wait_for_timeout(11000); pg.click(".play-btn"); pg.wait_for_timeout(1500)
    pg.wait_for_timeout(600)
    sc = pg.locator(".session-score").text_content() if pg.locator(".session-score").count() else "aucun score"
    pg.click("button[aria-label='Arrêter']"); pg.wait_for_timeout(300)
    return sc
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--autoplay-policy=no-user-gesture-required"])
    pg = b.new_context().new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.add_init_script(INIT); pg.goto(URL); pg.wait_for_selector(".stage")
    pg.locator("#intro").uncheck()
    pg.click(".play-btn"); pg.wait_for_timeout(300); pg.click("button[aria-label='Arrêter']")
    pg.get_by_role("button", name="Activer le micro").last.click(); pg.wait_for_timeout(500)
    for lat in (800, 1200):
        print(f"latence réglée {lat} ms ->", run(pg, lat))
    pg.get_by_role("button", name="Mesurer").click()
    pg.wait_for_timeout(5 * 3500 + 1500)
    print("mesure:", pg.locator(".latency-actions + span").text_content())
    print("après mesure ->", run(pg, int(pg.locator("#latency").input_value())))
    print("errors:", errs); b.close()
