# Dev helper: README screenshots of the running app (python3 scripts/shoot.py). Needs Playwright + Chrome.
import json, sys
from playwright.sync_api import sync_playwright

BASE = 'http://localhost:3210'
study = json.load(open('data/study.json'))
thin = [r for r in study['rows'] if r['symbol'] == (sys.argv[1] if len(sys.argv) > 1 else 'ME')][0]
SIG = '4nwf32nhienVnNJ8jamFSjqmtJSaGVBa5YxC7QjMYn9LLincrvyrWej5Bs9FtGgBZUAiJARsGmNbQWin6sXBMFMG'

with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', headless=True)
    pg = b.new_page(viewport={'width': 1280, 'height': 900}, device_scale_factor=1)
    pg.goto(BASE); pg.wait_for_timeout(800)
    pg.fill('#mint', thin['mint']); pg.fill('#amount', '10000')
    pg.click('#go'); pg.wait_for_selector('#offer-out .trio', timeout=90000); pg.wait_for_timeout(800)
    pg.screenshot(path='screenshots/1-offer-check.png', full_page=True)
    pg.click('.tabs button[data-tab=receipt]')
    pg.fill('#sig', SIG); pg.click('#receipt-form button[type=submit]')
    pg.wait_for_selector('#receipt-out .trio', timeout=90000); pg.wait_for_timeout(800)
    pg.screenshot(path='screenshots/2-payment-receipt.png', full_page=False)
    pg.click('#plan'); pg.wait_for_selector('#offer-out .trio', timeout=90000)
    pg.click('#dr-go'); pg.wait_for_selector('#dr-out .kv', timeout=90000); pg.wait_for_timeout(600)
    pg.screenshot(path='screenshots/3-exit-plan-and-dry-run.png', full_page=True)
    pg.locator('#exec').screenshot(path='screenshots/3b-dry-run-detail.png')
    pg.click('.tabs button[data-tab=study]'); pg.wait_for_selector('#study-out table', timeout=30000); pg.wait_for_timeout(600)
    pg.screenshot(path='screenshots/4-study-60-tokens.png', full_page=True)
    b.close()
print('shots done')
