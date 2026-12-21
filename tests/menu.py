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
    for w,h in [(320,568),(568,320),(390,844),(844,390)]:
        page.set_viewport_size(dict(width=w,height=h))
        page.tap('#bMenu')
        t = page.evaluate('__game.ac.t')
        for tab in ['guide','failures','weather','options','flight']:
            page.tap(f'[data-page="{tab}"]')
            assert page.is_visible('#'+tab)
            if tab == 'options':
                box = page.locator('#menu .in').bounding_box()
                for i in range(10):
                    points=[dict(x=w//3,y=box['y']+box['height']*(.9-.08*i))]
                    touch.send('Input.dispatchTouchEvent',dict(type='touchMove' if i else 'touchStart',touchPoints=points))
                touch.send('Input.dispatchTouchEvent',dict(type='touchEnd',touchPoints=[]))
                page.wait_for_timeout(300)
                assert page.evaluate('menu.children[1].scrollHeight<=menu.children[1].clientHeight || menu.children[1].scrollTop>0')
                page.tap('#mToggles button:last-child')
        assert page.evaluate('__game.ac.t') == t
        assert page.evaluate('mStart.lastChild.getBoundingClientRect().bottom<=bar.getBoundingClientRect().top')
        page.tap('#mClose')
        page.wait_for_function(f'__game.ac.t>{t}')
        page.screenshot(path=f'/tmp/flightio-{w}.png')
        print(w,h,'passed')
    page.keyboard.press('m')
    page.wait_for_selector('#menu')
    page.keyboard.press('Escape')
    page.wait_for_selector('#menu',state='hidden')
    page.tap('#bMenu')
    page.tap('#mPlane button:first-child')
    page.tap('#mStart button:nth-child(4)')
    page.tap('#mFly')
    page.wait_for_function("__game.ac.spec.id==='finch' && __game.ac.dead")
    page.tap('#bMenu')
    page.tap('#mStart button:first-child')
    page.tap('#mFly')
    page.wait_for_function('!__game.ac.dead && __game.ac.ctl.brake===1')
    assert not errors,errors
    print('Keyboard, impact and restart passed')
