export const MINECRAFT_ONLINE_MODE_ACR = 'urn:craftlogin:minecraft-online-mode';
export const MINECRAFT_PROFILE_SKIN_ACR = 'urn:craftlogin:minecraft-profile-skin';
export const MICROSOFT_OAUTH_ACR = 'urn:craftlogin:microsoft-oauth';

/**
 * How long a sign-in request stays open. Longer than one verification code, so a player whose
 * code ran out can take a new one without going back to the application.
 */
export const INTERACTION_TTL_SECONDS = 10 * 60;
