import Capacitor
import SwiftUI
import UIKit

private enum CityStyle {
    static let ink = Color(red: 0.055, green: 0.17, blue: 0.13)
    static let paper = Color(red: 0.966, green: 0.967, blue: 0.939)
    static let largeChatKey = "asknow.largerChat"
}

final class CityShell: UITabBarController {
    private let chat = CityChatController()
    private let account = CityAccount()
    private var chatLoadObservation: NSKeyValueObservation?

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard !UserDefaults.standard.bool(forKey: CityAccount.enteredKey), presentedViewController == nil else { return }
        let welcome = UIHostingController(rootView: CityAccountForm(account: account) { [weak self] in
            UserDefaults.standard.set(true, forKey: CityAccount.enteredKey)
            self?.dismiss(animated: true)
        })
        welcome.isModalInPresentation = true
        present(welcome, animated: true)
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        let reader = UIViewController()
        reader.view.backgroundColor = UIColor(CityStyle.paper)
        reader.addChild(chat)
        let content = chat.view!
        content.translatesAutoresizingMaskIntoConstraints = false
        reader.view.addSubview(content)
        let safe = reader.view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            content.topAnchor.constraint(equalTo: safe.topAnchor),
            content.bottomAnchor.constraint(equalTo: safe.bottomAnchor),
            content.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
            content.trailingAnchor.constraint(equalTo: safe.trailingAnchor)
        ])
        chat.didMove(toParent: reader)
        chatLoadObservation = chat.webView?.observe(\.isLoading, options: [.initial, .new]) { [weak self] view, _ in
            if !view.isLoading { self?.applyChatSize() }
        }
        reader.registerForTraitChanges([UITraitPreferredContentSizeCategory.self]) { [weak self] (_: UIViewController, _: UITraitCollection) in
            self?.applyChatSize()
        }

        let about = UIHostingController(rootView: CityAbout())
        let settings = UIHostingController(rootView: CitySettings(account: account) { [weak self] in
            self?.applyChatSize()
        })
        reader.tabBarItem = UITabBarItem(title: "Chat", image: UIImage(systemName: "bubble.left"),
                                         selectedImage: UIImage(systemName: "bubble.left.fill"))
        about.tabBarItem = UITabBarItem(title: "About", image: UIImage(systemName: "info.circle"),
                                        selectedImage: UIImage(systemName: "info.circle.fill"))
        settings.tabBarItem = UITabBarItem(title: "Settings", image: UIImage(systemName: "gearshape"),
                                           selectedImage: UIImage(systemName: "gearshape.fill"))
        view.backgroundColor = UIColor(CityStyle.paper)
        tabBar.tintColor = UIColor(CityStyle.ink)
        overrideUserInterfaceStyle = .light
        viewControllers = [reader, about, settings]
    }

    private func applyChatSize() {
        // Reflow the web content at the iOS body-text scale instead of zooming the viewport.
        let traits = chat.parent?.traitCollection ?? traitCollection
        let scale = UIFontMetrics(forTextStyle: .body).scaledValue(for: 100, compatibleWith: traits)
        let minimum = UserDefaults.standard.bool(forKey: CityStyle.largeChatKey) ? 115 : 0
        let percent = max(Int(scale.rounded()), minimum)
        let fontSize = percent == 100 ? "" : "\(percent)%"
        chat.webView?.evaluateJavaScript("""
            document.documentElement.style.fontSize = '\(fontSize)';
            document.documentElement.toggleAttribute('data-large-chat', \(percent >= 150));
            """)
    }
}

private struct CitySettings: View {
    @ObservedObject var account: CityAccount
    @AppStorage(CityStyle.largeChatKey) private var largerChat = false
    let changeChatSize: () -> Void
    @State private var formOpen = false
    @State private var deleteOpen = false
    @State private var password = ""
    @State private var message = ""
    @State private var deleting = false


    var body: some View {
        NavigationStack {
            List {
                Section {
                    if let email = account.email {
                        Label(email, systemImage: "person.crop.circle")
                        Button("Sign out") {
                            do { try account.signOut() } catch { message = error.localizedDescription }
                        }
                        Button("Delete account", role: .destructive) { deleteOpen = true }
                    } else {
                        Label("Using AskNowNYC as a guest", systemImage: "person.crop.circle")
                        Button("Sign in or create an account") { formOpen = true }
                    }
                    if !message.isEmpty { Text(message) }
                } header: { Text("Account") } footer: {
                    Text("Questions and addresses stay on this device. You choose whether to include an exact address when sharing a result.")
                }
                Section("Chat preferences") {
                    Toggle("Larger chat text", isOn: $largerChat)
                        .accessibilityHint("Sets a minimum chat text size. Chat still follows larger iPhone text settings.")
                        .onChange(of: largerChat) { changeChatSize() }
                }
            }.navigationTitle("Settings")
                .scrollContentBackground(.hidden).background(CityStyle.paper).tint(CityStyle.ink)
        }
        .disabled(deleting)
            .sheet(isPresented: $formOpen) { CityAccountForm(account: account) { formOpen = false } }
            .alert("Delete your AskNowNYC account?", isPresented: $deleteOpen) {
                SecureField("Confirm your password", text: $password)
                Button("Cancel", role: .cancel) { password = "" }
                Button("Delete account", role: .destructive) {
                    let confirmation = password
                    password = ""
                    deleting = true
                    Task { @MainActor in
                        defer { deleting = false }
                        do { try await account.delete(password: confirmation); message = "Account deleted." }
                        catch { message = error.localizedDescription }
                    }
                }
            } message: { Text("This permanently deletes your Firebase sign-in. You can continue using AskNowNYC as a guest.") }
    }
}

private struct CityAbout: View {
    var body: some View {
        NavigationStack {
            List {
                Section {
                    HStack(spacing: 12) {
                        Image("BrandMark").resizable().scaledToFit().frame(width: 44, height: 44).accessibilityHidden(true)
                        Text("AskNowNYC").font(.title.bold()).tracking(-1)
                    }
                    Text("An independent guide to New York City’s public records. Ask a question, explore a map, or follow a citation to its source.")
                }
                Section("Legal information") {
                    Text("AskNowNYC provides general information, not legal advice. It is not an official service of the City of New York or BetaNYC.")
                    Text("Records reflect dated snapshots. Check the current law at the cited source. For advice about your situation, consult a qualified attorney.")
                    Link(destination: URL(string: "https://law.beta.nyc/")!) {
                        Label("Open the NYC Law Reader", systemImage: "text.book.closed")
                    }
                }
                Section("Support BetaNYC") {
                    Text("Several AskNowNYC tools draw on BetaNYC’s civic data work. If they helped you, consider donating to BetaNYC to support its public tools and community programs.")
                    Link(destination: URL(string: "https://www.beta.nyc/donate/")!) {
                        Label("Donate to BetaNYC", systemImage: "heart.fill").fontWeight(.semibold)
                    }.accessibilityHint("Opens BetaNYC’s donation page in your browser")
                    Link("Visit BetaNYC", destination: URL(string: "https://www.beta.nyc/")!)
                }
                Section("Project") {
                    Link(destination: URL(string: "https://github.com/rohanramnarain/AskNowNYC")!) {
                        Label("AskNowNYC on GitHub", systemImage: "chevron.left.forwardslash.chevron.right")
                    }
                }
            }.navigationTitle("About")
                .scrollContentBackground(.hidden).background(CityStyle.paper).tint(CityStyle.ink)
        }
    }
}
