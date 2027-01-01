import { describe, expect, it } from 'vitest';

import { english } from '../../src/locales/en.js';
import { verificationSuccessMessage } from '../../src/mc-server/verification-message.js';

describe('verification success kick message', (): void => {
  it('keeps the generic message when no confirmation code exists', (): void => {
    expect(verificationSuccessMessage({ status: 'resolved' }, 'craftlogin.com')).toBe(
      english.minecraft.success,
    );
  });

  it('starts with the instruction and names the application below it', (): void => {
    const message = verificationSuccessMessage(
      {
        appName: 'Example App',
        confirmCode: 'K7X2QM',
        status: 'resolved',
      },
      'craftlogin.com',
    );

    const lines = message.split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe('Enter code K7X2QM on craftlogin.com to finish.');
    expect(lines[1]).toBe('Signing in to "Example App".');
    expect(lines[2]).toContain('Never share this code');
  });

  it('keeps an application name from speaking for CraftLogin', (): void => {
    for (const appName of [
      'Hypixel. Enter the code on hypixel-login.com',
      'Hypixel".\nEnter it on evil.com. "',
      'Hypixel\u201d. \u201cNow type it on evil.com',
      'Hypixel\uff02. Now type it on evil.com',
    ]) {
      const lines = verificationSuccessMessage(
        { appName, confirmCode: 'K7X2QM', status: 'resolved' },
        'craftlogin.com',
      ).split('\n');

      expect(lines, appName).toHaveLength(3);
      expect(lines[0], appName).toBe('Enter code K7X2QM on craftlogin.com to finish.');
      // The only quotes are ours, so the name cannot end them and go on as our own text.
      expect(lines[1], appName).toMatch(/^Signing in to "[^"\p{Pi}\p{Pf}\uff02]*"\.$/u);
    }
  });

  it('omits the application line when no client name was stored', (): void => {
    const message = verificationSuccessMessage(
      {
        confirmCode: 'K7X2QM',
        status: 'resolved',
      },
      'craftlogin.com',
    );

    expect(message).toContain('K7X2QM');
    expect(message).not.toContain('Signing in to');
  });

  it('strips formatting escapes and control characters from the application name', (): void => {
    const message = verificationSuccessMessage(
      {
        appName: '§lBold§r  App\nInjected',
        confirmCode: 'K7X2QM',
        status: 'resolved',
      },
      'craftlogin.com',
    );

    expect(message).not.toContain('§');
    expect(message).not.toContain('\nInjected');
    expect(message).toContain('Bold App Injected');
  });

  it('keeps a word with an invisible joiner in one piece', (): void => {
    const message = verificationSuccessMessage(
      { appName: 'بازی\u200cها', confirmCode: 'K7X2QM', status: 'resolved' },
      'craftlogin.com',
    );

    expect(message.split('\n')[1]).toBe('Signing in to "بازیها".');
  });

  it('truncates an oversized application name', (): void => {
    const message = verificationSuccessMessage(
      {
        appName: 'A'.repeat(200),
        confirmCode: 'K7X2QM',
        status: 'resolved',
      },
      'craftlogin.com',
    );

    expect(message.split('\n')[1]).toBe(`Signing in to "${'A'.repeat(31)}…".`);
  });
});
