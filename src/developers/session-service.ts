import { createHmac, timingSafeEqual } from 'node:crypto';

import type { SessionSignal } from '../oauth/session-security.js';
import { createSessionSignal } from '../oauth/session-security.js';
import type { DeveloperAccessRepository, DeveloperRole } from './developer-repository.js';
import type { DeveloperSessionRecord, RedisDeveloperSessionStore } from './session-store.js';

export interface DeveloperRequestSignal {
  readonly ipAddress: string;
  readonly userAgent: string;
}

export interface AuthenticatedDeveloperSession {
  readonly csrfToken: string;
  readonly expiresInSeconds: number;
  readonly role: DeveloperRole;
  readonly sessionId: string;
  readonly userUuid: string;
}

export interface DeveloperSessionLogger {
  info(bindings: SessionSignal & { readonly event: string }, message: string): void;
  warn(bindings: SessionSignal & { readonly event: string }, message: string): void;
}

export interface DeveloperSessionView {
  readonly current: boolean;
  readonly expiresInSeconds: number;
  readonly issuedAtMilliseconds: number;
  readonly networkMatch: boolean;
  readonly role: DeveloperRole;
  readonly sessionKeyId: string;
  readonly userAgent: string;
}

export class DeveloperSessionService {
  public constructor(
    private readonly sessions: Pick<
      RedisDeveloperSessionStore,
      'create' | 'keyIdFor' | 'listForUser' | 'read' | 'revoke' | 'revokeByKeyId' | 'rotateRole'
    >,
    private readonly developers: Pick<DeveloperAccessRepository, 'find'>,
    private readonly logger: DeveloperSessionLogger,
    private readonly referenceKey: string,
  ) {
    if (referenceKey.length < 32) {
      throw new TypeError('A developer session reference key must contain at least 32 characters');
    }
  }

  public async create(
    userUuid: string,
    role: DeveloperRole,
    requestSignal: DeveloperRequestSignal,
  ): Promise<AuthenticatedDeveloperSession> {
    const signal = createSessionSignal(
      'new-developer-session',
      requestSignal.ipAddress,
      requestSignal.userAgent,
      this.referenceKey,
    );
    const session = await this.sessions.create({
      ipReference: signal.ipReference,
      role,
      userAgent: signal.userAgent,
      userUuid,
    });
    this.logger.info(
      { ...this.signalFor(session, requestSignal), event: 'developer_session_created' },
      'Developer session created',
    );
    return this.toAuthenticated(session);
  }

  public async authenticate(
    sessionId: string,
    requestSignal: DeveloperRequestSignal,
  ): Promise<AuthenticatedDeveloperSession | undefined> {
    let session = await this.sessions.read(sessionId);
    if (session === undefined) {
      return undefined;
    }

    const access = await this.developers.find(session.userUuid);
    if (access === undefined) {
      await this.sessions.revoke(session.sessionId);
      return undefined;
    }

    if (access.role !== session.role) {
      session = await this.sessions.rotateRole(session.sessionId, access.role);
      if (session === undefined) {
        return undefined;
      }
      this.logger.info(
        { ...this.signalFor(session, requestSignal), event: 'developer_session_rotated' },
        'Developer session rotated after an access change',
      );
    }

    // Records written before network fingerprinting carry 'unknown' as their
    // reference; they never match a live fingerprint and expire on their own.
    const currentSignal = this.signalFor(session, requestSignal);
    if (
      currentSignal.ipReference !== session.ipReference ||
      currentSignal.userAgent !== session.userAgent
    ) {
      this.logger.warn(
        { ...currentSignal, event: 'developer_session_signal_changed' },
        'Developer session request signal changed',
      );
    }

    return this.toAuthenticated(session);
  }

  public async revoke(sessionId: string): Promise<void> {
    await this.sessions.revoke(sessionId);
  }

  public async list(
    userUuid: string,
    currentSessionId: string,
    requestSignal: DeveloperRequestSignal,
  ): Promise<DeveloperSessionView[]> {
    const sessions = await this.sessions.listForUser(userUuid);
    const currentKeyId = this.sessions.keyIdFor(currentSessionId);
    const currentReference = createSessionSignal(
      currentSessionId,
      requestSignal.ipAddress,
      requestSignal.userAgent,
      this.referenceKey,
    ).ipReference;
    return sessions.map((session): DeveloperSessionView => ({
      current: session.sessionKeyId === currentKeyId,
      expiresInSeconds: session.expiresInSeconds,
      issuedAtMilliseconds: session.issuedAtMilliseconds,
      networkMatch: session.ipReference === currentReference,
      role: session.role,
      sessionKeyId: session.sessionKeyId,
      userAgent: session.userAgent,
    }));
  }

  // Revocation is scoped to the caller's own index so a developer can only
  // ever drop their own sessions.
  public async revokeByKeyId(userUuid: string, sessionKeyId: string): Promise<boolean> {
    const owned = await this.sessions.listForUser(userUuid);
    if (!owned.some((session): boolean => session.sessionKeyId === sessionKeyId)) {
      return false;
    }
    await this.sessions.revokeByKeyId(sessionKeyId);
    return true;
  }

  /** Used when access ends, so a later grant cannot bring old sessions back. */
  public async revokeAll(userUuid: string): Promise<void> {
    for (const session of await this.sessions.listForUser(userUuid)) {
      await this.sessions.revokeByKeyId(session.sessionKeyId);
    }
  }

  public verifyCsrf(sessionId: string, candidate: string): boolean {
    const expected = Buffer.from(this.csrfToken(sessionId), 'utf8');
    const actual = Buffer.from(candidate, 'utf8');
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  }

  private csrfToken(sessionId: string): string {
    return createHmac('sha256', this.referenceKey)
      .update('craftlogin-developer-csrf\0', 'utf8')
      .update(sessionId, 'utf8')
      .digest('base64url');
  }

  private signalFor(
    session: DeveloperSessionRecord,
    requestSignal: DeveloperRequestSignal,
  ): SessionSignal {
    return createSessionSignal(
      session.sessionId,
      requestSignal.ipAddress,
      requestSignal.userAgent,
      this.referenceKey,
    );
  }

  private toAuthenticated(session: DeveloperSessionRecord): AuthenticatedDeveloperSession {
    return {
      csrfToken: this.csrfToken(session.sessionId),
      expiresInSeconds: session.expiresInSeconds,
      role: session.role,
      sessionId: session.sessionId,
      userUuid: session.userUuid,
    };
  }
}
