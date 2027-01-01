import XCTest
import CoreLocation

final class CityShellUITests: XCTestCase {
    func testAutocompleteAndResultsExposeNamedControls() {
        let app = XCUIApplication()
        app.launch()
        let guest = app.buttons["Continue as guest"]
        if guest.waitForExistence(timeout: 3) { guest.tap() }
        let web = app.webViews.firstMatch
        let later = web.buttons["Not now"]
        if later.exists { later.tap() }
        let question = web.textViews["Your question"]
        XCTAssertTrue(question.waitForExistence(timeout: 12))
        question.tap()
        question.typeText("Find playgrounds near 360 Adams St, Brooklyn")
        let address = web.buttons.containing(NSPredicate(format: "label CONTAINS[c] '360 Adams St' AND label CONTAINS[c] 'Brooklyn'")).firstMatch
        guard address.waitForExistence(timeout: 15) else { return XCTFail(web.debugDescription) }
        address.tap()
        XCTAssertTrue((question.value as? String ?? "").contains("11201"))
        web.buttons["Ask"].tap()
        let reply = web.descendants(matching: .any).matching(identifier: "Playgrounds near you").firstMatch
        guard reply.waitForExistence(timeout: 15) else { return XCTFail(web.debugDescription) }
        // WebKit exposes the pressed state as an accessibility switch. The list label has no map-pin number.
        let playground = web.switches["McLaughlin Park Playground"]
        guard playground.waitForExistence(timeout: 12) else { return XCTFail(web.debugDescription) }
        for _ in 0..<5 {
            if playground.isHittable && playground.frame.midY < web.frame.maxY { break }
            web.swipeUp()
        }
        playground.tap()
        XCTAssertEqual(playground.value as? String, "1")
        XCTAssertTrue(web.links["NYC Parks details · B061"].exists)
    }

