<!-- prettier-ignore-start -->
<p align="center">
  <a href="https://craftlogin.com">
    <img src="public/craftlogin-title-2x.png" alt="CraftLogin" width="520">
  </a>
</p>

<p align="center">
  <strong>Sign in with Minecraft.</strong><br>
  An open-source OAuth 2.0 and OpenID Connect provider for Minecraft: Java Edition accounts.
</p>

<p align="center">
  <a href="https://github.com/danielsebesta/craftlogin/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/danielsebesta/craftlogin/ci.yml?branch=main&style=flat-square&label=CI&logo=githubactions&logoColor=white"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/github/license/danielsebesta/craftlogin?style=flat-square&color=blue"></a>
  <a href="docs/integrations/oidc.md"><img alt="OpenID Connect" src="https://img.shields.io/badge/OpenID_Connect-provider-F78C40?style=flat-square&logo=openid&logoColor=white"></a>
  <a href="openapi.yaml"><img alt="OpenAPI 3.1" src="https://img.shields.io/badge/OpenAPI-3.1-6BA539?style=flat-square&logo=openapiinitiative&logoColor=white"></a>
  <a href=".nvmrc"><img alt="Node.js 24" src="https://img.shields.io/badge/Node.js-24_LTS-339933?style=flat-square&logo=nodedotjs&logoColor=white"></a>
  <a href="tsconfig.json"><img alt="TypeScript strict" src="https://img.shields.io/badge/TypeScript-strict-3178C6?style=flat-square&logo=typescript&logoColor=white"></a>
  <img alt="Status: work in progress" src="https://img.shields.io/badge/status-work_in_progress-orange?style=flat-square">
</p>

<p align="center">
  <a href="https://craftlogin.com"><b>Website</b></a> ·
  <a href="docs/integrations/oidc.md"><b>Integration guide</b></a> ·
  <a href="openapi.yaml"><b>API reference</b></a> ·
  <a href="docs/self-hosting.md"><b>Self-hosting</b></a>
</p>

> [!WARNING]
> Work in progress — not ready for production use. APIs, configuration, migrations and security
> behavior may change without notice.
<!-- prettier-ignore-end -->

## ✨ Why CraftLogin

- 🎮 **Minecraft is the account.** Players sign in with the Minecraft account they already own. Your
  app receives the canonical UUID and current username: no email, no password, nothing to leak.
