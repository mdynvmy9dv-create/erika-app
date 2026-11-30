from playwright.sync_api import expect, sync_playwright


def verify_viewer_save(base, oidc, signed_cookie):
    name, value = signed_cookie.split("=", 1)
    with sync_playwright() as playwright:
        browser = playwright.webkit.launch()
        context = browser.new_context(**playwright.devices["iPhone 13"])
        context.add_cookies([{"name": name, "value": value, "url": base,
                              "secure": True, "httpOnly": True, "sameSite": "Strict"}])
        # The GitHub OIDC header is scoped to the selected Vercel deployment.
        context.route(base + "/**", lambda route: route.continue_(
            headers={**route.request.headers, **oidc}))
        page = context.new_page()
        page.add_init_script("""
            window.savedPhotoSizes = [];
            Object.defineProperty(navigator, 'canShare', {value: ({files}) =>
                files.length === 1 && files[0] instanceof File});
            Object.defineProperty(navigator, 'share', {value: async ({files}) => {
                window.savedPhotoSizes.push(files[0].size);
            }});
        """)
        page.goto(base + "/")
        open_photo = page.get_by_role("button", name="Open photo", exact=True).last
        open_photo.scroll_into_view_if_needed()
        thread_scroll = page.get_by_role("region", name="Conversation with Erika")
        position = thread_scroll.evaluate("node => node.scrollTop")
        open_photo.click()
        dialog = page.get_by_role("dialog", name="Photo")
        download = dialog.get_by_role("button", name="Download")
        expect(download).to_be_enabled()
        opened_urls = []
        context.on("page", lambda new_page: opened_urls.append(new_page))
        requests = []
        page.on("request", lambda request: requests.append(request.url))
        download.click()
        expect(dialog).to_be_visible()
        assert not opened_urls
        assert not any("/auth/" in url or "/sign-in" in url or "download=1" in url for url in requests)
        expect(page).to_have_url(base + "/")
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
        print("WebKit verified three file shares, stable viewer routes, and conversation scroll restoration")
