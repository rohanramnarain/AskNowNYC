import FirebaseAuth
import FirebaseCore
import SwiftUI

@MainActor
final class CityAccount: ObservableObject {
    static let enteredKey = "asknow.hasEntered"
    private static let signedKey = "asknow.hasAccountSession"
    @Published private(set) var email: String?
    private var listener: AuthStateDidChangeListenerHandle?

    init() {
        if UserDefaults.standard.bool(forKey: Self.signedKey) { connect() }
    }

    private func connect() {
        guard listener == nil else { return }
        if FirebaseApp.app() == nil { FirebaseApp.configure() }
        let auth = Auth.auth()
        email = auth.currentUser?.email
        listener = auth.addStateDidChangeListener { [weak self] _, user in
            self?.email = user?.email
            UserDefaults.standard.set(user != nil, forKey: CityAccount.signedKey)
        }
    }

    func authenticate(_ address: String, password: String, create: Bool) async throws {
        connect()
        let result: AuthDataResult
        if create {
            result = try await Auth.auth().createUser(withEmail: address, password: password)
        } else {
            result = try await Auth.auth().signIn(withEmail: address, password: password)
        }
        email = result.user.email
        UserDefaults.standard.set(true, forKey: Self.signedKey)
    }

    func reset(_ address: String) async throws {
        connect()
        try await Auth.auth().sendPasswordReset(withEmail: address)
    }

    func signOut() throws {
        try Auth.auth().signOut()
        email = nil
        UserDefaults.standard.set(false, forKey: Self.signedKey)
    }

    func delete(password: String) async throws {
        guard let user = Auth.auth().currentUser, let email = user.email else { throw URLError(.userAuthenticationRequired) }
        let credential = EmailAuthProvider.credential(withEmail: email, password: password)
        _ = try await user.reauthenticate(with: credential)
        try await user.delete()
        self.email = nil
        UserDefaults.standard.set(false, forKey: Self.signedKey)
    }
}

struct CityAccountForm: View {
    enum Mode: String, CaseIterable { case signIn = "Sign in", register = "Create account" }
    @ObservedObject var account: CityAccount
    let finish: () -> Void
    @State private var mode = Mode.signIn
    @State private var email = ""
    @State private var password = ""
    @State private var busy = false
    @State private var message = ""

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Picker("Account action", selection: $mode) {
                        ForEach(Mode.allCases, id: \.self) { Text($0.rawValue).tag($0) }
                    }.pickerStyle(.segmented)
                    TextField("Email address", text: $email).textContentType(.emailAddress)
                        .keyboardType(.emailAddress).textInputAutocapitalization(.never).autocorrectionDisabled()
                    SecureField("Password", text: $password).textContentType(mode == .register ? .newPassword : .password)
                        .textInputAutocapitalization(.never).autocorrectionDisabled().submitLabel(.done)
                    Button(mode.rawValue) {
                        run {
                            try await account.authenticate(email.trimmingCharacters(in: .whitespacesAndNewlines), password: password, create: mode == .register)
                            password = ""
                            finish()
                        }
                    }.accessibilityIdentifier("submitAccount").disabled(email.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || password.isEmpty || (mode == .register && password.count < 6))
                    if mode == .register && !password.isEmpty && password.count < 6 { Text("Use at least six characters.").font(.footnote) }
                    if mode == .signIn {
                        Button("Reset password") {
                            run {
                                try await account.reset(email.trimmingCharacters(in: .whitespacesAndNewlines))
                                message = "Check your inbox for password reset instructions."
                            }
                        }.disabled(email.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    }
                }
                if busy { ProgressView() }
                if !message.isEmpty { Text(message) }
                Section {
                    Button("Continue as guest", action: finish)
                } footer: { Text("All city lookups are available as a guest. Questions and locations stay on your iPhone.") }
            }.disabled(busy).navigationTitle("AskNowNYC")
                .onChange(of: mode) { _, _ in message = "" }
        }
    }
    private func run(_ action: @escaping () async throws -> Void) {
        guard !busy else { return }
        busy = true
        message = ""
        Task { @MainActor in
            defer { busy = false }
            do { try await action() } catch { message = error.localizedDescription }
        }
    }
}