- 🔐 **Plain, standard OIDC.** Use any maintained OpenID Connect library. Discovery, Authorization
  Code + PKCE S256, refresh tokens, introspection, PAR, DPoP and RP-initiated logout are built on
  [`oidc-provider`](https://github.com/panva/node-oidc-provider).
- ⚛️ **Race-safe by design.** Codes, grants and refresh tokens are consumed atomically, so
  concurrent redemption always has exactly one winner.
- 🧑‍💻 **Open to every developer.** Sign in to the Developer Console with your Minecraft account and
  create applications right away: public or confidential clients, exact redirect URIs, icons and
  secret rotation. No approval needed.
- 🖼️ **Player API and avatars.** Resolve players and render skins, faces, busts and capes from
  signed Mojang textures.
- 🐳 **Easy to self-host.** One distroless container next to PostgreSQL and Redis.

## 🧭 How it works

```mermaid
sequenceDiagram
    autonumber
    participant App as Your app
    participant CL as CraftLogin
    participant P as Player
    App->>CL: Authorization request (PKCE S256 + state)
    CL->>P: "Join ABCDEFGH.craftlogin.com"
    P->>CL: Joins with Minecraft (Mojang authenticates the account)
    CL->>P: Confirmation code, shown only in-game
    P->>CL: Confirms the identity in the browser
    CL->>App: Authorization code → ID token (sub = Minecraft UUID)
```

Every method ends on the same confirmation screen. The player must explicitly confirm or reject the
verified identity, and nothing completes silently.

| Method             | How the player proves ownership                                        | `acr`                                   |
| ------------------ | ---------------------------------------------------------------------- | --------------------------------------- |
| 🟩 Ghost server    | Joins `<code>.craftlogin.com`, or types the code in the public lobby   | `urn:craftlogin:minecraft-online-mode`  |
| 🎨 Skin marker     | Uploads a temporarily marked copy of their skin (each app must opt in) | `urn:craftlogin:minecraft-profile-skin` |
| 🪟 Microsoft OAuth | One-shot `XboxLive.signin`, with Java Edition ownership checked        | `urn:craftlogin:microsoft-oauth`        |

## 🚀 Integrate in minutes

Any player can register an application. Sign in to the
[Developer Console](https://craftlogin.com/developers) by joining the server or with Microsoft,
create the application, then point your OIDC library at the issuer:

```text
Issuer      https://craftlogin.com
Discovery   https://craftlogin.com/.well-known/openid-configuration
Scopes      openid profile   (+ offline_access and prompt=consent for refresh tokens)
```

```jsonc
// UserInfo
{
  "sub": "069a79f4-44e9-4726-a5be-fca90e38aaf5", // canonical Minecraft UUID: your stable key
  "preferred_username": "Notch", // display only, it can change
  "picture": "https://craftlogin.com/avatar/069a79f4-44e9-4726-a5be-fca90e38aaf5",
}
```

The signed ID token carries the same `sub` and tells you how the player was verified in `acr` and
`amr`. A developer can own up to 25 applications. Verification is an optional review by an
administrator: it adds a badge on the sign-in page and never grants access.

The [integration guide](docs/integrations/oidc.md) covers client types, token validation and logout.
Running instances also serve a machine-readable contract at `/llms.txt`.

## 🐳 Self-host

```sh
cp .env.example .env        # fill in the required values
docker compose up --build -d
```

You need a public HTTPS origin, wildcard DNS for the verification subdomains and TCP port 25565. See
[self-hosting](docs/self-hosting.md) for secrets, proxies, capacity and upgrade notes.

## 📚 Documentation

| Guide                                          | What's inside                                        |
| ---------------------------------------------- | ---------------------------------------------------- |
| [Integration guide](docs/integrations/oidc.md) | Connecting your app with OpenID Connect              |
| [API reference](openapi.yaml)                  | OpenAPI 3.1, generated from the route schemas        |
| [Self-hosting](docs/self-hosting.md)           | Deployment, proxies, capacity and upgrade notes      |
| [Development](docs/development.md)             | Local setup, HTTPS, Developer Console, quality gates |
| [Security policy](SECURITY.md)                 | Reporting vulnerabilities privately                  |
| [Security runbook](docs/security-runbook.md)   | Key rotation and incident handling                   |

## 🤝 Contributing

Issues and pull requests are welcome. Start with the [development guide](docs/development.md) and
the contributor rules in [AGENTS.md](AGENTS.md), and run `npm run check` before you open a PR.
Please report vulnerabilities privately, as described in [SECURITY.md](SECURITY.md).

## 🛡️ Privacy and acceptable use

CraftLogin stores a player's Minecraft UUID, current username, first/last verification times and the
applications they connected. Players who use the Developer Console also get a developer record.
Microsoft, Xbox and Minecraft tokens never leave request memory. Details are at `/privacy` on a
running instance.

CraftLogin may not be used to impersonate Mojang or Microsoft, imply their approval, bypass
authentication or license checks, phish users, distribute malware, facilitate gambling, or support
unlawful or deceptive services. Integrators are responsible for their own disclosures and for
compliance with the Minecraft EULA and
[Usage Guidelines](https://www.minecraft.net/usage-guidelines).

## 📄 License

[MIT](LICENSE) © Daniel Šebesta. The web interface bundles the Geist typefaces (SIL OFL 1.1),
CraftLogin Sans and CraftLogin Mono, which are modified versions of the Pixeloid typefaces (SIL OFL
1.1), and Pixelarticons (MIT); see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

---

<p align="center">
  <sub>
    <b>Not an official Minecraft service. Not approved by or associated with Mojang or Microsoft.</b><br>
    Independently developed by Daniel Šebesta · <a href="mailto:contact@craftlogin.com">contact@craftlogin.com</a>
  </sub>
</p>
