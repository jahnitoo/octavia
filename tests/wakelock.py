from playwright.sync_api import sync_playwright
# Faux wakeLock pour vérifier quand l'appli le demande et le relâche.
INIT = """
window.__wake = [];
Object.defineProperty(navigator, 'wakeLock', { value: { request: async (t) => {
  window.__wake.push('request');
  const ls = [];
  return { release: async () => { window.__wake.push('release'); ls.forEach(f => f()); }, addEventListener: (e, f) => ls.push(f) };
} } });
"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--autoplay-policy=no-user-gesture-required","--use-fake-ui-for-media-stream","--use-fake-device-for-media-stream"])
    pg = b.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.add_init_script(INIT); pg.goto("file:///home/claude/octavia/dist/index.html"); pg.wait_for_selector(".stage")
    h = lambda: pg.locator("#keep-awake").locator("xpath=../following-sibling::span").inner_text()
    print("au repos:", pg.evaluate("window.__wake"), "|", h())
    pg.click(".play-btn"); pg.wait_for_timeout(500); print("lecture:", pg.evaluate("window.__wake"), "|", h())
    pg.click("button[aria-label='Arrêter']"); pg.wait_for_timeout(300); print("arrêt:", pg.evaluate("window.__wake"))
    pg.locator(".mic-cta").click(); pg.wait_for_timeout(600); print("micro actif:", pg.evaluate("window.__wake"))
    pg.locator("#keep-awake").uncheck(); pg.wait_for_timeout(200); print("option coupée:", pg.evaluate("window.__wake"), "|", h())
    print("errors:", errs); b.close()
