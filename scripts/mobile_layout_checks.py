from playwright.sync_api import expect


def assert_screen_fits(page):
    dimensions = page.evaluate("""() => {
        const nodes = [document.documentElement, document.body, ...document.querySelectorAll('main, main .chat-scroll, dialog[open], .calendar-editor, [data-sheet-scroll]')];
        return nodes.filter(node => node.clientWidth > 0).map(node => [node.nodeName, node.scrollWidth, node.clientWidth]);
    }""")
    assert all(actual == expected for _, actual, expected in dimensions), dimensions


def assert_room_sheet_fits(page):
    sheet = page.get_by_role("dialog", name="New room")
    strip = sheet.get_by_role("group", name="Choose a place")
    expect(sheet).to_be_visible()
    assert_screen_fits(page)
    dimensions = sheet.evaluate("""node => [node, ...node.querySelectorAll('form, header, .room-sheet-fields, fieldset, .room-activity-label, input, footer')]
        .map(item => [item.nodeName, item.scrollWidth, item.clientWidth])""")
    assert all(actual == expected for _, actual, expected in dimensions), dimensions
    controls = [sheet.get_by_role("heading", name="New room"), sheet.get_by_text("Participants", exact=True),
                sheet.get_by_label("Activity"), sheet.get_by_role("button", name="Close room setup"),
                sheet.get_by_role("button", name="Open room")]
    x_positions = [control.bounding_box()["x"] for control in controls]
    scrolled = strip.evaluate("node => { node.scrollLeft = node.scrollWidth; return node.scrollLeft; }")
    assert scrolled > 0, "Fixture places should extend past the visible strip"
    assert sheet.evaluate("node => node.scrollLeft") == 0
    for control, initial_x in zip(controls, x_positions):
        bounds = control.bounding_box()
        assert abs(bounds["x"] - initial_x) <= 1, bounds
        assert bounds["x"] >= 0 and bounds["x"] + bounds["width"] <= page.viewport_size["width"] + 1, bounds
    sheet_bounds=sheet.bounding_box()
    for control in [controls[0], controls[3], controls[4]]:
        bounds=control.bounding_box()
        assert bounds["y"] >= sheet_bounds["y"] and bounds["y"] + bounds["height"] <= sheet_bounds["y"] + sheet_bounds["height"] + 1, bounds
    strip.evaluate("node => node.scrollLeft = 0")
