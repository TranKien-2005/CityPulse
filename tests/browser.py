"""Run against a fresh seeded CityPulse instance. Set CITYPULSE_TEST_URL if needed."""

import os
import re
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


BASE = os.getenv('CITYPULSE_TEST_URL', 'http://127.0.0.1:4173')
TITLE = 'Ngập nước sau mưa tại ngã tư kiểm thử'
DESCRIPTION = 'Nước mưa dâng cao, đường ngập sâu khiến xe máy khó chạy qua ngã tư.'
PHOTO = Path(__file__).resolve().parents[1] / 'web/public/icons/citypulse-192.png'
# Ghim chồng nhau được gom thành cụm có data-count, nên đếm cả ghim lẻ lẫn thành viên trong cụm
PIN_TOTAL = ("[...document.querySelectorAll('.map-area--main .map-pin')].length + [...document.querySelectorAll('.map-area--main .map-cluster')]"
             ".reduce((sum, cluster) => sum + Number(cluster.dataset.count), 0)")


def expect_pins(page, count):
    page.wait_for_function(f'({PIN_TOTAL}) === {count}', timeout=15_000)


def fill_report(page):
    page.get_by_role('button', name='Báo cáo sự cố').click()
    dialog = page.get_by_role('dialog')
    dialog.get_by_label('Tiêu đề').fill(TITLE)
    dialog.get_by_label('Mô tả').fill(DESCRIPTION)
    dialog.get_by_label('Tên đường hoặc địa điểm').fill('Lê Thánh Tôn, TP.HCM')
    dialog.get_by_role('button', name='Dùng GPS').click()
    expect(dialog.get_by_text('chính xác khoảng', exact=False)).to_be_visible()
    dialog.get_by_role('button', name='Gợi ý bằng AI').click()
    expect(dialog.get_by_label('Loại sự cố')).to_have_value('flood')
    return dialog


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(args=['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'])
    errors = []
    resident = browser.new_context(
        viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True,
        device_scale_factor=1, geolocation={'latitude': 10.78, 'longitude': 106.70, 'accuracy': 12},
        permissions=['geolocation'], reduced_motion='reduce',
    )
    staff = browser.new_context(
        viewport={'width': 1440, 'height': 950}, reduced_motion='reduce',
        geolocation={'latitude': 10.78, 'longitude': 106.70, 'accuracy': 12},
        permissions=['geolocation'],
    )
    mobile = resident.new_page()
    desktop = staff.new_page()
    for page in [mobile, desktop]:
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(BASE, wait_until='domcontentloaded')
        expect(page.get_by_role('heading', level=1, name=re.compile('Thấy sự cố'))).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth === innerWidth')
        expect(page.get_by_role('navigation', name='Điều hướng chính')).to_have_count(0)
        # Trang giới thiệu đổi cảnh theo cuộn: bước 2 của hành trình và bán kính 2 km.
        height = page.evaluate('innerHeight')
        journey_top = page.evaluate("document.querySelector('.journey').getBoundingClientRect().top + scrollY")
        page.evaluate(f'window.scrollTo(0, {int(journey_top + height * 1.1)})')
        expect(page.locator('.journey')).to_have_attribute('data-step', '1')
        expect(page.get_by_role('heading', name='Có người nhận việc.')).to_be_visible()
        radius_top = page.evaluate("document.querySelector('.radius').getBoundingClientRect().top + scrollY")
        page.evaluate(f'window.scrollTo(0, {int(radius_top + height * 2.1)})')
        expect(page.locator('.radius')).to_have_attribute('data-step', '2')
        page.get_by_role('link', name='Mở bản đồ').click()
        expect(page).to_have_url(re.compile(r'#ban-do$'))
        expect(page.get_by_text('Kết nối trực tiếp')).to_be_visible(timeout=15_000)
        nav = page.get_by_role('navigation', name='Điều hướng chính')
        expect(nav.get_by_role('link')).to_have_count(3)
        expect(nav.get_by_role('link', name='Giới thiệu')).to_have_count(0)
        page.get_by_role('link', name='Giới thiệu CityPulse').click()
        expect(page).to_have_url(re.compile(r'#gioi-thieu$'))
        expect(page.get_by_role('heading', level=1, name=re.compile('Thấy sự cố'))).to_be_visible()
        page.go_back(wait_until='domcontentloaded')
        expect(page.get_by_text('Kết nối trực tiếp')).to_be_visible(timeout=15_000)
        expect_pins(page, 18)
        assert page.locator('.map-canvas').bounding_box()['height'] > 300
        assert page.evaluate('document.documentElement.scrollWidth === innerWidth')

    desktop.get_by_role('button', name='Chế độ 3D').click()
    expect(desktop.get_by_role('button', name='Chế độ 3D')).to_have_attribute('aria-pressed', 'false')
    desktop.get_by_role('button', name='Chế độ 3D').click()
    desktop.locator('.map-filters').get_by_role('button', name='Ngập nước').click()
    expect_pins(desktop, 4)
    desktop.get_by_role('button', name='Xem Ngập nước đoạn Nguyễn Hữu Cảnh').click()
    expect(desktop.get_by_role('heading', name='Tiến độ xử lý')).to_be_visible()
    expect(desktop.get_by_role('dialog').get_by_role('button', name='Xem trên bản đồ')).to_be_visible()
    desktop.get_by_role('button', name='Tôi cũng gặp').click()
    expect(desktop.get_by_role('button', name='Bạn cũng gặp')).to_have_attribute('aria-pressed', 'true')
    expect(desktop.get_by_role('dialog').get_by_text('15 người cũng gặp')).to_be_visible()
    desktop.keyboard.press('Escape')
    expect(desktop.get_by_role('dialog')).to_have_count(0)
    desktop.get_by_role('button', name='Cảnh báo quanh bạn').click()
    desktop.get_by_role('button', name='Dùng vị trí của tôi').click()
    expect(desktop.get_by_role('button', name='Làm mới GPS')).to_be_visible()
    desktop.get_by_role('dialog').get_by_role('button', name='Đóng', exact=True).click()
    expect(desktop.locator('.watch-chip')).to_contain_text('Vùng theo dõi 1 km')

    draft = fill_report(mobile)
    draft.locator('input[type=file]').last.set_input_files(PHOTO)
    expect(draft.get_by_alt_text('Ảnh hiện trường đã chọn')).to_be_visible()
    draft.get_by_role('button', name='Gửi báo cáo', exact=True).click()
    detail = mobile.get_by_role('dialog')
    expect(detail.get_by_role('heading', name=TITLE)).to_be_visible()
    expect(detail.get_by_alt_text('Ảnh hiện trường của báo cáo')).to_be_visible()
    code = detail.locator('.report-code').inner_text()
    assert re.fullmatch(r'CP-[0-9A-F]{10}', code)
    detail.get_by_role('button', name='Đóng', exact=True).click()
    expect(desktop.locator('.feed').get_by_text(TITLE)).to_be_visible(timeout=10_000)
    expect(desktop.locator('.toast').get_by_text(TITLE, exact=False)).to_be_visible()

    draft = fill_report(mobile)
    expect(draft.get_by_text('Báo cáo có thể trùng')).to_be_visible()
    expect(draft.get_by_text(code, exact=False)).to_be_visible()
    expect(draft.get_by_role('button', name='Gửi báo cáo', exact=True)).to_be_disabled()
    draft.get_by_role('checkbox').check()
    expect(draft.get_by_role('button', name='Gửi báo cáo', exact=True)).to_be_enabled()
    draft.get_by_role('button', name='Hủy', exact=True).click()

    mobile.get_by_role('button', name='Cảnh báo quanh bạn').click()
    alerts = mobile.get_by_role('dialog')
    alerts.get_by_role('button', name='Dùng vị trí của tôi').click()
    alerts.get_by_label('Bán kính theo dõi').select_option('500')
    expect(alerts.get_by_text(TITLE)).to_be_visible()
    alerts.get_by_role('button', name='Đóng', exact=True).click()

    mobile.get_by_role('link', name='Báo cáo', exact=True).click()
    mobile.get_by_role('textbox', name='Tìm theo tên sự cố, địa chỉ hoặc mã').fill(code)
    mobile.get_by_role('button', name=re.compile(TITLE)).click()
    expect(mobile.get_by_role('dialog').get_by_text('Chờ tiếp nhận').first).to_be_visible()

    desktop.get_by_role('link', name='Vận hành').click()
    desktop.get_by_role('button', name='Điền tài khoản dùng thử').click()
    desktop.get_by_role('button', name='Đăng nhập', exact=True).click()
    desktop.get_by_role('textbox', name='Tìm theo tên sự cố, địa chỉ hoặc mã').fill(code)
    desktop.get_by_role('button', name=re.compile(TITLE)).click()
    desktop.get_by_label('Ghi chú công khai').fill('Đội vận hành đã tiếp nhận và đi kiểm tra.')
    desktop.get_by_role('button', name='Lưu tiến độ').click()
    expect(mobile.get_by_role('dialog').get_by_text('Đội vận hành đã tiếp nhận và đi kiểm tra.')).to_be_visible(timeout=10_000)

    desktop.get_by_label('Ghi chú công khai').fill('Đã thông thoát nước và kiểm tra hiện trường.')
    desktop.get_by_role('button', name='Lưu tiến độ').click()
    expect(mobile.get_by_role('dialog').get_by_text('Đã thông thoát nước và kiểm tra hiện trường.')).to_be_visible(timeout=10_000)
    mobile.get_by_role('dialog').get_by_role('button', name='Đóng', exact=True).click()
    mobile.get_by_role('button', name=re.compile('Cảnh báo quanh bạn')).click()
    expect(mobile.get_by_role('dialog').get_by_text(TITLE)).to_have_count(0)
    mobile.get_by_role('dialog').get_by_role('button', name='Đóng', exact=True).click()

    mobile.get_by_role('button', name='Báo cáo sự cố').click()
    picker = mobile.get_by_role('dialog')
    picker.get_by_role('button', name='Ghim trên bản đồ').click()
    picker.get_by_role('button', name='Dùng tâm bản đồ').click()
    expect(picker.locator('.coordinate-confirm')).to_have_text(re.compile(r'10\.78000°'))
    picker.get_by_role('button', name='Hủy', exact=True).click()

    desktop.keyboard.press('Escape')
    expect(desktop.get_by_role('dialog')).to_have_count(0)
    desktop.get_by_role('textbox', name='Tìm theo tên sự cố, địa chỉ hoặc mã').fill('')
    expect(desktop.locator('.board-column.is-submitted .board-late-count')).to_be_visible()
    desktop.get_by_role('button', name='Đổi trạng thái CP-0016').click()
    move = desktop.get_by_role('dialog')
    expect(move.get_by_role('heading', name='Chuyển sang đang xử lý')).to_be_visible()
    move.get_by_label('Ghi chú công khai').fill('Đã giao đội vệ sinh môi trường thu gom.')
    move.get_by_role('button', name='Xác nhận chuyển').click()
    expect(desktop.locator('.board-column.is-in_progress').get_by_text('Rác tồn đọng cạnh chợ Bến Thành')).to_be_visible(timeout=10_000)

    assert mobile.evaluate('navigator.serviceWorker.ready.then(registration => Boolean(registration.active))')
    manifest = mobile.request.get(f'{BASE}/manifest.webmanifest').json()
    assert manifest['display'] == 'standalone' and len(manifest['icons']) == 2
    assert manifest['start_url'] == '/#ban-do'
    resident.set_offline(True)
    mobile.goto(f'{BASE}/#bao-cao', wait_until='domcontentloaded')
    mobile.reload(wait_until='domcontentloaded')
    expect(mobile.get_by_role('heading', name='Tra cứu báo cáo', exact=True)).to_be_visible()
    assert not errors, errors
    print('Browser QA passed: 1440 px + 390 px, landing and app routes, map + clusters, GPS, upload, duplicates, +1, alerts radius, staff board, SSE and offline shell.')
    browser.close()
