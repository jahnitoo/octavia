from playwright.sync_api import sync_playwright
# Faux utilisateur : réagit à chaque clic (apparition du point orange) après LAT ms ± 15 ms.
IMAGE = """
window.__sim = (lat) => new MutationObserver((ms) => {
  if (!ms.some(m => [...m.addedNodes].some(n => n.classList && n.classList.contains('beat-dot')))) return;
  const pad = document.querySelector('.tap-pad'); if (!pad) return;
  setTimeout(() => pad.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })), lat + (Math.random() * 30 - 15));
}).observe(document.body, { childList: true, subtree: true });
"""
# Faux micro : un "top" (salve de bruit) LAT ms après chaque clic.
VOICE = """
(() => {
  const ctx = new AudioContext(); const dst = ctx.createMediaStreamDestination();
  const g = ctx.createGain(); g.gain.value = 0;
  const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 220; o.connect(g).connect(dst); o.start();
  navigator.mediaDevices.getUserMedia = async () => { await ctx.resume(); return dst.stream; };
  window.__sim = (lat) => new MutationObserver((ms) => {
    if (!ms.some(m => [...m.addedNodes].some(n => n.classList && n.classList.contains('beat-dot')))) return;
    setTimeout(() => { const t = ctx.currentTime; g.gain.setValueAtTime(0.9, t); g.gain.setValueAtTime(0, t + 0.08); }, lat + (Math.random() * 30 - 15));
  }).observe(document.body, { childList: true, subtree: true });
})();
"""
def run(kind, lat, av=0):
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--autoplay-policy=no-user-gesture-required"])
        pg = b.new_page(viewport={"width":412,"height":800}); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.add_init_script(IMAGE if kind == "image" else VOICE); pg.goto("file:///home/claude/octavia/dist/index.html"); pg.wait_for_selector(".stage")
        pg.evaluate(f"localStorage.setItem('octavia.prefs.v1', JSON.stringify({{avOffsetMs: {av}}}))"); pg.reload(); pg.wait_for_selector(".stage")
        pg.locator(".field-head .small-chip").nth(0 if kind == "image" else 1).click(); pg.wait_for_timeout(800)
        pg.evaluate(f"window.__sim({lat})")
        pg.click(".test-start"); pg.wait_for_selector(".test-body .key-big, .test-body .error", timeout=40000)
        res = pg.locator(".test-body").inner_text().replace("\n", " | ")
        if pg.get_by_role("button", name=re.compile("^Appliquer")).count():
            pg.get_by_role("button", name=re.compile("^Appliquer")).click(); pg.wait_for_timeout(300)
        applied = pg.locator("#av-offset").text_content() if kind == "image" else pg.locator(".field-head strong").text_content()
        b.close(); return res, applied, errs
import re
print("IMAGE, son en retard de 250 ms :", run("image", 250))
print("IMAGE, son en retard de 120 ms :", run("image", 120))
