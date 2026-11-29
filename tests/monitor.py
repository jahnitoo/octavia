from playwright.sync_api import sync_playwright
INIT = """
window.__dest = [];
const oc = AudioNode.prototype.connect;
AudioNode.prototype.connect = function (d, ...r) {
  if (d instanceof AudioDestinationNode && this instanceof GainNode) window.__dest.push(this);
  return oc.call(this, d, ...r);
};
"""
G = "window.__dest.map(g => g.gain.value.toFixed(2)).join(',')"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--use-fake-ui-for-media-stream","--use-fake-device-for-media-stream"])
    pg = b.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.add_init_script(INIT); pg.goto("file:///home/claude/octavia/dist/index.html"); pg.wait_for_selector(".stage")
    print("curseur vitesse présent:", pg.locator("#speed").count(), "| pastilles:", pg.locator(".speed-pills button").count())
    pg.get_by_role("button", name="Activer le micro").last.click(); pg.wait_for_timeout(600)
    print("micro on, retour off:", pg.evaluate(G))
    pg.locator("#monitor").check(); pg.wait_for_timeout(400); print("retour on:", pg.evaluate(G))
    pg.locator("#monitor-volume").fill("1.2"); pg.wait_for_timeout(400); print("volume 120 %:", pg.evaluate(G))
    pg.get_by_role("button", name="Des haut-parleurs", exact=True).click(); pg.wait_for_timeout(900)
    print("haut-parleurs (micro relancé):", pg.evaluate(G), "| case visible:", pg.locator("#monitor").count())
    pg.get_by_role("button", name="Un casque", exact=True).click(); pg.wait_for_timeout(900)
    print("retour au casque:", pg.evaluate(G))
    print("errors:", errs); b.close()
