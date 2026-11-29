from playwright.sync_api import sync_playwright
INIT = """
window.__ctxs = []; window.__starts = []; window.__ui = [];
const AC = window.AudioContext;
window.AudioContext = class extends AC { constructor(...a) { super(...a); window.__ctxs.push(this); } };
const os = OscillatorNode.prototype.start;
OscillatorNode.prototype.start = function (t) { if (this.context === window.__ctxs[0]) window.__starts.push(t); return os.call(this, t); };
let last = null;
const poll = () => { const el = document.querySelector('.pnote.now'); const k = el ? [...el.parentNode.children].indexOf(el) : null;
  if (k !== null && k !== last && window.__ctxs[0]) window.__ui.push([k, window.__ctxs[0].currentTime]); last = k; requestAnimationFrame(poll); };
requestAnimationFrame(poll);
"""
def measure(offset):
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--autoplay-policy=no-user-gesture-required"])
        pg = b.new_page(); pg.add_init_script(INIT); pg.goto("file:///home/claude/octavia/dist/index.html"); pg.wait_for_selector(".stage")
        pg.evaluate(f"localStorage.setItem('octavia.prefs.v1', JSON.stringify({{avOffsetMs: {offset}, introChord: false}}))"); pg.reload(); pg.wait_for_selector(".stage")
        pg.click(".play-btn"); pg.wait_for_timeout(3000)
        starts = sorted(set(round(x, 4) for x in pg.evaluate("window.__starts")))  # une attaque par note (plusieurs partiels)
        ui = pg.evaluate("window.__ui")
        diffs = [round((u[1] - starts[u[0]]) * 1000) for u in ui[:6] if u[0] < len(starts)]
        b.close()
        return diffs
for off in (0, 300, -300):
    print(f"synchro {off:+} ms -> affichage - son (ms) :", measure(off))
