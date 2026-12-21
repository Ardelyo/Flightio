"""Run with Python Playwright and a local server at the supplied URL."""
import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox'])
    page = browser.new_page(has_touch=True, is_mobile=True)
    page.set_default_timeout(4000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    touch = page.context.new_cdp_session(page)
    page.goto(sys.argv[1])
    for w,h in [(390,844),(568,320)]:
        page.set_viewport_size(dict(width=w,height=h))
        page.evaluate("__game.cfg.start='impact';__game.cfg.cine=false;__game.cfg.seenMotion=true;__game.reset()")
        page.wait_for_function('__game.ac.dead && !warn.disabled')
        page.tap('#brk')
        page.tap('#flapDn')
        page.tap('#thr .track')
        assert page.evaluate('__game.ac.ctl.brake===1 && __game.ac.ctl.flaps===1 && __game.ac.ctl.throttle>.2')
        page.keyboard.press('b')
        assert page.evaluate('__game.ac.ctl.brake===0')
        page.tap('#warn')
        page.wait_for_timeout(450)
        page.screenshot(path=f'/tmp/report{w}.png')
        page.tap('#backDeck')
        page.tap('#flapUp')
        assert page.evaluate('__game.ac.ctl.flaps===0')
        page.select_option('#camera','cabin')
        page.wait_for_timeout(400)
        page.screenshot(path=f'/tmp/deck{w}.png')
    assert not errors,errors
    print('Post-impact cockpit passed')
