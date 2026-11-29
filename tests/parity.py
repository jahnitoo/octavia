import sys, re
from playwright.sync_api import sync_playwright

ORIG = "file:///mnt/user-data/uploads/957b5553-Octavia__1_.html"
NEW = "file:///home/claude/octavia/dist/index.html"

def snap(page):
    h = page.evaluate("document.getElementById('root').innerHTML")
    return re.sub(r'\s+', ' ', h)

def scenario(page):
    out = []
    page.wait_for_selector(".stage")
    out.append(("initial", snap(page)))
    for name in ["Gamme majeure complète","Chromatique 1 → 5","Arpège de neuvième","Staccato 1-3-5-8-5-3-1","Mon exercice"]:
        page.get_by_role("button", name=re.compile("^"+re.escape(name))).first.click()
        out.append(("ex:"+name, snap(page)))
    page.fill("#custom-pattern", "1 b3 #4 9:2 zz")
    out.append(("custom-error", snap(page)))
    page.fill("#custom-pattern", "1 b3 #4 5:2 1:5")
    page.get_by_role("button", name="Mineur", exact=True).click()
    out.append(("custom-minor", snap(page)))
    page.select_option("#notation", "fr3"); out.append(("fr3", snap(page)))
    page.select_option("#accidental", "flat"); out.append(("flat", snap(page)))
    page.get_by_role("button", name=re.compile("^Soprano")).click(); out.append(("soprano", snap(page)))
    page.get_by_role("button", name="Descendre", exact=True).click(); out.append(("down", snap(page)))
    page.locator(".rkey").nth(3).click(); out.append(("rkey3", snap(page)))
    page.keyboard.press("ArrowRight"); out.append(("arrowR", snap(page)))
    page.keyboard.press(">"); page.keyboard.press(">"); out.append(("faster", snap(page)))
    page.keyboard.press("<"); out.append(("slower", snap(page)))
    page.keyboard.press("l"); out.append(("loop", snap(page)))
    page.select_option("#top", "50"); out.append(("toosmall", snap(page)))
    page.get_by_role("button", name="Orgue", exact=True).click()
    page.locator("#intro").uncheck(); out.append(("organ-nointro", snap(page)))
    out.append(("prefs", page.evaluate("localStorage.getItem('octavia.prefs.v1')")))
    # lecture : on vérifie juste que l'état passe à "playing" puis qu'une note s'allume
    page.keyboard.press("l")
    page.select_option("#top", "81")
    page.click(".play-btn"); page.wait_for_timeout(1500)
    play = page.evaluate("[document.querySelector('.phase').textContent, document.querySelectorAll('.pnote.now').length, document.querySelectorAll('.key.on').length]")
    out.append(("playing", str(play)))
    page.click(".play-btn"); page.wait_for_timeout(300)
    out.append(("paused", page.evaluate("document.querySelector('.phase').textContent")))
    # micro : en file:// sans permission, on doit tomber sur un message d'aide
    page.get_by_role("button", name="Couper le micro").or_(page.get_by_role("button", name="Activer le micro")).last.click()
    page.wait_for_timeout(800)
    out.append(("mic", page.evaluate("(document.querySelector('.mic-help strong')||{}).textContent || (document.querySelector('.tuner')?'tuner':'none')")))
    return out

with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--autoplay-policy=no-user-gesture-required","--use-fake-ui-for-media-stream","--use-fake-device-for-media-stream"])
    res = {}
    for label, url in [("orig", ORIG), ("new", NEW)]:
        ctx = b.new_context(); page = ctx.new_page()
        errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.goto(url)
        res[label] = scenario(page)
        res[label+"_errs"] = errs
        ctx.close()
    b.close()

diff = 0
for (k, a), (_, c) in zip(res["orig"], res["new"]):
    same = a == c
    if not same: diff += 1
    print(("OK  " if same else "DIFF"), k, "" if same else f"\n  orig={a[:300]}\n  new ={c[:300]}")
print("errors orig:", res["orig_errs"], "new:", res["new_errs"])
print("TOTAL DIFFS:", diff)
print({k:v for k,v in res["new"] if k in ("playing","paused","mic","prefs")})