    // The Simulator runner changes the system category after the composer is on screen.
    func testChatTracksSystemTextSize() throws {
        guard ProcessInfo.processInfo.environment["ASKNOW_QA_DYNAMIC_TYPE"] == "1" else {
            throw XCTSkip("Run with the Simulator Dynamic Type driver.")
        }
        let app = XCUIApplication()
        app.launch()
        let guest = app.buttons["Continue as guest"]
        if guest.waitForExistence(timeout: 3) { guest.tap() }
        let web = app.webViews.firstMatch
        let question = web.textViews["Your question"]
        XCTAssertTrue(question.waitForExistence(timeout: 12))
        let standardHeight = question.frame.height
        print("ASKNOW_READY_FOR_LARGER_SYSTEM_TEXT")
        let grows = NSPredicate { _, _ in question.frame.height >= standardHeight * 2 }
        XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: grows, object: question)], timeout: 15), .completed)
        let ask = web.buttons["Ask"]
        XCTAssertTrue(ask.exists)
        XCTAssertGreaterThanOrEqual(ask.frame.minX, app.frame.minX - 1)
        XCTAssertLessThanOrEqual(ask.frame.maxX, app.frame.maxX + 1)
        print("ASKNOW_READY_FOR_DEFAULT_SYSTEM_TEXT")
        let shrinks = NSPredicate { _, _ in abs(question.frame.height - standardHeight) < 2 }
        XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: shrinks, object: question)], timeout: 15), .completed)
    }

    func testChatIsTheLaunchScreenAndKeepsTheAnswerAcrossSettings() {
        let app = XCUIApplication()
        app.launch()
        let guest = app.buttons["Continue as guest"]
        if guest.waitForExistence(timeout: 3) { guest.tap() }
        let tabs = app.tabBars.firstMatch
        let chat = tabs.buttons["Chat"]
        let info = tabs.buttons["Settings"]
        XCTAssertTrue(chat.waitForExistence(timeout: 12))
        XCTAssertTrue(chat.isSelected)
        XCTAssertEqual(tabs.buttons.count, 3)

        let web = app.webViews.firstMatch
        let question = web.textViews.firstMatch
        XCTAssertTrue(question.waitForExistence(timeout: 12))
        XCTAssertTrue(web.buttons.containing(NSPredicate(format: "label BEGINSWITH 'Browse Your block'")).firstMatch.exists)
        let screenshot = XCTAttachment(screenshot: app.screenshot())
        screenshot.name = "Chat and city tools"
        screenshot.lifetime = .keepAlways
        add(screenshot)

        web.descendants(matching: .any).matching(identifier: "My watchlist").firstMatch.tap()
        web.buttons["Close watchlist"].tap()
        question.tap()
        question.typeText("How warm does my landlord have to keep my apartment in winter?")
        web.buttons["Ask"].tap()
        let result = web.staticTexts.containing(NSPredicate(format: "label CONTAINS '68°F'")).firstMatch
        XCTAssertTrue(result.waitForExistence(timeout: 20))
        XCTAssertTrue(chat.isSelected)

        tabs.buttons["About"].tap()
        XCTAssertTrue(app.staticTexts.containing(NSPredicate(format: "label CONTAINS 'not legal advice'")).firstMatch.exists)
        XCTAssertTrue(app.descendants(matching: .any).matching(identifier: "Donate to BetaNYC").firstMatch.exists)
        info.tap()
        XCTAssertTrue(app.staticTexts["Using AskNowNYC as a guest"].exists)
        XCTAssertFalse(app.descendants(matching: .any).matching(identifier: "Donate to BetaNYC").firstMatch.exists)
        let size = app.switches["Larger chat text"]
        let original = size.value as? String
        size.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap()
        XCTAssertNotEqual(size.value as? String, original)
        chat.tap()
        XCTAssertTrue(result.waitForExistence(timeout: 8))
        XCTAssertLessThanOrEqual(web.buttons["Ask"].frame.maxX, app.frame.maxX + 1)
        info.tap()
        XCTAssertNotEqual(size.value as? String, original)
        size.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap()
        chat.tap()
        XCTAssertTrue(result.exists)
    }
    func testKeyboardSendAnswersInPlace() {
        let app = XCUIApplication()
        app.launch()
        let guest = app.buttons["Continue as guest"]
        if guest.waitForExistence(timeout: 3) { guest.tap() }
        let web = app.webViews.firstMatch
        let question = web.textViews.firstMatch
        XCTAssertTrue(question.waitForExistence(timeout: 12))
        question.tap()
        question.typeText("How warm does my landlord have to keep my apartment in winter?")
        let sendKey = app.keyboards.buttons.matching(NSPredicate(format: "label =[c] 'send' OR label =[c] 'return'")).firstMatch
        XCTAssertTrue(sendKey.waitForExistence(timeout: 5))
        sendKey.tap()
        let result = web.staticTexts.containing(NSPredicate(format: "label CONTAINS '68°F'")).firstMatch
        XCTAssertTrue(result.waitForExistence(timeout: 15), web.debugDescription)
        XCTAssertTrue(app.tabBars.buttons["Chat"].isSelected)
    }

    func testLocationAndSuggestedQuestionInChat() {
        let app = XCUIApplication()
        let device = XCUIDevice.shared
        device.location = XCUILocation(location: CLLocation(latitude: 40.6939, longitude: -73.98921))
        defer { device.location = nil }
        app.launch()
        let guest = app.buttons["Continue as guest"]
        if guest.waitForExistence(timeout: 3) { guest.tap() }
        let web = app.webViews.firstMatch
        let locate = web.buttons["Use my location"]
        XCTAssertTrue(locate.waitForExistence(timeout: 10))
        locate.tap()
        let permission = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Allow Once"]
        if permission.waitForExistence(timeout: 5) { permission.tap() }
        XCTAssertTrue(web.staticTexts["Current location"].firstMatch.waitForExistence(timeout: 22))
        web.buttons["Use suggested question"].tap()
        XCTAssertEqual(web.textViews.firstMatch.value as? String, "Which playgrounds are near me?")
        web.buttons["Ask"].tap()
        XCTAssertTrue(web.descendants(matching: .any).matching(identifier: "Playgrounds near you").firstMatch.waitForExistence(timeout: 10))
        XCTAssertTrue(app.tabBars.buttons["Chat"].isSelected)
    }

    // The optional live test uses a disposable example.invalid account supplied by the runner.
    func testEmailSignupSignoutAndSignin() throws {
        let env = ProcessInfo.processInfo.environment
        guard let email = env["ASKNOW_QA_EMAIL"], email.hasPrefix("asknow-native-"), email.hasSuffix("@example.invalid"),
              let password = env["ASKNOW_QA_PASSWORD"], !password.isEmpty else {
            throw XCTSkip("Supply disposable Firebase QA credentials to run the live account test.")
        }
        let app = XCUIApplication()
        app.launch()
        let guest = app.buttons["Continue as guest"]
        if guest.waitForExistence(timeout: 3) { guest.tap() }
        app.tabBars.buttons["Settings"].tap()
        let open = app.buttons["Sign in or create an account"]
        XCTAssertTrue(open.waitForExistence(timeout: 8))
        open.tap()
        let createMode = app.segmentedControls.buttons["Create account"]
        let visible = NSPredicate(format: "hittable == true")
        XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: visible, object: createMode)], timeout: 8), .completed)
        createMode.tap()
        func enterCredentials() {
            app.textFields["Email address"].tap()
            app.textFields["Email address"].typeText(email)
            app.secureTextFields["Password"].tap()
            let field = app.secureTextFields["Password"]
            for character in password { field.typeText(String(character)) }
        }
        enterCredentials()
        app.buttons["submitAccount"].tap()
        let logout = app.buttons["Sign out"]
        XCTAssertTrue(logout.waitForExistence(timeout: 20))
        logout.tap()
        open.tap()
        enterCredentials()
        app.buttons["submitAccount"].tap()
        XCTAssertTrue(logout.waitForExistence(timeout: 20))
        logout.tap()
    }

    func testRecordResidentWalkthrough() throws {
        guard ProcessInfo.processInfo.environment["ASKNOW_RECORD_DEMO"] == "1" else {
            throw XCTSkip("Run this walkthrough when recording the mobile demo.")
        }
        let app = XCUIApplication()
        XCUIDevice.shared.location = XCUILocation(location: CLLocation(latitude: 40.6939, longitude: -73.98921))
        defer { XCUIDevice.shared.location = nil }
        app.launch()
        let guest = app.buttons["Continue as guest"]
        if guest.waitForExistence(timeout: 3) { guest.tap() }
        let web = app.webViews.firstMatch
        func shot(_ name: String) {
            print("ASKNOW_SHOT " + name)
            let photo = XCTAttachment(screenshot: app.screenshot())
            photo.name = name
            photo.lifetime = .keepAlways
            add(photo)
            Thread.sleep(forTimeInterval: 1.6)
        }
        func scrollChat(_ distance: CGFloat) {
            let start = web.coordinate(withNormalizedOffset: CGVector(dx: 0.88, dy: 0.78))
            let end = web.coordinate(withNormalizedOffset: CGVector(dx: 0.88, dy: 0.78 - distance))
            start.press(forDuration: 0.13, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0.12)
        }
        let later = web.buttons["Not now"]
        if later.exists { later.tap() }
        let accept = web.buttons["Use suggested question"]
        XCTAssertTrue(accept.waitForExistence(timeout: 8))
        shot("home")
        accept.tap()
        shot("question")
        web.buttons["Ask"].tap()
        let heat = web.staticTexts.containing(NSPredicate(format: "label CONTAINS '68°F'")).firstMatch
        XCTAssertTrue(heat.waitForExistence(timeout: 15))
        if heat.frame.midY > app.frame.height * 0.56 { scrollChat(0.26) }
        shot("answer")
        let citation = web.buttons.containing(NSPredicate(format: "label CONTAINS '27-2029'")).firstMatch
        citation.tap()
        let publisher = web.links["Open legal reference"].firstMatch
        XCTAssertTrue(publisher.waitForExistence(timeout: 6))
        for _ in 0..<3 where publisher.frame.minY > app.frame.height * 0.82 { scrollChat(0.31) }
        shot("clause")
        let fresh = web.buttons["New question"].firstMatch
        fresh.tap()
        web.buttons["Use my location"].tap()
        let permission = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Allow Once"]
        if permission.waitForExistence(timeout: 4) { permission.tap() }
        XCTAssertTrue(web.staticTexts["Current location"].firstMatch.waitForExistence(timeout: 20))
        accept.tap()
        shot("nearby")
        web.buttons["Ask"].tap()
        let map = web.images.containing(NSPredicate(format: "label CONTAINS[c] 'Playgrounds map'")).firstMatch
        XCTAssertTrue(map.waitForExistence(timeout: 12))
        for _ in 0..<4 where map.frame.midY > app.frame.height * 0.55 { scrollChat(0.28) }
        shot("map")
        let tabs = app.tabBars.firstMatch
        tabs.buttons["Settings"].tap()
        XCTAssertTrue(tabs.buttons["Settings"].isSelected)
        XCTAssertTrue(app.staticTexts["Using AskNowNYC as a guest"].waitForExistence(timeout: 6))
        let largerText = app.switches["Larger chat text"]
        let toggle = largerText.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5))
        let originalSize = try XCTUnwrap(largerText.value as? String)
        if originalSize == "1" { toggle.tap() }
        defer {
            tabs.buttons["Settings"].tap()
            if largerText.value as? String != originalSize { toggle.tap() }
        }
        shot("settings")
        toggle.tap()
        XCTAssertEqual(largerText.value as? String, "1")
        shot("larger")
        tabs.buttons["Chat"].tap()
        XCTAssertTrue(map.exists)
        let sendButton = web.buttons["Ask"]
        XCTAssertLessThanOrEqual(sendButton.frame.maxX, app.frame.maxX + 1)
        XCTAssertGreaterThanOrEqual(sendButton.frame.minX, app.frame.minX - 1)
        shot("backToChat")
        tabs.buttons["Settings"].tap()
        app.buttons["Sign in or create an account"].tap()
        let continueAsGuest = app.buttons["Continue as guest"]
        XCTAssertTrue(continueAsGuest.waitForExistence(timeout: 6))
        shot("account")
        continueAsGuest.tap()
        tabs.buttons["About"].tap()
        XCTAssertTrue(tabs.buttons["About"].isSelected)
        XCTAssertTrue(app.staticTexts.containing(NSPredicate(format: "label CONTAINS 'not legal advice'")).firstMatch.exists)
        shot("aboutIntro")
        let donate = app.descendants(matching: .any).matching(identifier: "Donate to BetaNYC").firstMatch
        if !donate.isHittable || donate.frame.midY > app.frame.height * 0.67 { app.swipeUp() }
        XCTAssertTrue(donate.isHittable)
        shot("about")
        print("ASKNOW_SHOT end")
    }

}
