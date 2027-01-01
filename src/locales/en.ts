export const english = {
  account: {
    accessEndsLabel: 'Access ends',
    activeSignIns: (count: number): string => `${count.toString()} active sign-ins`,
    connectedEmpty: 'No application is connected. Applications you sign in to appear here.',
    connectedHeading: 'Connected applications',
    connectedLead:
      'These applications can use your Minecraft identity. Disconnecting one ends its access at once.',
    connectedSinceLabel: 'Connected',
    deleteAction: 'Delete my account',
    deleteHeading: 'Delete account',
    deleteLead: 'Removes your account and disconnects every application.',
    deletePage: {
      cancelAction: 'Cancel',
      confirmAction: 'Delete my account',
      consequences: {
        applications: 'Every connected application is disconnected.',
        appsDeleted: (count: number): string =>
          count === 1
            ? '1 application will be deleted.'
            : `${count.toString()} applications will be deleted.`,
        appsKept: (count: number): string =>
          count === 1
            ? '1 verified application will keep running.'
            : `${count.toString()} verified applications will keep running.`,
        developer:
          'Applications you created are deleted. Verified ones keep running without an owner.',
        record:
          'You can sign in with the same Minecraft account later, but that creates a new record and brings none of this back.',
        retained: {
          administrator:
            'This CraftLogin needs an administrator, so your administrator access and the applications you created stay.',
          blocked:
            'An administrator blocked this account. The block and the applications you created stay.',
        },
      },
      heading: 'Delete your account?',
      lead: 'This happens at once and cannot be undone.',
      title: 'Delete your account',
    },
    deleted: {
      heading: 'Your account was deleted.',
      lead: 'Every connected application was disconnected, and this browser is signed out.',
      title: 'Account deleted',
    },
    deletionFailed: {
      heading: 'Your account could not be deleted.',
      lead: 'Something went wrong on our side. Please try again in a moment.',
      retryAction: 'Try again',
      title: 'Account not deleted',
    },
    heading: 'Your account',
    lead: 'Your Minecraft identity and the applications that use it.',
    notices: {
      revoked: 'The application was disconnected.',
      stale: 'That form was out of date, so nothing was changed. Please try again.',
    },
    permissions: {
      offlineAccess: 'Stays connected after you sign out',
      openid: 'Minecraft UUID',
      profile: 'Username and avatar',
    },
    revokeAction: 'Disconnect',
    signIn: {
      action: 'Sign in with Minecraft',
      failed: 'You are not signed in. The sign-in was cancelled or did not finish.',
      heading: 'Sign in to your account',
      hint: 'Join a Minecraft server or sign in with Microsoft. Changing your skin is not enough to open this page.',
      lead: 'See which applications use your Minecraft identity, disconnect them, or delete your account.',
      title: 'CraftLogin account',
    },
    signOutAction: 'Sign out',
    signOutFailed: {
      heading: 'Your account was deleted, but signing out did not finish.',
      lead: 'This browser or another one may still be signed in. Wait a moment, then finish signing out.',
      retryAction: 'Finish signing out',
      title: 'Sign-out not finished',
    },
    signedInSinceLabel: 'Signed in since',
    title: 'Your account',
    uuidLabel: 'Minecraft UUID',
    verifiedBadge: 'Verified by CraftLogin',
  },
  authorizationError: {
    codeLabel: 'Error code',
    footer: 'No account information was shared.',
    heading: 'This sign-in request cannot continue.',
    message: 'Return to the app that sent you here and start sign-in again.',
    title: 'Sign-in request failed',
  },
  errorPage: {
    forbidden: 'You cannot do this.',
    internal: {
      heading: 'Something went wrong.',
      lead: 'The problem is on our side. Please try again in a moment.',
    },
    notFound: {
      heading: 'This page does not exist.',
      lead: 'Check the address for a typing mistake.',
    },
    rateLimited: {
      heading: 'Too many requests.',
      hour: 'Try again in about an hour.',
      minute: 'Wait about a minute, then try again.',
      minutes: (count: number): string => `Try again in about ${count.toString()} minutes.`,
    },
    rejected: 'This did not work.',
    wayBack: {
      account: 'Back to your account',
      console: 'Back to the console',
    },
  },
  common: {
    contactAddress: 'contact@craftlogin.com',
    copyButton: {
      copied: 'Copied',
      copy: 'Copy',
      failed: 'Failed',
      failedMessage: 'Copying was blocked. The text is selected, so you can copy it yourself.',
    },
    legalDisclaimer: [
      'NOT AN OFFICIAL MINECRAFT SERVICE.',
      'NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.',
    ],
    footerLinks: [
      { href: '/privacy', label: 'Privacy' },
      { href: '/terms', label: 'Terms' },
      { href: 'https://github.com/danielsebesta/craftlogin', label: 'GitHub' },
    ],
    footerLinksLabel: 'Footer',
    homeAction: 'Back to CraftLogin',
    menuLabel: 'Menu',
    skipToContent: 'Skip to main content',
  },
  api: {
    documentation: {
      description: 'OAuth 2.0 and OpenID Connect identity for Minecraft Java Edition accounts.',
      operations: {
        appRegistration: {
          description:
            'Register an OAuth client owned by the authenticated developer. A developer can own up to 25 clients. Confidential client secrets are returned once and stored only as an Argon2id hash.',
          summary: 'Register an OAuth client',
        },
        appDelete: { summary: 'Delete an owned OAuth client' },
        appIcon: {
          description:
            'Return the application icon as a 64x64 PNG. Icons are uploaded by the client owner in the Developer Console and are used on the sign-in screen.',
          summary: 'Get an application icon',
        },
        appList: { summary: 'List your OAuth clients' },
        avatarBack: {
          description:
            'Render a flat back view of the full player, including the worn cape when the account has one.',
          summary: 'Render a Minecraft back view',
        },
        avatarBody: {
          description: 'Render a flat front view of the full player from its current signed skin.',
          summary: 'Render a Minecraft body',
        },
        avatarBust: {
          description: 'Render a flat front view of the head, torso, and arms.',
          summary: 'Render a Minecraft bust',
        },
        avatarCape: {
          description:
            "Return the account's current cape texture from Mojang or modloaders (OptiFine, LabyMod, MinecraftCapes, 5zig, SkinMC).",
          summary: 'Get a Minecraft cape',
        },
        avatarCapes: {
          description:
            'List available capes across supported providers (Mojang, OptiFine, LabyMod, MinecraftCapes, 5zig, SkinMC).',
          summary: 'List available Minecraft capes',
        },
        avatarDuo: {
          description:
            'Render the flat front and back views of the full player side by side in one image, including the worn cape when the account has one.',
          summary: 'Render a Minecraft front and back pair',
        },
        avatarElytra: {
          description:
            'Return the elytra wing texture, matching the worn cape texture across supported providers.',
          summary: 'Get a Minecraft elytra texture',
        },
        avatarFace: {
          description:
            'Render the front eight-by-eight face with its transparent Minecraft head overlay.',
          summary: 'Render a Minecraft face',
        },
        avatarProcessedSkin: {
          description:
            'Return the normalized 64x64 skin: legacy layouts converted, base layers opaque, fully-opaque overlays cleared.',
          summary: 'Get a normalized Minecraft skin',
        },
        avatarSide: {
          description: 'Render a flat left-side profile of the full player.',
          summary: 'Render a Minecraft side profile',
        },
        avatarWings: {
          description:
            'Render a flat back view of the full player with deployed elytra wings, drawn from the wing region of the worn cape texture.',
          summary: 'Render Minecraft elytra wings',
        },
        avatarSkin: {
          description: 'Return the current signed skin for a Minecraft player or texture hash.',
          summary: 'Get a Minecraft skin',
        },
        authorize: {
          description: 'Begin or resume an OAuth 2.0 authorization-code flow.',
          summary: 'Authorize',
        },
        abortInteraction: {
          description:
            'Deny the pending request and return a standard access_denied error to the client.',
          summary: 'Deny Minecraft verification',
        },
        completeInteraction: {
          description:
            'Claim a verified Minecraft identity and resume the OIDC authorization flow.',
          summary: 'Complete Minecraft verification',
        },
        currentUser: {
          description:
            'Return the Minecraft UUID and current username represented by the access token, plus the client ID the token was issued to.',
          summary: 'Get the current Minecraft user',
        },
        playerProfile: {
          description:
            'Resolve a Minecraft Java username or UUID. Unknown usernames return an offline-mode UUID with a deterministic default skin; that synthetic profile is never a verified identity.',
          summary: 'Resolve a Minecraft player',
        },
        rejectVerifiedIdentity: {
          description:
            'Discard the server-verified Minecraft identity and restart the sign-in methods.',
          summary: 'Restart Minecraft verification',
        },
        discovery: { summary: 'Get authorization server metadata' },
        interactionPage: {
          description: 'Render the Minecraft account verification interaction.',
          response: 'Accessible Minecraft verification page.',
          summary: 'Show Minecraft verification',
        },
        interactionStatus: {
          description: 'Read verification state for the active signed OIDC interaction.',
          summary: 'Check Minecraft verification',
        },
        microsoftOAuthCallback: {
          description:
            'Complete one-shot Microsoft, Xbox Live, and Minecraft Services verification without persisting Microsoft-side tokens or account data.',
          summary: 'Complete Microsoft verification',
        },
        microsoftOAuthStart: {
          description:
            'Begin one-shot Microsoft OAuth verification with S256 PKCE and only the XboxLive.signin scope.',
          summary: 'Start Microsoft verification',
        },
        skinVerificationDiscard: {
          description:
            'Discard the pending skin challenge so another username can be entered. A verified identity is not affected.',
          summary: 'Choose another player for skin verification',
        },
        skinVerificationDownload: { summary: 'Download the marked Minecraft skin' },
        skinVerificationStart: {
          description:
            'Create a temporarily marked skin for a Minecraft Java player in the active interaction.',
          summary: 'Start skin verification',
        },
        skinVerificationStatus: {
          description: 'Check a fresh signed Minecraft profile for the temporary skin marker.',
          summary: 'Check skin verification',
        },
        introspection: {
          description: 'Inspect an access or refresh token issued to the authenticated client.',
          summary: 'Introspect a token',
        },
        jwks: { summary: 'Get signing keys' },
        logout: {
          description: 'End the CraftLogin provider session using RP-initiated logout.',
          summary: 'End the provider session',
        },
        par: {
          description:
            'Push authorization parameters through the backchannel and receive a request_uri for the authorize endpoint.',
          summary: 'Push an authorization request',
        },
        revoke: { summary: 'Revoke a token' },
        token: {
          description: 'Redeem a single-use authorization code or rotate a refresh token.',
          summary: 'Exchange a token',
        },
        userInfo: {
          description: 'Return standard OIDC claims for an OpenID-scoped access token.',
          summary: 'Get OIDC UserInfo',
        },
        webfinger: { summary: 'Resolve issuer metadata' },
      },
      scopes: {
        offlineAccess: 'Maintain delegated access with refresh-token rotation.',
        openid: 'Authenticate the Minecraft account.',
        profile: 'Read the public Minecraft username and avatar.',
      },
      tags: {
        applications:
          'Manage OAuth clients as an authenticated developer and fetch public application icons.',
        avatars: 'Fetch and render signed Minecraft skins without authentication.',
        identity:
          'Resolve public Minecraft identities or read the identity represented by a token.',
        interactions: 'Complete Minecraft account verification.',
        oauth: 'Standards-based OAuth 2.0 and OpenID Connect endpoints.',
      },
      title: 'CraftLogin API',
    },
    errors: {
      administratorRequired: 'Administrator access is required.',
      appLimitReached:
        'You have reached the limit of 25 applications. Delete one you no longer use, then try again.',
      appNotFound: 'The OAuth application was not found.',
      avatarNotFound: 'The Minecraft skin was not found.',
      avatarUnavailable: 'The Minecraft skin service is temporarily unavailable.',
      badRequest: 'The request is invalid.',
      csrfInvalid:
        'This form expired or came from an untrusted page. Open the page again and repeat the step.',
      developerAuthenticationRequired: 'Sign in to the Developer Console to continue.',
      forbidden: 'You do not have permission to perform this action.',
      internal: 'Something went wrong. Please try again.',
      interactionExpired: 'This verification request has expired. Return to the app and try again.',
      interactionInvalid: 'This verification request is no longer valid.',
      minecraftPlayerNotFound: 'That Minecraft Java player could not be found.',
      minecraftProfileUnavailable: 'The Minecraft profile service is temporarily unavailable.',
      minecraftSkinUnavailable: 'The Minecraft skin service is temporarily unavailable.',
      microsoftStateInvalid: 'This Microsoft sign-in attempt expired or is invalid. Start again.',
      insufficientScope: 'The access token does not grant access to the requested identity.',
      notFound: 'The requested resource was not found.',
      rateLimited: 'Too many requests. Wait a moment and try again.',
      unauthorized: 'A valid access token is required.',
    },
    oauthServerError: 'The authorization server could not complete the request.',
    oauthArtifactUnavailable: 'The token is missing, expired, or has already been used.',
    oauthRequestTooLarge: 'The authorization request parameters are too long',
    oauthStateRequired: 'state parameter is required and must be at most 1024 characters',
  },
  docs: {
    title: 'CraftLogin developer documentation',
    description: 'Integrate Minecraft Java Edition sign-in with standard OpenID Connect.',
    tableOfContents: 'On this page',
    quickstart: {
      heading: 'Quickstart',
      intro:
        'Create an application, then point your OpenID Connect library at CraftLogin. Every client uses the Authorization Code Flow with PKCE S256.',
      steps: [
        {
          title: 'Create an application',
          detail:
            'Sign in to the {consoleLink} with your Minecraft account and create one. Anyone can, and no approval is needed. Add your exact callback URI. Pick a confidential client only when a server you control can keep the secret. Everything else is a public client.',
        },
        {
          title: 'Configure discovery',
          detail:
            'Use the issuer URL below. Your library discovers the authorization, token, UserInfo, JWKS, revocation, introspection, and logout endpoints automatically.',
        },
        {
          title: 'Map the account',
          detail:
            'Persist the sub (UUID) claim as the account key. The Minecraft UUID remains stable when the player changes username.',
        },
      ],
      consoleLinkLabel: 'Developer Console',
      configurationHeading: 'Suggested configuration',
      configurationCode:
        'CRAFTLOGIN_ISSUER=https://craftlogin.com\nCRAFTLOGIN_CLIENT_ID=cl_replace_me\nCRAFTLOGIN_CLIENT_SECRET=\nCRAFTLOGIN_REDIRECT_URI=https://example.com/auth/craftlogin/callback\nCRAFTLOGIN_POST_LOGOUT_REDIRECT_URI=https://example.com/',
      placeholderNote: 'Replace the highlighted values with your own.',
      libraryNotice:
        'Do not implement OAuth, token exchange, or ID token validation yourself. Use a maintained OpenID Connect library for your framework.',
    },
    flow: {
      heading: 'Authorization flow',
      intro:
        'Create a fresh state value, PKCE verifier, and S256 challenge for every attempt. Bind them to the initiating browser and consume them once in the callback.',
      authorizeHeading: '1. Redirect to authorization',
      authorizeCode:
        'GET https://craftlogin.com/oauth2/authorize\n  ?response_type=code\n  &client_id=cl_replace_me\n  &redirect_uri=https%3A%2F%2Fexample.com%2Fauth%2Fcraftlogin%2Fcallback\n  &scope=openid%20profile\n  &state=<random-value>\n  &code_challenge=<s256-challenge>\n  &code_challenge_method=S256',
      callbackHeading: '2. Validate the callback',
      callbackText:
        'Require the returned state to match the browser-bound, temporary transaction. Reject missing, changed, expired, or replayed state before exchanging the code.',
      tokenHeading: '3. Exchange the code',
      tokenCode:
        'POST /oauth2/token\nContent-Type: application/x-www-form-urlencoded\n\ngrant_type=authorization_code\n&client_id=cl_replace_me\n&code=<one-time-code>\n&redirect_uri=https%3A%2F%2Fexample.com%2Fauth%2Fcraftlogin%2Fcallback\n&code_verifier=<original-verifier>',
      confidentialNote:
        'Confidential clients authenticate at the token endpoint with client_secret_basic. Never put a client secret in browser code, mobile software, logs, or source control.',
    },
    claims: {
      heading: 'Scopes and claims',
      intro:
        'Request only the permissions the application needs. The openid scope is required for sign-in.',
      scopeHeading: 'Scope',
      purposeHeading: 'Purpose',
      scopes: [
        { name: 'openid', detail: 'Authenticate the Minecraft identity and receive an ID token.' },
        { name: 'profile', detail: 'Receive the public username and avatar URL.' },
        {
          name: 'offline_access',
          detail:
            'Receive a refresh token for justified persistent access. Send prompt=consent with it.',
        },
      ],
      claimHeading: 'Claim',
      valueHeading: 'Meaning',
      claims: [
        {
          name: 'sub (UUID)',
          detail: 'Permanent canonical Minecraft UUID. Use it as the account key.',
        },
        { name: 'preferred_username', detail: 'Current Minecraft username. It can change.' },
        { name: 'picture', detail: 'Current CraftLogin avatar URL.' },
        { name: 'acr', detail: 'Authentication context used to verify the account.' },
        { name: 'amr', detail: 'Authentication method used for this sign-in.' },
      ],
      exampleHeading: 'UserInfo example',
      exampleCode:
        '{\n  "sub": "4a11ca60-63b6-451f-82eb-50119d8e5052",\n  "preferred_username": "Dastcz",\n  "picture": "https://craftlogin.com/avatar/4a11ca60-63b6-451f-82eb-50119d8e5052"\n}',
    },
    sessions: {
      heading: 'Tokens and logout',
      intro:
        'Treat authorization codes, access tokens, refresh tokens, PKCE verifiers, and session cookies as credentials. Keep them out of URLs, browser storage, logs, errors, and analytics.',
      items: [
        {
          title: 'Access tokens',
          detail:
            'Send the token as Authorization: Bearer to UserInfo or /api/users/@me. Validate tokens through your OIDC library or the introspection endpoint.',
        },
        {
          title: 'Refresh tokens',
          detail:
            'Request offline_access only when needed, and send prompt=consent with it. Without that prompt no refresh token is issued. Store refresh tokens on a trusted server and replace the stored value after every successful rotation.',
        },
        {
          title: 'Logout',
          detail:
            "Always destroy the application's local session. For provider logout, use the end_session_endpoint returned by discovery and only a registered post-logout URI.",
        },
      ],
    },
    api: {
      heading: 'API reference',
      intro:
        'These are the public endpoints an integrating application may need. Prefer discovery over hardcoding OAuth endpoint URLs.',
      methodHeading: 'Method',
      endpointHeading: 'Endpoint',
      purposeHeading: 'Purpose',
      groups: [
        {
          heading: 'OpenID Connect',
          endpoints: [
            {
              method: 'GET',
              path: '/.well-known/openid-configuration',
              detail: 'Discover provider metadata and capabilities.',
            },
            { method: 'GET', path: '/oauth2/authorize', detail: 'Start Authorization Code Flow.' },
            {
              method: 'POST',
              path: '/oauth2/token',
              detail: 'Exchange a code or rotate a refresh token.',
            },
            {
              method: 'GET / POST',
              path: '/oauth2/userinfo',
              detail: 'Read standard claims for the signed-in player.',
            },
            { method: 'GET', path: '/oauth2/jwks', detail: 'Read public ID-token signing keys.' },
            {
              method: 'POST',
              path: '/oauth2/introspect',
              detail: 'Inspect a token issued to the authenticated client.',
            },
            {
              method: 'POST',
              path: '/oauth2/revoke',
              detail: 'Revoke an access or refresh token.',
            },
            {
              method: 'GET / POST',
              path: '/oauth2/logout',
              detail: 'End the CraftLogin provider session.',
            },
          ],
        },
        {
          heading: 'Identity',
          endpoints: [
            {
              method: 'GET',
              path: '/api/users/@me',
              detail:
                'Read the UUID and username represented by an access token, plus the client ID it was issued to.',
            },
            {
              method: 'GET',
              path: '/api/users/{identifier}',
              detail: 'Resolve a public Minecraft username or UUID.',
            },
          ],
        },
      ],
      openApiText:
        'Machine-readable request and response schemas are available in the public OpenAPI 3.1 document.',
      openApiAction: 'Open openapi.yaml',
    },
    avatars: {
      heading: 'Avatars and textures',
      parameterHeading: 'Parameter',
      valueHeading: 'Values',
      intro:
        'Avatar endpoints are public, CORS-enabled, and suitable for images in profiles, member lists, and leaderboards. Identify a player by Minecraft UUID (dashed or compact), username, or a Mojang texture hash. Prefer UUIDs; username lookups are slower and rate-limited by Mojang. Offline-mode UUIDs and players without a Mojang texture receive a deterministic default skin.',
      template: '/api/avatars/{identifier}/{view}?size=128&layers=all',
      parameters: [
        {
          name: 'view',
          detail: 'face, bust, body, back, side, duo, wings, skin, processed-skin, cape, or elytra',
        },
        { name: 'size', detail: '32, 64, 128, or 256 for rendered views' },
        { name: 'layers', detail: 'all or base for rendered views' },
        { name: 'model', detail: 'classic or slim, texture-hash renders only' },
        {
          name: 'provider',
          detail:
            'mojang, optifine, labymod, minecraftcapes, 5zig, skinmc, or any; the cape source for back, duo, wings, cape, and elytra (defaults to any)',
        },
      ],
      views: [
        { name: 'face', detail: 'Projected head render with overlay layers.' },
        { name: 'bust', detail: 'Head and shoulders render.' },
        { name: 'body', detail: 'Full-body render, front.' },
        { name: 'back', detail: 'Full-body render, rear; includes the worn cape.' },
        { name: 'side', detail: 'Full-body render, side profile.' },
        { name: 'duo', detail: 'Front and back renders side by side.' },
        { name: 'wings', detail: 'Rear render with the cape spread as wings.' },
        { name: 'skin', detail: 'Raw skin texture as stored by Mojang.' },
        { name: 'processed-skin', detail: 'Skin normalized for rendering.' },
        { name: 'cape', detail: 'Resolved cape texture.' },
        { name: 'elytra', detail: 'Resolved cape formatted as an elytra texture.' },
      ],
      exampleAlt: 'Example Minecraft avatar rendered by CraftLogin',
      showcaseCaption: 'Showcase skin by {player}.',
    },
    security: {
      heading: 'Security checklist',
      intro: 'Before shipping, verify each property in code and automated tests.',
      items: [
        'Use discovery and a maintained OIDC library.',
        'Require Authorization Code Flow, state, and PKCE S256.',
        'Bind state, nonce, and the PKCE verifier to one temporary browser transaction.',
        'Accept only exact, preconfigured callback and post-logout URIs.',
        'Validate issuer, signature, audience, expiry, nonce, and protocol errors.',
        'Use sub (UUID), not username, as the permanent account key.',
        'Rotate the local session after login and invalidate it during logout.',
        'Keep secrets, codes, tokens, and callback URLs out of logs and browser storage.',
      ],
    },
  },
  developer: {
    allApps: {
      count: (total: number): string =>
        total === 1 ? '1 application' : `${total.toString()} applications`,
      empty: 'No application matches this search.',
      firstParty: 'Part of CraftLogin',
      heading: 'All applications',
      lead: 'Every registered application, newest first.',
      searchHint: 'Part of a name, an exact client ID, or an exact owner UUID.',
      searchLabel: 'Search applications',
    },
    app: {
      clientIdLabel: 'Client ID',
      confidentialHelp: 'For server-side applications that can protect a secret.',
      confidentialLabel: 'Confidential client',
      createdLabel: 'Created',
      formError: 'This form could not be read. Check every field, then try again.',
      nameCharactersError:
        'Use letters, digits, spaces and simple punctuation, with one alphabet in each word. Emoji and other symbols are not allowed.',
      nameHint: 'Players see this name when they sign in. Up to 100 characters.',
      nameInvalidError:
        'Enter a visible name of up to 100 characters, without spaces at the start or end.',
      nameLabel: 'Name',
      namePlaceholder: 'Example app',
      nameReservedError: 'This name is reserved for CraftLogin itself. Choose a different name.',
      nameWebAddressError: 'Use a name, not a web address.',
      newSecretLabel: 'Client secret, shown once',
      noOwner: 'No owner',
      ownerLabel: 'Owner',
      publicHelp: 'For browser, desktop, mobile, or other clients that cannot keep a secret.',
      publicLabel: 'Public client',
      redirectHelp: 'One exact address per line, up to 20. HTTPS is required except on localhost.',
      redirectLabel: 'Redirect URIs',
      redirectPlaceholder: 'https://example.com/oauth/callback',
      redirectsLineError: (lines: readonly number[]): string =>
        `${lines.length === 1 ? 'Line' : 'Lines'} ${lines.join(', ')}: use a full https:// address without a wildcard, a #fragment, a password or hidden characters. Plain http:// works only for localhost.`,
      redirectsMissingError: 'Enter at least one redirect URI.',
      redirectsRepeatedError: 'List each redirect URI only once.',
      redirectsTooLongError:
        'These addresses are too long together. Keep the whole list under 8 KB.',
      redirectsTooManyError: 'Use at most 20 redirect URIs.',
      reviewLost: {
        label: 'The verified badge was removed, so ask for a new review.',
        request: 'The waiting review request was withdrawn, so send it again.',
      },
      reviewWarning: {
        label: 'A change here removes the verified badge until the application is reviewed again.',
        request: 'A change here withdraws the waiting review request. You can send it again.',
      },
      secretLabel: 'Client secret',
      statusLabel: 'Status',
      typeLabel: 'Client type',
    },
    applications: {
      empty: 'You have no applications yet. Create one to get a client ID.',
      heading: 'Applications',
      lead: 'One application for each website, launcher or bot.',
      usage: (used: number, limit: number): string =>
        `You have ${used.toString()} of ${limit.toString()}.`,
    },
    blocked: {
      detail:
        'A CraftLogin administrator blocked this Minecraft account from the Developer Console, and its applications no longer sign players in. If you think this is a mistake, write to {contact}.',
      heading: 'This account is blocked.',
      title: 'Account blocked',
    },
    cli: {
      adminGranted: 'Administrator access granted to',
      invalidUuid: 'Provide one Minecraft name or canonical UUID.',
      usage: 'Usage: npm run admin:grant -- <minecraft-name-or-uuid>',
    },
    confirm: {
      blockDeveloper: {
        action: 'Block developer',
        body: [
          'Their console access ends immediately and their applications stop signing players in.',
          'You can unblock them later. Their applications then work again, but an administrator role is not restored.',
        ],
        heading: 'Block this developer?',
        ownAccount: 'This is your own account. Only another administrator can let you back in.',
      },
      cancel: 'Cancel',
      deleteApp: {
        action: 'Delete application',
        body: 'Players can no longer sign in with it, starting now. This cannot be undone.',
        heading: 'Delete this application?',
      },
      removeVerification: {
        action: 'Remove verified badge',
        body: 'Players no longer see it. The application keeps working, and its owner can ask for a new review.',
        heading: 'Remove the verified badge?',
      },
      resetSecret: {
        action: 'Reset secret',
        body: 'The current secret stops working immediately. Every server that uses it has to switch to the new one.',
        heading: 'Reset the client secret?',
      },
      skin: {
        disableAction: 'Turn off skin sign-in',
        disableBody: 'Players can then sign in to this application only with the other methods.',
        disableHeading: 'Turn off skin sign-in?',
        enableAction: 'Allow skin sign-in',
        enableBody:
          'Players can sign in to this application by uploading a temporarily marked copy of their skin.',
        enableHeading: 'Allow skin sign-in?',
        risk: 'This method cannot warn the player. Anyone who persuades a player to upload a prepared skin can sign in as that player, so allow it only when a stolen sign-in would do little harm.',
      },
    },
    developers: {
      adminRole: 'Administrator',
      appCount: (total: number): string =>
        total === 1 ? '1\u00a0application' : `${total.toString()}\u00a0applications`,
      appsLabel: 'Applications',
      blockAction: 'Block developer',
      blockLead: 'Ends console access and stops their applications from signing players in.',
      blockedCount: (total: number): string =>
        total === 1 ? '1 blocked developer' : `${total.toString()} blocked developers`,
      blockedHeading: 'This developer is blocked',
      blockedLabel: 'Blocked',
      blockedOnLabel: 'Blocked on',
      blockedLead:
        'They cannot open the console, and their applications do not sign players in. Unblocking restores both.',
      count: (total: number): string =>
        total === 1 ? '1 developer' : `${total.toString()} developers`,
      createdLabel: 'Developer since',
      developerRole: 'Developer',
      empty:
        'No player was found. Check the spelling, or search by UUID if Mojang does not answer.',
      heading: 'Developers',
      labelAddAction: 'Mark as verified',
      labelLead: 'Marks a developer you know and trust. Only administrators see it.',
      labelRemoveAction: 'Remove the mark',
      lead: 'Everyone who has opened the console, administrators first.',
      nameLabel: 'Minecraft name',
      ownerLead:
        'This is the configured owner of this CraftLogin. The account cannot be changed here.',
      ownerRole: 'Owner',
      roleLabel: 'Role',
      roleLead:
        'Administrators manage every application and developer. A change applies to the next request.',
      roleSaveAction: 'Save role',
      searchHint: 'An exact Minecraft name or UUID.',
      searchLabel: 'Search developers',
      showBlocked: 'Show blocked only',
      showEveryone: 'Show everyone',
      unblockAction: 'Unblock developer',
      unregistered: 'Has not opened the console yet',
      unregisteredLead:
        'This player has not opened the console yet. A role saved now applies from the first sign-in.',
      uuidLabel: 'Minecraft UUID',
      verifiedBadge: 'Verified developer',
    },
    footer: 'Anyone who owns Minecraft: Java Edition can create applications here.',
    general: {
      deleteHeading: 'Delete application',
      deleteLead: 'Players can no longer sign in with it. This cannot be undone.',
      factsHeading: 'Details',
      heading: 'General',
      iconErrors: {
        invalidImage: 'That PNG could not be read. Export it again and retry.',
        missingFile: 'Choose a PNG file to upload.',
        notPng: 'The icon must be a PNG file.',
        tooLargeBytes: 'The icon file is too large. Keep it under 16 KB.',
        tooLargeDimensions: 'The icon must be at most 64x64 pixels.',
        unreadableUpload: 'The upload did not arrive in one piece. Choose the file and try again.',
      },
      iconFileLabel: 'PNG file, up to 64x64 pixels',
      iconHeading: 'Icon',
      iconHint: 'Your Minecraft server icon fits. Smaller pictures are centered, never stretched.',
      iconRemoveAction: 'Remove icon',
      iconUploadAction: 'Upload icon',
      lead: 'What players see when they sign in to this application.',
    },
    navigation: {
      administration: 'Administration',
      allApplications: 'All applications',
      applications: 'Applications',
      brand: 'CraftLogin',
      console: 'Developer Console',
      developers: 'Developers',
      documentation: 'Documentation',
      general: 'General',
      oauth2: 'OAuth2',
      reviews: 'Review queue',
      sessionLabel: 'Your session',
      sessions: 'Sessions',
      signedInAs: 'Signed in as',
      signOut: 'Sign out',
      verification: 'Verification',
    },
    newApp: {
      createAction: 'Create application',
      createdConfidential:
        'Copy the client ID and the secret now. The secret is shown once and stored only as a hash.',
      createdHeading: 'Application created',
      createdPublic:
        'Copy the client ID into your application. This client type has no secret to store.',
      heading: 'New application',
      lead: 'You can add an icon and ask for a review once it exists.',
      limitAction: 'Show my applications',
      openAction: 'Open application',
      quickstartAction: 'Read the quickstart',
    },
    notices: {
      'app-deleted': 'Application deleted.',
      'app-not-found': 'That application was not found.',
      'decision-outdated': 'That no longer applies. This page shows the current state.',
      'developer-blocked': 'Developer blocked.',
      'developer-is-blocked':
        'This developer is blocked. Unblock the account before you change its role.',
      'developer-unblocked': 'Developer unblocked.',
      'developer-unverified': 'The verified mark was removed.',
      'developer-verified': 'Developer marked as verified.',
      'icon-removed': 'Icon removed.',
      'icon-saved': 'Icon updated.',
      'invalid-form': 'That form could not be read. Nothing was changed.',
      'last-admin': 'The final administrator cannot be demoted or blocked.',
      'owner-protected': 'The configured owner account cannot be changed here.',
      'redirects-saved': 'Redirect URIs updated.',
      'redirects-unchanged': 'These redirect URIs were already saved, so nothing changed.',
      'role-saved': 'Role saved.',
      'secret-replaced':
        'Another reset finished first, so this one changed nothing. If you do not have the new secret, reset it again.',
      'secret-unavailable': 'This application has no client secret to reset.',
      'session-not-found': 'That session has already ended.',
      'session-revoked': 'Session signed out.',
      'skin-disabled': 'Skin sign-in turned off.',
      'skin-enabled': 'Skin sign-in allowed.',
      'verification-approved': 'Application verified.',
      'verification-rejected': 'Review request rejected.',
      'verification-requested': 'Review requested.',
      'verification-revoked': 'Verified badge removed.',
    },
    oauth2: {
      credentialsHeading: 'Client information',
      heading: 'OAuth2',
      lead: 'The values your OpenID Connect library needs.',
      methodsHeading: 'Sign-in methods',
      methodsLead:
        'Joining the verification server always works. Skin sign-in is a weaker method you can add.',
      redirectsLabel: 'Allowed addresses',
      redirectsLead: 'After sign-in, players are sent only to these exact addresses.',
      redirectsSaveAction: 'Save redirect URIs',
      secretHidden: 'Hidden. It was shown once.',
      secretNone: 'None. Public clients cannot keep one.',
      secretResetAction: 'Reset secret',
      skin: {
        disableAction: 'Turn off',
        enableAction: 'Allow skin sign-in',
        off: 'Skin sign-in is off.',
        on: 'Skin sign-in is allowed.',
      },
    },
    review: {
      approveAction: 'Approve',
      decisionHeading: 'Review',
      decisionLead:
        'Check who owns the application and where it sends players. The verified badge informs players and grants no access.',
      heading: 'Verification',
      lead: 'A CraftLogin administrator reviews applications by hand.',
      noNote: 'No note was provided.',
      noteError: 'Use at most 500 visible characters.',
      noteFactLabel: 'Note',
      noteHint: 'What the application does and where it is published. Up to 500 characters.',
      noteLabel: 'Note for the reviewer (optional)',
      rejectAction: 'Reject',
      removeAction: 'Remove verified badge',
      requestAction: 'Request verification',
      requestedOn: 'Requested on',
      requestHeading: 'Request a review',
      status: {
        none: 'Players are told that CraftLogin has not verified this application.',
        requested: 'It waits for an administrator. The result appears here.',
        verified:
          'Players see the verified badge. Changing the redirect URIs or the icon removes it.',
      },
      verifyAction: 'Verify application',
    },
    reviews: {
      empty: 'No application is waiting for a review.',
      heading: 'Review queue',
      lead: 'Applications that ask for the verified badge, longest wait first.',
      partOf: (shown: number, total: number): string =>
        `The first ${shown.toString()} of ${total.toString()} are shown. The rest follow once these are decided.`,
    },
    search: {
      action: 'Search',
      clearAction: 'Clear',
      nextPage: 'Next',
      pagePosition: (page: number, pageCount: number): string =>
        `Page ${page.toString()} of ${pageCount.toString()}`,
      pagesLabel: 'Pages',
      previousPage: 'Previous',
    },
    secretReset: {
      doneAction: 'Back to OAuth2',
      heading: 'Client secret reset',
      lead: 'Copy the new secret now. It is shown once and stored only as a hash.',
    },
    sessions: {
      currentBadge: 'This device',
      deviceName: (browser: string, system: string): string => `${browser} on ${system}`,
      differentNetwork: 'Different network',
      expiresIn: (minutes: number): string => `ends in ${minutes.toString()} min`,
      heading: 'Sessions',
      lead: 'Browsers that are signed in to the Developer Console with your account.',
      revokeAction: 'Sign out',
      sameNetwork: 'This network',
      signedIn: 'signed in',
      unknownAgent: 'Unrecognized device',
    },
    signInFailed: {
      heading: 'You are not signed in to the console.',
      lead: 'The sign-in was cancelled or did not finish.',
      retryAction: 'Sign in again',
      title: 'Console sign-in',
    },
    signedOut: {
      fullSignOutAction: 'Sign out of CraftLogin',
      heading: 'You signed out of the console.',
      lead: 'Your CraftLogin session in this browser is still active, so the console opens again without a new check. On a shared computer, sign out of CraftLogin too.',
      title: 'Signed out of the console',
    },
    verification: {
      badgePending: 'Review pending',
      badgeVerified: 'Verified',
      notVerified: 'Not verified',
    },
  },
  landing: {
    aiPrompt: {
      copy: 'Copy prompt',
      heading: 'Or let your coding agent do it',
      prompt:
        'Implement "Sign in with CraftLogin" in this project.\n\nFirst inspect the existing framework, routing, authentication, session, environment, and test conventions. Then read https://craftlogin.com/llms-full.txt and treat it as the integration contract.\n\nAsk me only for the client ID, whether the client is public or confidential, and the exact redirect and post-logout URIs if they are not already configured. Never ask me to paste a client secret; use the server-side CRAFTLOGIN_CLIENT_SECRET environment variable when a confidential client requires one.\n\nUse a maintained OpenID Connect library and discovery from https://craftlogin.com/.well-known/openid-configuration. Implement the login action, callback, stable account mapping by sub (the Minecraft UUID), local session, logout, configuration validation, accessible UI, documentation, and tests while preserving the project\'s existing architecture. Do not implement OAuth or token validation manually.\n\nBefore editing, summarize the plan. After editing, run the project\'s formatter, type checker, linter, and tests, then report changed files, required environment variables, the exact URI to register in CraftLogin, and any remaining manual steps. Do not claim completion while checks fail.',
      show: 'Show the full prompt',
      text: 'Paste this prompt into Claude Code, Codex, Cursor, or Copilot.',
    },
    avatars: {
      heading: 'Free avatars included',
      text: 'Faces, busts and full bodies of any Java player, from their current skin. No key and no login needed.',
      back: 'Back',
      body: 'Body',
      bust: 'Bust',
      face: 'Face',
      side: 'Side',
      wings: 'Wings',
      exampleAlt: 'Example Minecraft avatar render',
      showcaseCaption: 'Showcase skin by {player}.',
      lookupAction: 'Render',
      lookupEmpty: 'No avatar could be rendered for that name.',
      lookupLabel: 'Try any player name or UUID',
    },
    claims: {
      heading: 'What your app receives',
      picture: 'Their face, from their current skin.',
      preferredUsername: 'Their current name.',
      sub: 'Their Minecraft UUID. It stays the same when they change their name.',
      text: 'Three facts about the player. Names can change, so tie roles and purchases to the UUID.',
    },
    demo: {
      addressLabel: 'Server Address',
      appName: 'Your site',
      gameTitle: 'Direct Connection',
      joinButton: 'Join Server',
      kickTitle: 'Connection Lost',
      signedIn: 'Signed in',
      signInButton: 'Sign in with Minecraft',
      siteAddress: 'your-site.com',
      siteHeading: 'Log in',
      siteText: 'to post, vote and shop',
    },
    flow: {
      heading: 'How a player logs in',
      button: {
        detail: 'One login button on your site. No passwords to look after.',
        title: 'You add a button',
      },
      join: {
        detail:
          'The player joins a one-time address. The server kicks them with a code to type into the browser. Signing in with Microsoft works too.',
        title: 'They join and get kicked',
      },
      result: {
        detail: 'Your site gets their Minecraft UUID and current name.',
        title: 'You know who it is',
      },
    },
    getStarted: {
      consoleAction: 'Open the Console',
      docsAction: 'Read the docs',
      heading: 'Get started',
      intro: 'Open to everyone and free. No approval needed.',
      steps: [
        {
          detail:
            'Open the Developer Console with your own account. Your players will get the same sign-in.',
          title: 'Sign in with Minecraft',
        },
        {
          detail: 'Enter a name and the address players return to. You get a client ID right away.',
          title: 'Create an application',
        },
        {
          detail: 'Use any OpenID Connect library. The docs have the settings ready to copy.',
          title: 'Follow the guide',
        },
      ],
    },
    hero: {
      consoleAction: 'Set up login',
      documentationAction: 'Read the docs',
      githubAction: 'View source',
      // The no-break space keeps "log in" on one line.
      heading: 'Let your players log\u00a0in with Minecraft',
      lead: 'No new account and no password. Players prove who they are by joining a server in Minecraft. Free and open source.',
      requirement:
        'Works for every player who owns Minecraft: Java Edition. Bedrock-only and cracked accounts cannot sign in.',
    },
    navigation: {
      account: 'Account',
      ariaLabel: 'Primary navigation',
      brand: 'CraftLogin',
      developers: 'Console',
      documentation: 'Docs',
      github: 'GitHub',
    },
    proof: {
      heading: 'Anyone can type a name. Only its owner can prove it.',
      message: "It's me! Can I get my VIP rank back?",
      nickname: { heading: 'With a nickname field', status: 'Could be anyone' },
      useCases: [
        {
          detail:
            'Tie forum roles to the account, not to a nickname. A name change does not break them.',
          title: 'Roles and ranks',
        },
        {
          detail:
            'Your shop knows which account paid, so your rank plugin can deliver to the right player.',
          title: 'Shops',
        },
        {
          detail: "Show the player's own name and face, without another password.",
          title: 'Comments and profiles',
        },
      ],
      verified: { heading: 'With CraftLogin', status: 'Verified player' },
    },
    security: {
      heading: 'Security and privacy',
      neverStored: {
        heading: 'CraftLogin never stores',
        items: ['Passwords', 'Email addresses', 'Microsoft or Xbox tokens', 'Servers you play on'],
      },
      privacyAction: 'Read the privacy policy',
      stored: {
        heading: 'CraftLogin stores',
        items: [
          'Minecraft UUID and current name',
          'First and last sign-in time',
          'Applications you connected',
        ],
      },
      text: 'Mojang confirms the account when a player joins. Nobody types a password on our pages, and codes work once and expire within minutes. CraftLogin is open source, so anyone can check.',
    },
  },
  legal: {
    accountLinkLabel: 'account page',
    lastUpdated: 'Last updated: 25 December 2026',
    privacy: {
      description:
        'What CraftLogin stores, what it never stores, and how to have your data removed.',
      intro:
        'This page describes the data CraftLogin handles when you sign in, what it deliberately never stores, and how to have it removed.',
      sections: [
        {
          heading: 'Who operates CraftLogin',
          paragraphs: [
            'CraftLogin is an independent, open-source OpenID Connect provider for Minecraft: Java Edition identities. The data controller is Daniel Šebesta, reachable at {contact}. CraftLogin is not affiliated with, approved by, or associated with Mojang or Microsoft.',
          ],
        },
        {
          heading: 'Data CraftLogin stores',
          items: [
            'Your Minecraft UUID, your current Minecraft username, and the time of your first and last verification.',
            'If you sign in to the Developer Console: a developer record, created at your first sign-in there. It holds your Minecraft UUID, your role, the time it was created, and whether an administrator verified or blocked you. An administrator can also create it, to give an account a role or to block it. The applications you create are stored too.',
            'For every registered application: its client ID, display name, exact redirect URIs, owner, and whether it has the verified badge.',
            'For every application you connect: its client ID, your Minecraft UUID, the permissions you allowed, and an expiry time about 30 days later.',
            'Refresh tokens only as one-way hashes, together with the client ID, your Minecraft UUID, and an expiry time.',
            'Temporary sign-in records in Redis. The sign-in request expires after about ten minutes and the verification code after about five.',
            'With each session, a keyed fingerprint of your network derived from your IP address plus your user agent. The fingerprint cannot be reversed back to the address and serves only as a session anomaly signal.',
          ],
          paragraphs: [
            'Confidential client secrets are hashed with Argon2 before they are stored. CraftLogin cannot recover the original secret from that hash.',
          ],
        },
        {
          heading: 'Data CraftLogin never stores',
          items: [
            'Your email address, your password, or any other account credential.',
            'Microsoft access or refresh tokens, Xbox Live tokens, XSTS tokens, Minecraft access tokens, Xbox user hashes, or Microsoft account identifiers. These exist only in memory while a single verification request is processed.',
            'Verification codes, authorization codes, access tokens, raw refresh tokens, or client secrets in application logs.',
          ],
        },
        {
          heading: 'Legal basis',
          paragraphs: [
            'CraftLogin processes your Minecraft identity to provide the sign-in service you request and to pass it to applications you approve on the consent screen (performance of a service, GDPR Article 6(1)(b)). Network fingerprints, rate limits, blocks, and audit logs exist to protect the service and its users (legitimate interest, Article 6(1)(f)). CraftLogin makes no automated decisions with legal or similarly significant effects and does not profile you.',
          ],
        },
        {
          heading: 'Cookies and sessions',
          items: [
            '__Host-craftlogin_session keeps you signed in between application sign-ins. It has a sliding expiry of about twelve hours and ends no later than seven days.',
            '__Secure-craftlogin_interaction and __Secure-craftlogin_resume carry an in-progress sign-in between verification steps and expire after ten minutes at the latest.',
            '__Secure-craftlogin_ms_* is a ten-minute transaction cookie for the Microsoft verification path.',
            '__Secure-craftlogin_console_oauth and __Secure-craftlogin_account_oauth carry a sign-in to the developer console or to your account page for a few minutes.',
            '__Host-craftlogin_developer_session is the developer console session, with the same twelve-hour sliding and seven-day absolute expiry.',
          ],
          paragraphs: [
            'Every cookie is signed, HttpOnly, Secure, and SameSite=Lax. All of them are strictly necessary for the service to work, which is why CraftLogin shows no consent banner.',
            'CraftLogin runs no analytics, no advertising, and no third-party tracking scripts.',
          ],
        },
        {
          heading: 'Who receives your data',
          paragraphs: [
            'Applications you approve on the consent screen receive your Minecraft UUID, current username, and avatar URL. Disconnecting an application on the {accountLink} stops future sharing and revokes its saved sessions.',
            'Requests pass through Cloudflare, which provides the TLS edge and abuse protection and may process traffic in its global network, including the United States under the EU-US Data Privacy Framework. The service itself runs on infrastructure operated by its hosting provider.',
            'CraftLogin sells or shares data with no one else.',
          ],
        },
        {
          heading: 'Logs and security signals',
          paragraphs: [
            'The service writes structured operational logs without verification codes, tokens, secrets, or cookie values. Instead of your IP address, logs and session records carry a keyed fingerprint of your network together with your user agent; a network change alone never invalidates a session.',
            'Entries about your account or your applications also name your Minecraft UUID, and entries about applications name their client ID. They stay in the logs after you delete your account.',
          ],
        },
        {
          heading: 'Retention',
          paragraphs: [
            'Sign-in records disappear automatically after about ten minutes. The record of a connected application is deleted when it expires. Disconnecting the application ends its access at once, and until that expiry the record only keeps the access from coming back. Refresh tokens stop working when they expire, when you disconnect the application, or when the application itself revokes them. Signing out of CraftLogin does not end them.',
            'Your account record is kept while you use CraftLogin. You can delete it yourself on the {accountLink}, or ask for it to be deleted at any time by writing to {contact}. Deleting it also deletes your developer record and the applications you created. Verified ones keep running without an owner.',
            'If an administrator blocked you, your developer record with your Minecraft UUID and the time of the block stays after you delete your account, and so do the applications you created. Without that record, deleting the account would lift the block.',
          ],
        },
        {
          heading: 'Your rights',
          paragraphs: [
            'You can request access to, correction of, deletion of, or a portable copy of the personal data CraftLogin holds about you, and you can restrict or object to its processing. Write to {contact} and include your Minecraft username or UUID. The {accountLink} already lists the applications connected to your identity, lets you disconnect them, and can delete the whole account record.',
            'If you signed in with Microsoft, the permission you granted lives in your Microsoft account. CraftLogin stores no Microsoft tokens and cannot revoke it for you; you can withdraw it at any time in your Microsoft account privacy settings under Apps and services that can access your data.',
            'If you believe the processing breaks the law, you can lodge a complaint with the Office for Personal Data Protection (Úřad pro ochranu osobních údajů, uoou.cz) or another EU supervisory authority.',
          ],
        },
        {
          heading: 'Changes to this policy',
          paragraphs: [
            'Material changes appear on this page with a new date. Continued use after a change means you accept the updated policy.',
          ],
        },
      ],
      title: 'Privacy policy',
    },
    terms: {
      description: 'Terms of service and acceptable use for the CraftLogin OIDC provider.',
      intro:
        'These terms cover the use of CraftLogin as a player and as an integrating application. CraftLogin is not affiliated with, approved by, or associated with Mojang or Microsoft.',
      sections: [
        {
          heading: 'The service',
          paragraphs: [
            'CraftLogin verifies that you control a Minecraft: Java Edition account and returns the resulting Minecraft UUID and current username to applications you approve. Verification confirms account control only. It does not transfer any Mojang or Microsoft rights, and it is not a license, entitlement, or ownership check beyond what it reports.',
            'You must meet the age requirements of your Minecraft account and of the digital-consent rules in your country (15 in the Czech Republic). If you are younger, a parent or guardian has to agree to your use.',
          ],
        },
        {
          heading: 'What you must not do',
          items: [
            'Impersonate Mojang or Microsoft, or imply that CraftLogin is approved or endorsed by them.',
            'Bypass authentication, license, or entitlement checks with CraftLogin.',
            'Phish users, distribute malware, or run gambling or other unlawful, deceptive, harmful, or abusive services.',
            'Use CraftLogin to mislead people about who controls a Minecraft account.',
          ],
        },
        {
          heading: 'Integrating applications',
          items: [
            'Keep confidential client secrets on your server. Never ship a client secret in browser, mobile, or desktop code.',
            'Register exact redirect URIs. Wildcards are not accepted.',
            'Publish your own privacy notice and disclosures. You are responsible for how your application uses the identity data it receives.',
            'Follow the Minecraft EULA and the Minecraft Usage Guidelines.',
          ],
        },
        {
          heading: 'Availability and changes',
          paragraphs: [
            'CraftLogin is under active development and provided on an as-is and as-available basis, without warranties of any kind. Features, limits, and endpoints may change or be discontinued.',
          ],
        },
        {
          heading: 'Suspension',
          paragraphs: [
            'An administrator may block a developer account or remove an application that violates these terms or puts the service or its users at risk. A blocked developer cannot use the Developer Console, and their applications stop signing players in.',
          ],
        },
        {
          heading: 'Liability',
          paragraphs: [
            'To the maximum extent permitted by law, CraftLogin and its operator are not liable for indirect, incidental, or consequential damages arising from the use of the service. Nothing in these terms limits liability that cannot be limited by law. The CraftLogin source code is licensed under the MIT License and is provided without warranty.',
          ],
        },
        {
          heading: 'Governing law',
          paragraphs: ['These terms are governed by the laws of the Czech Republic.'],
        },
        {
          heading: 'Changes to these terms',
          paragraphs: [
            'Material changes appear on this page with a new date. Continued use after a change means you accept the updated terms.',
          ],
        },
        {
          heading: 'Contact',
          paragraphs: ['Questions about these terms: {contact}.'],
        },
      ],
      title: 'Terms of service',
    },
  },
  interaction: {
    activeSince: 'Active since {date}',
    brand: 'CraftLogin',
    cancelButton: 'Cancel',
    changeAccount: 'Use a different account',
    confirmation: {
      attemptsExhausted: 'Too many wrong codes. Verify your account again.',
      codeHint: 'Look for it in the disconnect message.',
      codeLabel: 'Code from Minecraft',
      codeMismatch: 'That code did not match. Try again.',
      continueButton: 'Continue',
      expired: 'Your verification is no longer valid. Verify your account again.',
      heading: 'Is this you?',
      notYou: 'Not you? Verify again',
    },
    continueButton: 'Allow',
    documentTitles: {
      confirm: 'Is this you?',
      consent: 'Allow access',
      login: 'Verify your account',
    },
    footer: 'CraftLogin verifies only the Minecraft UUID and username.',
    forwardAction: 'Continue',
    forwardHeading: 'Continuing…',
    forwardHint: 'If nothing happens, use the button.',
    forwardTitle: 'Continuing',
    expiredHeading: 'This sign-in request is no longer active.',
    expiredLead: 'Go back to the app and start again.',
    goBack: 'Go back',
    heading: 'Sign in to',
    interactionRequired: 'Minecraft account verification is required',
    methodHeading: 'Choose how to verify',
    methods: {
      microsoft: {
        detail: 'No need to open the game.',
        label: 'Sign in with Microsoft',
      },
      online: {
        detail: 'Connect to a temporary address.',
        label: 'Join a Minecraft server',
      },
      skin: {
        detail: 'Wear a marked copy for a moment.',
        label: 'Change your skin',
      },
    },
    microsoft: {
      expiredHeading: 'This sign-in attempt expired',
      expiredLead: 'It took too long or was already used. Go back to the app and start again.',
      expiredMethodLead: 'It took too long or was already used. Choose a method to start again.',
      hint: 'Microsoft confirms that you own Minecraft: Java Edition. CraftLogin stores no Microsoft data.',
      otherMethodButton: 'Use another method',
      ownershipHeading: 'Java Edition not found',
      ownershipLead: 'We could not find Minecraft: Java Edition on this Microsoft account.',
      privacyNote: 'CraftLogin kept nothing from this Microsoft sign-in.',
      rejectedHeading: 'Microsoft sign-in could not continue',
      rejectedLead: 'Try again, or choose another method.',
      retryButton: 'Try again',
      startButton: 'Continue to Microsoft',
      unavailableHeading: 'Microsoft verification is unavailable right now',
      unavailableLead: 'Try again in a moment, or choose another method.',
    },
    neverReceives: [
      'Your Microsoft or Minecraft password',
      'Your email address or billing details',
      'Which servers you play on',
    ],
    neverReceivesHeading: 'What it never receives',
    noJavaScript:
      'This page cannot check on its own without JavaScript. After you finish, use Check again.',
    notVerified: 'Not verified by CraftLogin. Continue only if you trust this app.',
    online: {
      addressLifetime: 'Each address works for 5 minutes.',
      copyAddress: 'Copy address',
      steps: [
        'In Minecraft: Java Edition, open Multiplayer, then Direct Connection.',
        'Paste the address and join. The server disconnects you with a code.',
        'Come back here and enter that code.',
      ],
    },
    ownerBy: 'by',
    receivesDisclosure: 'What this app will receive',
    receivesHeading: '{app} will receive',
    receivesHeadingUnnamed: 'This app will receive',
    redirectDestinationLabel: 'You will return to',
    scopeIdentity: 'Minecraft username, UUID and skin',
    scopeOffline: 'Access while you are away',
    scopeUuid: 'Minecraft UUID',
    signedInAs: 'Signed in as',
    skin: {
      accountLabel: 'Your Minecraft username',
      backupButton: 'Download current skin',
      backupStep: 'Save your current skin, so you can put it back.',
      challengeFor: 'For {username}. The marked copy looks the same as your skin.',
      changeSkinUrl: 'https://www.minecraft.net/en-us/msaprofile/mygames/editskin',
      differentUsername: 'Use a different username',
      downloadButton: 'Download marked skin',
      downloadStep: 'Download the marked skin.',
      errors: {
        invalid: 'Enter a Minecraft username. It has 3 to 16 letters, numbers or underscores.',
        limited: 'Too many attempts from your network. Try again later or use another method.',
        notFound: 'No Minecraft: Java Edition account has that username.',
        unavailable: 'Minecraft did not answer. Try again in a moment.',
      },
      lookupFound: 'Account found.',
      lookupNotFound: 'No Minecraft: Java Edition account has that username.',
      lookupUnavailable: 'The username could not be checked right now. You can still continue.',
      modelClassic: 'Classic',
      modelSlim: 'Slim',
      restartButton: 'Try again',
      startButton: 'Create marked skin',
      startHint:
        'CraftLogin changes a few pixels in a copy of your skin. Wear the copy for a moment to prove the account is yours, then change back.',
      status: {
        expired: 'This attempt ran out of time.',
        pending: 'Waiting for the marked skin on your profile.',
      },
      uploadButton: 'Open skin settings',
      uploadStep: 'Upload it as your skin and choose the {model} model.',
      waitStep: 'Keep this page open. The change can take a minute.',
    },
    status: {
      checkAgain: 'Check again',
      expired: 'This address has expired.',
      network: 'The connection was interrupted. Trying again.',
      newAddress: 'Get a new address',
      pending: 'Waiting for you to join.',
      processing: 'Checking your account.',
      stopped: 'Automatic checks have stopped.',
      verified: 'Verified. One moment.',
    },
    verified: 'Verified by CraftLogin',
  },
  logout: {
    accountLinkLabel: 'account page',
    body: 'This ends your CraftLogin session in this browser.',
    confirm: 'Sign out',
    consequences: {
      offline:
        'Applications that you allowed to stay connected keep working. You can disconnect them on your {account}.',
      session: 'Applications you signed in to during this session are disconnected too.',
    },
    decline: 'Stay signed in',
    declined: {
      accountAction: 'Your account',
      body: 'This browser keeps your CraftLogin session.',
      heading: 'You are still signed in.',
      title: 'Still signed in',
    },
    heading: 'Sign out of CraftLogin?',
    title: 'Sign out',
  },
  logoutSuccess: {
    body: 'An application can keep its own sign-in until you sign out there as well.',
    consoleLinkLabel: 'Developer Console',
    consoleNote: 'The {console} has its own session. Sign out there too.',
    heading: 'You are signed out.',
    title: 'Signed out',
  },
  minecraft: {
    motd: 'CraftLogin verification',
    motdDetail: 'Join with the code shown in your browser',
    success: 'Verification complete.\nYou can return to your browser.',
    // The instruction stays first and the name, which anyone can choose, comes after it.
    successWithCode: (application: string | undefined, code: string, signInHost: string): string =>
      [
        `Enter code ${code} on ${signInHost} to finish.`,
        ...(application === undefined ? [] : [`Signing in to "${application}".`]),
        'Never share this code or enter it on any other site. If someone sent you to this server, they may be stealing your sign-in.',
      ].join('\n'),
    unavailable:
      'This verification code is invalid or has expired.\nReturn to your browser and try again.',
    temporaryFailure:
      'Verification is temporarily unavailable.\nReturn to your browser and try again.',
    shutdown: 'CraftLogin is restarting.\nReturn to your browser and try again.',
    lobbyWelcome: 'Start sign-in in your browser, then type your verification code here in chat.',
    lobbyTitle: 'ᴄʀᴀꜰᴛʟᴏɢɪɴ',
    lobbySubtitle: 'Start sign-in in your browser',
    lobbyCountdownLabel: 'You will be kicked in ',
    lobbyHint: 'Type the code from your browser here in chat, or use /verify <code>.',
    lobbyInvalidCode: 'That code did not work. Check the code in your browser and try again.',
    lobbyTimeout: 'You have been disconnected from the CraftLogin lobby.\nReconnect to continue.',
    lobbyFull: 'The CraftLogin lobby is at capacity.\nPlease try again shortly.',
    listVersion: 'CraftLogin',
    listHover: ['Sign in with Minecraft', 'No passwords, no emails'],
    unsupportedVersion:
      'This Minecraft version is not supported yet.\nPlease connect with version 26.1 or older to verify, then you can switch back.',
  },
  share: {
    // Drawn into the preview card. Run "npm run assets:generate" after changing it.
    headline: ['Let your players', 'log in with', 'Minecraft'],
    imageAlt: 'CraftLogin. Let your players log in with Minecraft.',
  },
};
