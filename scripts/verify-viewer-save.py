from urllib.parse import urlsplit
from pathlib import Path
import os

from playwright.sync_api import expect, sync_playwright
from staging_test_policy import permitted_staging_request


def verify_viewer_save(base, oidc, signed_cookie):
    name, value = signed_cookie.split("=", 1)
    with sync_playwright() as playwright:
        browser = playwright.webkit.launch()
        context = browser.new_context(**playwright.devices["iPhone 13"], service_workers="block")
        context.add_cookies([{"name": name, "value": value, "url": base,
                              "secure": True, "httpOnly": True, "sameSite": "Strict"}])
        unexpected_writes = []

        def isolated_route(route):
            request = route.request
            if permitted_staging_request(base, request.url, request.method):
                route.continue_(headers={**request.headers, **oidc})
                return
            if request.method == "GET" and request.url.startswith("blob:" + base + "/"):
                # This is an already authenticated local image, with no HTTP exchange.
                route.continue_()
                return
            target = urlsplit(request.url)
            if (target.netloc == urlsplit(base).netloc and target.path == "/api/inbox"
                    and request.method == "PATCH"):
                # The viewer can exercise chat without changing the owner's unread state.
                route.fulfill(status=200, json={"row": None})
                return
            if request.method not in ("GET", "HEAD"):
                unexpected_writes.append((request.method, target.path))
            route.abort()

        context.route("**/*", isolated_route)
        preview = context.new_page()
        startup_api = []
        preview.on("request", lambda req: startup_api.append(urlsplit(req.url).path)
                   if urlsplit(req.url).path.startswith("/api/") else None)
        for width, height in ((375, 667), (390, 844), (430, 932)):
            preview.set_viewport_size({"width": width, "height": height})
            response = preview.goto(base + "/", wait_until="networkidle")
            assert response and response.ok
            expect(preview.get_by_role("navigation", name="Applications")).to_be_visible()
            assert preview.evaluate("document.documentElement.scrollWidth === innerWidth")
            if width == 390:
                preview.screenshot(path=str(Path(os.environ["RUNNER_TEMP"]) / "erika-home-screen.png"))
        assert not startup_api, startup_api
        print("Phone preview rendered at three iPhone sizes with zero application API requests.")
        preview.get_by_role("navigation", name="Applications").get_by_role("link", name="Messages").click()
        expect(preview.get_by_role("heading", name="Chats")).to_be_visible()
        preview.get_by_role("navigation", name="Main navigation").get_by_role("link", name="Home").click()
        expect(preview.get_by_role("navigation", name="Applications")).to_be_visible()
        preview.close()
        page = context.new_page()
        page.add_init_script("""
            window.savedPhotoSizes = [];
            Object.defineProperty(navigator, 'canShare', {value: ({files}) =>
                files.length === 1 && files[0] instanceof File});
            Object.defineProperty(navigator, 'share', {value: async ({files}) => {
                window.savedPhotoSizes.push(files[0].size);
            }});
        """)
        page.goto(base + "/threads?chat=erika")
        open_photo = page.get_by_role("button", name="Open photo", exact=True).last
        open_photo.scroll_into_view_if_needed()
        thread_scroll = page.get_by_role("region", name="Conversation with Erika")
        position = thread_scroll.evaluate("node => node.scrollTop")
        thumbnail = open_photo.locator("img").evaluate("""async (image) => {
            await image.decode();
            return [image.naturalWidth, image.naturalHeight];
        }""")
        open_photo.click()
        dialog = page.get_by_role("dialog", name="Photo")
        download = dialog.get_by_role("button", name="Download")
        expect(download).to_be_enabled()
        original = dialog.get_by_alt_text("Full-size photo").evaluate("""async (image) => {
            await image.decode();
            return [image.naturalWidth, image.naturalHeight];
        }""")
        assert all(full >= preview > 0 for full, preview in zip(original, thumbnail))
        print(f"Private original {original[0]}×{original[1]}, chat thumbnail {thumbnail[0]}×{thumbnail[1]}")
        opened_urls = []
        context.on("page", lambda new_page: opened_urls.append(new_page))
        requests = []
        page.on("request", lambda request: requests.append(request.url))
        download.click()
        expect(dialog).to_be_visible()
        assert not opened_urls
        assert not any("/auth/" in url or "/sign-in" in url or "download=1" in url for url in requests)
        expect(page).to_have_url(base + "/threads?chat=erika")
        assert page.evaluate("window.savedPhotoSizes.length") == 1
        assert page.evaluate("window.savedPhotoSizes[0]") > 0
        dialog.get_by_role("button", name="Close photo").click()
        expect(dialog).not_to_be_visible()
        assert abs(thread_scroll.evaluate("node => node.scrollTop") - position) <= 2

        page.goto(base + "/photos")
        gallery_photos = page.get_by_role("button", name="Photo from", exact=False)
        gallery_photos.nth(1).wait_for()
        for index in range(2):
            gallery_photos.nth(index).click()
            expect(download).to_be_enabled()
            download.click()
            expect(dialog).to_be_visible()
            expect(page).to_have_url(base + "/photos")
            dialog.get_by_role("button", name="Close photo").click()
            expect(dialog).not_to_be_visible()
        assert page.evaluate("window.savedPhotoSizes.length") == 2
        assert all(size > 0 for size in page.evaluate("window.savedPhotoSizes"))
        assert not unexpected_writes, "The browser attempted an unexpected write"
        print("WebKit verified three file shares, stable viewer routes, and conversation scroll restoration")
