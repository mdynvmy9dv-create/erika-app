from urllib.parse import urlsplit
from pathlib import Path
import os

from playwright.sync_api import expect, sync_playwright
from staging_test_policy import permitted_staging_request
from mobile_layout_checks import assert_screen_fits, assert_room_sheet_fits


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
        preview.route(base + "/api/photos/**",lambda route:route.fulfill(status=404))
        startup_api = []
        preview.on("request", lambda req: startup_api.append(urlsplit(req.url).path)
                   if urlsplit(req.url).path.startswith("/api/") else None)
        for width, height in ((375, 667), (390, 844), (430, 932)):
            preview.set_viewport_size({"width": width, "height": height})
            response = preview.goto(base + "/", wait_until="networkidle")
            assert response and response.ok
            expect(preview.get_by_role("navigation", name="Applications")).to_be_visible()
            assert_screen_fits(preview)
            if width == 390:
                preview.screenshot(path=str(Path(os.environ["RUNNER_TEMP"]) / "erika-home-screen.png"))
        assert not startup_api, startup_api
        print("Phone preview rendered at three iPhone sizes with zero application API requests.")
        tile=preview.get_by_role("link", name="Messages", exact=True)
        assert preview.locator("nav[aria-label=Applications] a, nav[aria-label=Favorites] a").count() == 8
        assert tile.count() == 1
        bounds=tile.bounding_box()
        preview.mouse.move(bounds["x"]+bounds["width"]/2,bounds["y"]+bounds["height"]/2)
        preview.mouse.down()
        expect(preview.get_by_role("dialog",name="Customize Home")).to_be_visible()
        for width, height in ((390, 844), (430, 932)):
            preview.set_viewport_size({"width": width, "height": height})
            assert_screen_fits(preview)
        preview.mouse.up()
        preview.get_by_role("button", name="Done").click()
        expect(preview.get_by_role("navigation", name="Applications")).to_be_visible()
        preview.get_by_role("link", name="Settings", exact=True).click()
        preview.get_by_role("link", name="Customize Home").click()
        expect(preview.get_by_role("dialog", name="Customize Home")).to_be_visible()
        preview.get_by_role("button", name="Oregon dusk").click()
        preview.get_by_role("button", name="Move Rooms earlier").click()
        preview.get_by_role("button", name="Done").click()
        preview.goto(base + "/", wait_until="networkidle")
        expect(preview.locator("main")).to_have_attribute("data-palette", "dusk")
        expect(preview.get_by_role("navigation", name="Applications").get_by_role("link").first).to_have_text("Rooms")
        preview.get_by_role("link", name="Settings", exact=True).click()
        preview.get_by_role("link", name="Customize Home").click()
        expect(preview.get_by_role("dialog", name="Customize Home")).to_be_visible()
        preview.get_by_role("button", name="Restore defaults").click()
        preview.get_by_role("button", name="Done").click()
        preview.goto(base + "/")
        preview.get_by_role("link", name="Messages", exact=True).click()
        expect(preview.get_by_role("heading", name="Chats")).to_be_visible()
        preview.get_by_role("navigation", name="Main navigation").get_by_role("link", name="Home").click()
        expect(preview.get_by_role("navigation", name="Applications")).to_be_visible()
        print("Preview Vercel toolbar script detected:",preview.locator('script[src*="vercel.live"]').count()>0)
        # Published captures must never contain the owner's Camera history or room details.
        sample_job = None
        sample_room = None
        preview.route(base + "/api/threads/photo?source=camera",
                      lambda route: route.fulfill(json={"photos": [sample_job] if sample_job else []}))

        def sample_camera(route):
            nonlocal sample_job
            assert route.request.method == "POST"
            data = route.request.post_data_json
            assert data["source"] == "camera" and data["approve"] is True and data["thread"] == "mia"
            assert data["message"] == "Sample portrait"
            sample_job = {"id": data["id"], "thread": "mia", "request_text": data["message"], "status": "queued"}
            route.fulfill(status=202, json=sample_job)

        def sample_rooms(route):
            nonlocal sample_room
            if route.request.method == "GET":
                return route.fulfill(json={
                    "places": [{"id": "sample-living-room", "name": "Sample living room",
                                "description": "Windward" * 32},
                               *[{"id": f"sample-place-{i}", "name": "Hillside" * 15}
                                 for i in range(6)]], "room": sample_room,
                })
            data = route.request.post_data_json
            if route.request.method == "POST":
                assert data["place"] == "sample-living-room" and data["participants"] == ["erika"]
                assert data["activity"] == "Sample activity"
                sample_room = {"id": data["id"], "environment_id": data["place"],
                               "participants": data["participants"], "activity": data["activity"]}
            else:
                assert route.request.method == "PATCH" and data["id"] == sample_room["id"]
                sample_room = None
            route.fulfill(json={"room": sample_room})

        preview.route(base + "/api/threads/photo", sample_camera)
        preview.route(base + "/api/rooms", sample_rooms)
        preview.route(base + "/api/admin/world",lambda route:route.fulfill(json={"entries":[]}))
        for name in ("Camera","Rooms","Calendar"):
            preview.get_by_role("navigation", name="Applications").get_by_role("link", name=name, exact=True).click()
            expect(preview.get_by_role("heading", name=name, exact=True)).to_be_visible()
            assert_screen_fits(preview)
            if name == "Rooms":
                expect(preview.get_by_text("No active room",exact=True)).to_be_visible()
                preview.get_by_role("button",name="Start a room").click()
                for width, height in ((390, 844), (430, 932)):
                    preview.set_viewport_size({"width": width, "height": height})
                    assert_room_sheet_fits(preview)
                expect(preview.get_by_role("button", name="Sample living room")).to_have_attribute("aria-pressed","true")
                preview.get_by_label("Activity").fill("Sample activity")
                preview.get_by_role("button", name="Open room").click()
                expect(preview.get_by_role("region", name="Participants").get_by_role("link", name="Erika In this room")).to_be_visible()
            if name == "Camera":
                expect(preview.get_by_role("heading", name="Camera creations")).to_be_visible()
                preview.get_by_label("Character").select_option("mia")
                preview.get_by_label("Describe the photograph").fill("Sample portrait")
                preview.get_by_role("button", name="Generate photo").click()
                expect(preview.get_by_text("Waiting to generate")).to_be_visible()
            if name == "Calendar":
                month=preview.get_by_role("region", name="Month view")
                expect(month).to_be_visible()
                month.get_by_role("button", name="Next month").click()
                expect(month.get_by_role("button",pressed=True)).to_have_count(1)
                preview.get_by_role("button",name="Add event").click()
                event_sheet=preview.get_by_role("dialog",name="New event")
                expect(event_sheet).to_be_visible()
                for width, height in ((390, 844), (430, 932)):
                    preview.set_viewport_size({"width": width, "height": height})
                    assert_screen_fits(preview)
                event_sheet.get_by_role("button",name="Close event editor").click()
                expect(event_sheet).not_to_be_visible()
            expect(preview.locator(".contact-avatar img")).to_have_count(0)
            preview.screenshot(path=str(Path(os.environ["RUNNER_TEMP"]) / ("erika-"+name.lower()+".png")))
            if name == "Rooms":
                preview.get_by_role("button", name="End session").click()
                expect(preview.get_by_role("button", name="Start a room")).to_be_visible()
            preview.get_by_role("link", name="Back to Home Screen").click()
            expect(preview.get_by_role("navigation", name="Applications")).to_be_visible()
        preview.route(base + "/api/messages?type=image",lambda route:route.fulfill(json={"messages":[
            {"id":index,"image":f"/api/photos/sample-library-{index}.webp",
             "created_at":f"2026-11-{25+index//9:02}T18:00:00Z","character":"Erika"} for index in range(36)
        ]}))
        preview.route(base + "/api/threads/photo",lambda route:route.fulfill(json={"photos":[]}))
        preview.route(base + "/api/photos/sample-library-*", lambda route:route.fulfill(path="public/phone-coast.webp",content_type="image/webp"))
        preview.get_by_role("link",name="Photos",exact=True).click()
        expect(preview.locator(".photo-date-grid")).to_have_count(4)
        assert_screen_fits(preview)
        expect(preview.get_by_role("button",name="Photo from Erika").first).to_be_visible()
        preview.screenshot(path=str(Path(os.environ["RUNNER_TEMP"]) / "erika-photos.png"))
        tile=preview.get_by_role("button",name="Photo from Erika").nth(16)
        tile.scroll_into_view_if_needed()
        gallery=preview.locator(".photo-library")
        position=gallery.evaluate("node => node.scrollTop")
        assert position > 0
        tile.click()
        expect(preview.get_by_role("dialog",name="Photo")).to_be_visible()
        expect(preview.locator(".photo-viewer-position")).to_have_text("17 / 36")
        assert_screen_fits(preview)
        preview.get_by_role("button",name="Next photo").click()
        expect(preview.get_by_role("button",name="Previous photo")).to_be_visible()
        preview.get_by_role("button",name="Close photo").click()
        expect(preview.get_by_role("dialog",name="Photo")).not_to_be_visible()
        expect(tile).to_be_focused()
        assert abs(gallery.evaluate("node => node.scrollTop") - position) <= 2
        preview.get_by_role("navigation",name="Main navigation").get_by_role("link",name="Home").click()
        preview.get_by_role("link",name="Contacts",exact=True).click()
        expect(preview.get_by_role("heading",name="Contacts")).to_be_visible()
        expect(preview.locator(".contact-avatar img")).to_have_count(0)
        preview.screenshot(path=str(Path(os.environ["RUNNER_TEMP"]) / "erika-contacts.png"))
        preview.route(base + "/api/history**",lambda route:route.fulfill(json={
            "messages":[{"id":1,"role":"assistant","image":"/api/photos/sample-library-0.webp",
                         "text":"Archive fixture","created_at":"2026-11-28T18:00:00Z"}],"next":None}))
        preview.goto(base + "/history")
        expect(preview.get_by_role("heading",name="Conversation archive")).to_be_visible()
        preview.get_by_role("button",name="Open photo").click()
        expect(preview.get_by_role("dialog",name="Photo")).to_be_visible()
        assert_screen_fits(preview)
        preview.get_by_role("button",name="Close photo").click()
        expect(preview.get_by_role("heading",name="Conversation archive")).to_be_visible()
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
