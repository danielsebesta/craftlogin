import { english } from '../locales/en.js';
import type { SkinInteractionChallenge } from '../oauth/interaction-service.js';
import { CONFIRMATION_CODE_LENGTH } from '../verification/code.js';
import type { AuthenticatedMinecraftPlayer } from '../verification/types.js';
import {
  renderSignInPage,
  type ConsentPermission,
  type SignInMethod,
  type SignInStep,
} from './ui/sign-in-page.js';

export interface InteractionOwner {
  readonly name: string;
}

export type SkinProblem = 'invalid' | 'limited' | 'not-found' | 'unavailable';

export interface InteractionPageInput {
  readonly appActiveSince?: Date;
  readonly appIconUrl?: string;
  readonly appName: string;
  readonly appVerified?: boolean;
  readonly code?: string;
  /** What happened to the last submitted confirmation code. */
  readonly confirmProblem?: 'exhausted' | 'expired' | 'incorrect';
  readonly interactionId: string;
  readonly minecraftBaseDomain: string;
  readonly scope: string;
  readonly kind: 'consent' | 'login';
  readonly accountName?: string;
  readonly accountAvatarUrl?: string;
  readonly owner?: InteractionOwner;
  readonly redirectHost: string;
  readonly selectedMethod?: 'online' | 'skin';
  readonly skinChallenge?: SkinInteractionChallenge;
  readonly skinProblem?: SkinProblem;
  readonly allowsSkinVerification?: boolean;
  readonly allowsOnlineVerification?: boolean;
  readonly allowsMicrosoftVerification?: boolean;
  readonly requiresConfirmCode?: boolean;
  readonly verifiedPlayer?: AuthenticatedMinecraftPlayer;
}

const KNOWN_SCOPE_DESCRIPTIONS: Readonly<Record<string, string>> = {
  offline_access: english.interaction.scopeOffline,
};

const SKIN_PROBLEM_MESSAGES = {
  invalid: english.interaction.skin.errors.invalid,
  limited: english.interaction.skin.errors.limited,
  'not-found': english.interaction.skin.errors.notFound,
  unavailable: english.interaction.skin.errors.unavailable,
} as const satisfies Record<SkinProblem, string>;

export function permissionsForScope(scope: string): readonly ConsentPermission[] {
  const tokens = scope.split(/\s+/u).filter((token): boolean => token.length > 0);

  const permissions: ConsentPermission[] = [];
  const processed = new Set<string>();
  let identityListed = false;

  for (const name of tokens) {
    if (processed.has(name)) {
      continue;
    }
    processed.add(name);
    // openid discloses only the UUID. profile adds the name and the skin, so the two
    // collapse into one permission line that says how much of the identity is disclosed.
    if (name === 'openid' || name === 'profile') {
      if (!identityListed) {
        identityListed = true;
        permissions.push({
          kind: 'text',
          text: tokens.includes('profile')
            ? english.interaction.scopeIdentity
            : english.interaction.scopeUuid,
        });
      }
      continue;
    }
    const description = KNOWN_SCOPE_DESCRIPTIONS[name];
    permissions.push(
      description === undefined
        ? { code: name, kind: 'code' }
        : { kind: 'text', text: description },
    );
  }
  return permissions;
}

export function renderInteractionPage(input: InteractionPageInput): string {
  return renderSignInPage({
    app: {
      ...(input.appActiveSince === undefined ? {} : { activeSince: input.appActiveSince }),
      ...(input.appIconUrl === undefined ? {} : { iconUrl: input.appIconUrl }),
      name: input.appName,
      ...(input.owner === undefined ? {} : { ownerName: input.owner.name }),
      verified: input.appVerified === true,
    },
    interactionPath: `/interaction/${encodeURIComponent(input.interactionId)}`,
    permissions: permissionsForScope(input.scope),
    redirectHost: input.redirectHost,
    step: stepOf(input),
  });
}

function stepOf(input: InteractionPageInput): SignInStep {
  if (input.kind === 'consent') {
    return {
      kind: 'consent',
      player: {
        ...(input.accountAvatarUrl === undefined ? {} : { avatarUrl: input.accountAvatarUrl }),
        ...(input.accountName === undefined ? {} : { name: input.accountName }),
      },
    };
  }
  // A verified player waits for an explicit continue/not-you decision, so no method is offered.
  if (input.verifiedPlayer !== undefined) {
    return {
      ...(input.requiresConfirmCode === true
        ? {
            codeField: {
              length: CONFIRMATION_CODE_LENGTH,
              mismatch: input.confirmProblem === 'incorrect',
            },
          }
        : {}),
      kind: 'confirm',
      player: {
        avatarUrl: `/api/avatars/${encodeURIComponent(input.verifiedPlayer.uuid)}/face?size=64&layers=all`,
        name: input.verifiedPlayer.username,
      },
    };
  }
  const notice = loginNotice(input.confirmProblem);
  const selectedMethod =
    input.skinChallenge === undefined && input.skinProblem === undefined
      ? input.selectedMethod
      : 'skin';
  return {
    kind: 'login',
    methods: methodsOf(input),
    ...(notice === undefined ? {} : { notice }),
    ...(selectedMethod === undefined ? {} : { selectedMethod }),
  };
}

function loginNotice(problem: InteractionPageInput['confirmProblem']): string | undefined {
  const strings = english.interaction.confirmation;
  switch (problem) {
    case 'exhausted':
      return strings.attemptsExhausted;
    case 'expired':
      return strings.expired;
    case 'incorrect':
    case undefined:
      return undefined;
  }
}

function methodsOf(input: InteractionPageInput): readonly SignInMethod[] {
  return [
    ...(input.allowsOnlineVerification === false
      ? []
      : [
          {
            // During the in-flight 'processing' window there is no code to show; the
            // status poller keeps running and moves on once the verification resolves.
            ...(input.code === undefined
              ? {}
              : { address: { baseDomain: input.minecraftBaseDomain, code: input.code } }),
            kind: 'online' as const,
          },
        ]),
    ...(input.allowsMicrosoftVerification === true ? [{ kind: 'microsoft' as const }] : []),
    ...(input.allowsSkinVerification === true
      ? [
          {
            ...(input.skinChallenge === undefined ? {} : { challenge: input.skinChallenge }),
            ...(input.skinProblem === undefined
              ? {}
              : { error: SKIN_PROBLEM_MESSAGES[input.skinProblem] }),
            kind: 'skin' as const,
          },
        ]
      : []),
  ];
}
