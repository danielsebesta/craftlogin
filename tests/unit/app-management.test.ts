import { createHash } from 'node:crypto';

import { createCanvas, loadImage } from '@napi-rs/canvas';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ZodError } from 'zod';

import { parseAppRegistrationInput } from '../../src/api/app-registration.js';
import { OriginAllowlistCache } from '../../src/api/client-directory.js';
import {
  APP_ICON_MAX_BYTES,
  APP_ICON_SIZE,
  AppIconError,
  normalizeAppIcon,
  type AppIconErrorCode,
} from '../../src/developers/app-icon.js';
import type { DeveloperRole } from '../../src/developers/developer-repository.js';
import { ADMIN_PAGE_SIZE, pageWindow } from '../../src/developers/paging.js';
import { english } from '../../src/locales/en.js';
import type { FreshMinecraftPlayerLookup } from '../../src/mojang/client.js';
import type { VerifiedUserRepository } from '../../src/users/verified-user-repository.js';
import type { VerificationClaim } from '../../src/verification/redis-verification-store.js';
import type { AuthenticatedMinecraftPlayer } from '../../src/verification/types.js';
import { REDIRECT_URIS_MAX_BYTES } from '../../src/oauth/redirect-uri.js';
import {
  VerificationResolutionError,
  VerificationResolver,
} from '../../src/verification/verification-resolver.js';

function nameIssues(name: string, role: DeveloperRole): string[] {
  try {
    parseAppRegistrationInput(
      { clientType: 'public', name, redirectUris: ['https://app.example/callback'] },
      role,
    );
    return [];
  } catch (error: unknown) {
    if (!(error instanceof ZodError)) {
      throw error;
    }
    return error.issues.map((issue): string => {
      expect(issue.path).toEqual(['name']);
      return issue.message;
    });
  }
}

describe('parseAppRegistrationInput', (): void => {
  it('accepts exact public-client redirect URIs', (): void => {
    expect(
      parseAppRegistrationInput(
        {
          clientType: 'public',
          name: 'Map Viewer',
          redirectUris: ['https://maps.example/callback', 'http://127.0.0.1:4173/oauth/callback'],
        },
        'developer',
      ),
    ).toEqual({
      clientType: 'public',
      name: 'Map Viewer',
      redirectUris: ['https://maps.example/callback', 'http://127.0.0.1:4173/oauth/callback'],
    });
  });

  it('rejects dangerous or malformed redirect URIs and reserved names', (): void => {
    const badUris: readonly [string, string[]][] = [
      ['wildcards', ['https://*.example/callback']],
      ['fragments', ['https://app.example/callback#fragment']],
      ['duplicates', ['https://app.example/callback', 'https://app.example/callback']],
      ['insecure non-loopback origins', ['http://app.example/callback']],
      ['embedded credentials', ['https://user:password@app.example/callback']],
      // PostgreSQL text cannot hold a NUL, and the URL check alone drops tabs and line breaks.
      ['a NUL', ['https://app.example/\u0000']],
      ['a tab', ['https://app.exa\tmple/callback']],
      ['a carriage return', ['https://app.example/\rhttps://other.example/']],
      ['text direction marks', ['https://app.example/\u202e/callback']],
    ];
    for (const [caseName, redirectUris] of badUris) {
      expect((): void => {
        parseAppRegistrationInput(
          { clientType: 'confidential', name: 'Invalid app', redirectUris },
          'developer',
        );
      }, caseName).toThrow();
    }

    for (const name of [
      'Developer Console',
      'Developer Console!',
      'Deve!oper! Conso!e',
      'developer console',
      'DEVELOPER CONSOLE',
      'Developer  Console',
      'Developer \u0421onsole',
      'Deve1oper Conso1e',
      'CraftLogin account',
      'CRAFTLOGIN  Account',
      'CraftLogin Acc\u043eunt',
    ]) {
      // Even an administrator cannot register a second first-party application.
      expect(nameIssues(name, 'admin'), name).toContain(english.developer.app.nameReservedError);
    }
  });

  it('limits the size of all redirect URIs together', (): void => {
    const parse = (redirectUris: readonly string[]): unknown =>
      parseAppRegistrationInput({ clientType: 'public', name: 'Large', redirectUris }, 'developer');
    const quarter = (index: number): string =>
      `https://app.example/${index.toString()}`.padEnd(REDIRECT_URIS_MAX_BYTES / 4, 'x');

    const largest = [quarter(1), quarter(2), quarter(3), quarter(4)];
    expect(() => parse(largest)).not.toThrow();
    expect(() => parse([...largest, 'https://app.example/'])).toThrow('too long together');
    // Counted in bytes, which is what the database stores and sends.
    const accented = largest.map((uri): string => uri.replaceAll('x', '\u017e'));
    expect(() => parse(accented)).toThrow('too long together');
  });

  it('reserves names that look like CraftLogin for administrators', (): void => {
    for (const name of [
      'CraftLogin',
      'craftlogin',
      'My CraftLogin app',
      'Craft Login',
      'Mine CraftLogin',
      'CraftMinecraftLogin',
      'Minecraft CraftLogin',
      // Only the plain word Minecraft is an ordinary word.
      'MineCraftLogin',
      'mineCraftLogin',
      'MineCraft Login',
      'MinecraftLogin',
      'MineCraftLogin Support',
      'C.r.a.f.t-L_o_g_i_n',
      // An exclamation mark is punctuation and can also stand for the letter l.
      'Craft!Login',
      'CRAFT!LOGIN',
      'Craft\uff01Login', // full width
      'Craft!ogin',
      'Craft!Log!n',
      '!C!r!a!f!t!!L!o!g!i!n!',
      'C R A F T ! O G I N',
      'Minecraft!ogin', // the letter belongs to the word, so this is not the plain word Minecraft
      'Minecraft\uff01og!n',
      '\uff23\uff52\uff41\uff46\uff54\uff2c\uff4f\uff47\uff49\uff4e', // full width
      'Cr\u00e4ftL\u00f6gin', // precomposed accents
      'Cra\u0301ftLogin', // combining accent
      'Cra\u0192tLogin', // f with hook
      'Craf\u0167Login', // t with stroke
      'Craft\u0142ogin', // l with stroke
      'CraftL\u00f8gin', // o with stroke
      'CraftLogi\u014b', // eng
      'CraftL0gin',
      'CraftLog1n',
      'CraftIogin', // capital i instead of l
      '\u3137raftLogin', // Hangul tikeut
      'Craft\u3163ogin', // Hangul vowel i
      'CraftL\u53e3gin', // Han mouth
      'CraftL\u30edgin', // Katakana ro
      '\u0441\u0433\u0430\u0493\u0442\u04cf\u043e\u050d\u0456\u043f', // all Cyrillic
      // Letters of popular imitation alphabets, one at a time and all together
      'CR\u5342FTLOGIN',
      'CRA\u5343TLOGIN',
      'CRAF\u4e05LOGIN',
      'CRAFTL\u3116GIN',
      'CRAFTLOG\u5de5N',
      'CraftLog\u30a8n',
      'CRAFTLOGI\u51e0',
      'Craft\u3057OGIN',
      'Craft\u30ecogin',
      '\u531a\u5c3a\u5342\u5343\u3112\u3125\u3116G\u4e28\u51e0',
      // Twins of those letters
      'Cr\u53b6ftLogin',
      'Cr\u3119ftLogin',
      'Cra\u5e72tLogin',
      'Craf\u4e86Login',
      'Craft\u4e3fogin',
      'CraftL\u56d7gin',
      'CraftLogi\u95e8',
      '\u531a\u5c3a\u30e0\u30ad\u30a4\u30ecOG\u30ce\u5200',
      'Craft\u30fcLogin', // a Katakana length mark, drawn like a dash
      'Craft\u4e00Login', // Han one, drawn like a dash
      'Craft\u02bbLogin', // the Uzbek apostrophe is a letter
      'Mine Craft\u02bbLogin',
      // Each word may use another alphabet, but the name is read as a whole.
      '\u0441\u0433\u0430\u0493\u0442 Login',
      'Craft \u04cf\u043e\u050d\u0456\u043f',
      'C R A F T L \u0585 G I N', // Armenian o
      'C R A F T L \u101d G I N', // Burmese wa
      'C R A F T L \u0665 G I N', // Arabic digit five
      'C R A F T \u0627 O G I N', // Arabic alef
      'C R A F T L O G I \u0578', // Armenian vo
    ]) {
      expect(nameIssues(name, 'developer'), name).toEqual([
        english.developer.app.nameReservedError,
      ]);
      expect(nameIssues(name, 'admin'), name).toEqual([]);
    }
    for (const name of [
      'Login Craft',
      'Craftlog',
      'Craft Log! News',
      '(Craftlog!!) Now',
      'Minecraft! Login',
      'Minecraft Map',
      'Minecraft Login',
      'minecraft login',
      'My MINECRAFT login page',
      '\u041c\u0430\u043f\u0430',
      'Craft\u4e16\u754cLogin', // letters that look like nothing Latin stay letters
    ]) {
      expect(nameIssues(name, 'developer'), name).toEqual([]);
    }
  });

  it.each([
    ['Czech', ['Příliš žluťoučký kůň', 'Mapa světa – Čechy']],
    ['German', ['Größe & Stärke', 'WEIẞER BÄR']],
    ['Polish', ['Żółta łódź']],
    ['Vietnamese', ['Máy chủ Đà Nẵng', 'Người chơi Hữu Nghị', 'Tiếng Việt'.normalize('NFD')]],
    ['Russian', ['Карта мира', 'Ёлка и Щука', 'Карта Minecraft', 'Minecraft-сервер']],
    ['Greek', ['Χάρτης του κόσμου', 'Παΰ', 'Minecraft Ελλάδα']],
    ['Arabic', ['متجر الخادم', 'مُحَمَّد', 'خريطة ١٢٣', 'سيرفر Minecraft']],
    ['Persian', ['بازی\u200cهای ایرانی', 'می\u200cخواهم', 'نسخه\u200cی ۲']],
    ['Hebrew', ['שרת מיינקראפט']],
    ['Hindi', ['मेरा सर्वर', 'ज़िंदगी', 'हिंदी १२', 'Minecraft भारत', 'क्\u200dष']],
    ['Sinhala', ['ශ්\u200dරී ලංකා', 'ක්\u200dරීඩා ක්\u200dරීඩා']],
    ['Burmese', ['မြို့', 'လျှို့ဝှက် မြန်မာ', 'မြို့'.normalize('NFD')]],
    ['Catalan', ['Col·lecció', 'COL·LECCIÓ', 'Il·lusió paral·lela']],
    ['Uzbek', ['Oʻyinlar', 'Toʻgʻri yoʻl']],
    ['Thai', ['เซิร์ฟเวอร์ของฉัน', 'น้ำแข็ง ที่นี่']],
    [
      'Japanese',
      [
        'マインクラフト・サーバー',
        '佐々木のMap（日本）',
        'みんなの地図　１２',
        '【公式】サーバー',
        '『建築「Minecraft」』',
      ],
    ],
    ['Korean', ['마인크래프트 서버', '한국 Map']],
    [
      'Chinese',
      ['我的世界：中国版', '我的世界 Map', '註冊ㄅㄆㄇ', '「建築」伺服器', '王者《測試》'],
    ],
    [
      'English',
      [
        "Bob's Shop",
        'Bob’s Shop',
        'Maps & More',
        'C++ client',
        '24/7 Shop',
        '[EU] Survival #1',
        '100% Vanilla',
        'Wiki: Redstone (beta)',
        'v1.20.4 Map',
        'Dr. Map',
        'A.I. Builder',
      ],
    ],
  ])('accepts names written in %s', (_language, names): void => {
    for (const name of names) {
      expect(nameIssues(name, 'developer'), name).toEqual([]);
    }
  });

  it('accepts only plain letters, digits, spaces and simple punctuation', (): void => {
    for (const name of [
      'Hypixel \u2714', // check marks beside a name read as the verified badge
      'Hypixel \u2705',
      'Hypixel \u2611 Verified',
      'Hypixel \u221a',
      '\ud83d\uddfa\ufe0f',
      '\u24b8raft\u24c1ogin', // circled letters
      '\ud835\udc02\ud835\udc2b\ud835\udc1a\ud835\udc1f\ud835\udc2dLogin', // mathematical bold
      '\u1d04\u0280\u1d00\ua730\u1d1b\u029f\u1d0f\u0262\u026a\u0274', // small capitals
      'C\u027eaftLogin', // phonetic r
      'Cra\uab35tLogin', // phonetic f
      '\ua4da\ua4e3\ua4ee\ua4dd\ua4d4\ua4e1\ua4f3\ua4d6\ua4f2\ua4e0', // Lisu
      '\u2ca4raftLogin', // Coptic
      '\u0421raftLogin', // Cyrillic Es beside Latin
      'Cr\u03b1ft Map', // Greek alpha beside Latin
      'Deve\u0406oper Console',
      '\u041d\u0443pixel', // Cyrillic and Latin in one word
      'Map-\u041d\u0443pixel',
      'Hypixel\u0431\u043e\u0442',
      '\u041a\u0440\u0430\u0444\u0442\u4e16\u754c', // Cyrillic and Han in one word
      'Craft\u200cLogin', // joiners where they change nothing are hidden text
      'Craft\u200dLogin',
      'Map \u200c',
      '\u0627\u200c\u0628', // alef never joins the next letter
      '\u0628\u0627\u0632\u06cc\u200c',
      '\u0628\u0627\u0632\u06cc\u200c\u200c\u0647\u0627',
      // The second joiner of a word counts like the first.
      '\u0628\u0627\u0632\u06cc\u200c\u0647\u0627\u200c\u0628',
      '\u0dc1\u0dca\u200d\u0dbb\u0dd3\u0dbb\u200d\u0dbb',
      '\u0dc1\u0dca\u200d\u200d\u0dbb\u0dd3',
      'Hyp\u00b7ixel', // the middle dot of Catalan belongs between two l
      'Map \u00b7 Forum',
      'l\u00b7',
      '\u02bbMap',
      'Map\u02bb1',
      '\u4e16\u02bbMap',
      '\u300cMap', // brackets come in pairs
      'C\u300caftLogin',
      'Craft\u300dogin',
      '\u300dMap\u300c',
      '\u300cMap\u300f',
      '\u1000\u102d\u102e\u1032\u102f\u1037', // five marks on a Burmese letter
      'Craft\u3164Login', // Hangul filler, a letter that draws nothing
      'Craft\u034fLogin', // combining grapheme joiner
      'Craft\ufe0fLogin', // variation selector
      'Craft|ogin',
      'Map \u0301x', // a mark without a letter
      'H\u0332\u0316y', // an underline is no accent
      'H\u0301\u0302\u0303ypixel',
      'H\u20ddypixel',
      'Forum <b>',
      '"Forum"',
      '\u00a7aGreen',
      'Line\u2028break',
      'Nul\u0000',
      'Developer\u202e Console',
    ]) {
      for (const role of ['admin', 'developer'] as const) {
        expect(nameIssues(name, role), JSON.stringify(name)).toContain(
          english.developer.app.nameCharactersError,
        );
      }
    }
  });

  it('rejects names with a web address', (): void => {
    for (const name of [
      'Hypixel. Enter the code on hypixel-login.com',
      'hypixel-login.com',
      'HYPIXEL.NET.',
      '\u043f\u0440\u0438\u043c\u0435\u0440.\u0440\u0444',
      '\u092d\u093e\u0930\u0924.\u092d\u093e\u0930\u0924',
      'Open https://localhost',
      'Server 203.0.113.7',
      'hypixel-login\uff0ecom',
      'hypixel-login\u30fbcom',
      '\u0d9a\u0dca\u200d\u0dbb.\u0d9a\u0dca\u200d\u0dbb\u0dbb', // joiners do not hide the parts
    ]) {
      expect(nameIssues(name, 'developer'), name).toContain(
        english.developer.app.nameWebAddressError,
      );
    }
  });

  it('rejects names that render blank', (): void => {
    for (const name of [
      '\u3164',
      '\u115f\u1160',
      '\uffa0',
      '\u2800\u2800',
      '\u034f',
      '\ufe0f',
      '\u0301',
      '\u3164 \u3164',
      '\u3000',
    ]) {
      expect(nameIssues(name, 'admin').length, JSON.stringify(name)).toBeGreaterThan(0);
    }
  });

  it('rejects silently normalized app names and unknown properties', (): void => {
    expect((): void => {
      parseAppRegistrationInput(
        {
          clientType: 'public',
          name: ' Padded name ',
          redirectUris: ['https://app.example/callback'],
          unexpected: true,
        },
        'admin',
      );
    }).toThrow();
  });
});

describe('pageWindow', (): void => {
  it('keeps every page inside the list', (): void => {
    const total = ADMIN_PAGE_SIZE + 1;
    expect(pageWindow(0, 7)).toEqual({ page: 1, pageCount: 1, skip: 0, take: ADMIN_PAGE_SIZE });
    expect(pageWindow(total)).toMatchObject({ page: 1, pageCount: 2, skip: 0 });
    expect(pageWindow(total, 2)).toMatchObject({ page: 2, skip: ADMIN_PAGE_SIZE });
    expect(pageWindow(total, Number.MAX_SAFE_INTEGER)).toMatchObject({ page: 2 });
    for (const page of [0, -1, 1.5, Number.NaN]) {
      expect((): void => {
        pageWindow(total, page);
      }).toThrow();
    }
  });
});

describe('OriginAllowlistCache', (): void => {
  afterEach((): void => {
    vi.useRealTimers();
  });

  const TTL_MS = 30_000;
  const APP = 'https://app.example';
  const unexpected = (error: unknown): never => {
    throw new Error('Unexpected scan failure', { cause: error });
  };

  /** A scan that the test finishes by hand. */
  function gatedScans(): {
    readonly finish: (index: number, origins: readonly string[] | Error) => void;
    readonly load: () => Promise<ReadonlySet<string>>;
    readonly started: () => number;
  } {
    const scans: PromiseWithResolvers<ReadonlySet<string>>[] = [];
    return {
      finish: (index, origins): void => {
        if (origins instanceof Error) {
          scans[index]?.reject(origins);
        } else {
          scans[index]?.resolve(new Set(origins));
        }
      },
      load: (): Promise<ReadonlySet<string>> => {
        const scan = Promise.withResolvers<ReadonlySet<string>>();
        scans.push(scan);
        return scan.promise;
      },
      started: (): number => scans.length,
    };
  }

  it('serves repeat reads from the snapshot within the TTL', async (): Promise<void> => {
    let loads = 0;
    const cache = new OriginAllowlistCache(
      (): Promise<ReadonlySet<string>> => {
        loads += 1;
        return Promise.resolve(new Set([APP]));
      },
      unexpected,
      TTL_MS,
    );

    expect(await cache.has(APP)).toBe(true);
    expect(await cache.has(APP)).toBe(true);
    expect(await cache.has('https://unknown.example')).toBe(false);
    expect(loads).toBe(1);
  });

  it('shares one in-flight scan across concurrent misses', async (): Promise<void> => {
    const scans = gatedScans();
    const cache = new OriginAllowlistCache(scans.load, unexpected);

    const pending = Promise.all([cache.has(APP), cache.has(APP), cache.has('https://x.example')]);
    scans.finish(0, [APP]);
    expect(await pending).toEqual([true, true, false]);
    expect(scans.started()).toBe(1);
  });

  it('serves the old snapshot while a new scan runs', async (): Promise<void> => {
    vi.useFakeTimers();
    const added = 'https://added.example';
    const scans = gatedScans();
    const cache = new OriginAllowlistCache(scans.load, unexpected, TTL_MS);
    const first = cache.has(APP);
    scans.finish(0, [APP]);
    expect(await first).toBe(true);
    await vi.advanceTimersByTimeAsync(TTL_MS + 1);

    // The second scan has not finished, and a known origin does not wait for it.
    expect(await cache.has(APP)).toBe(true);
    expect(scans.started()).toBe(2);
    // An application registered since the last scan is not refused before the new one is read.
    const unknown = cache.has(added);
    scans.finish(1, [added]);
    expect(await unknown).toBe(true);
    expect(await cache.has(APP)).toBe(false);
    expect(scans.started()).toBe(2);
  });

  it('keeps the old snapshot after a failure and waits a whole window for the next try', async (): Promise<void> => {
    vi.useFakeTimers();
    const failures: unknown[] = [];
    const failure = new Error('database unavailable');
    const scans = gatedScans();
    const cache = new OriginAllowlistCache(
      scans.load,
      (error): void => {
        failures.push(error);
      },
      TTL_MS,
    );
    const first = cache.has(APP);
    scans.finish(0, [APP]);
    await first;
    await vi.advanceTimersByTimeAsync(TTL_MS + 1);

    const unknown = cache.has('https://unknown.example');
    scans.finish(1, failure);
    expect(await unknown).toBe(false);
    expect(failures).toEqual([failure]);
    expect(await cache.has(APP)).toBe(true);
    expect(await cache.has('https://unknown.example')).toBe(false);
    expect(scans.started()).toBe(2);

    await vi.advanceTimersByTimeAsync(TTL_MS + 1);
    const retried = cache.has('https://unknown.example');
    scans.finish(2, ['https://unknown.example']);
    expect(await retried).toBe(true);
  });

  it('allows nothing, without an error, until a scan has succeeded', async (): Promise<void> => {
    let loads = 0;
    let failures = 0;
    const cache = new OriginAllowlistCache(
      (): Promise<ReadonlySet<string>> => {
        loads += 1;
        return Promise.reject(new Error('database unavailable'));
      },
      (): void => {
        failures += 1;
      },
      TTL_MS,
    );

    expect(await cache.has(APP)).toBe(false);
    expect(await cache.has(APP)).toBe(false);
    expect([loads, failures]).toEqual([1, 1]);
  });
});

function pngOf(width: number, height: number): Buffer {
  const canvas = createCanvas(width, height);
  const context = canvas.getContext('2d');
  context.fillStyle = '#ff0000';
  context.fillRect(0, 0, width, height);
  return canvas.toBuffer('image/png');
}

async function decode(png: Buffer): Promise<{
  readonly height: number;
  readonly pixel: (x: number, y: number) => readonly number[];
  readonly width: number;
}> {
  const image = await loadImage(png);
  const canvas = createCanvas(image.width, image.height);
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0);
  const data = context.getImageData(0, 0, image.width, image.height).data;
  return {
    height: image.height,
    pixel: (x: number, y: number): readonly number[] => {
      const offset = (y * image.width + x) * 4;
      return [
        data[offset] ?? -1,
        data[offset + 1] ?? -1,
        data[offset + 2] ?? -1,
        data[offset + 3] ?? -1,
      ];
    },
    width: image.width,
  };
}

async function expectIconError(input: Uint8Array, code: AppIconErrorCode): Promise<void> {
  const failure = await normalizeAppIcon(input).then(
    (): undefined => undefined,
    (error: unknown): Error =>
      error instanceof Error ? error : new Error('Icon normalization failed unexpectedly'),
  );
  expect(failure).toBeInstanceOf(AppIconError);
  expect(failure instanceof AppIconError ? failure.code : undefined).toBe(code);
}

describe('application icon normalization', (): void => {
  it('keeps a 64x64 icon at its native pixels and hashes the stored PNG', async (): Promise<void> => {
    const normalized = await normalizeAppIcon(pngOf(APP_ICON_SIZE, APP_ICON_SIZE));
    const decoded = await decode(normalized.png);

    expect(decoded.width).toBe(APP_ICON_SIZE);
    expect(decoded.height).toBe(APP_ICON_SIZE);
    expect(decoded.pixel(0, 0)).toEqual([255, 0, 0, 255]);
    expect(decoded.pixel(63, 63)).toEqual([255, 0, 0, 255]);
    expect(normalized.hash).toBe(createHash('sha256').update(normalized.png).digest('hex'));
  });

  it('centers a smaller icon without scaling it', async (): Promise<void> => {
    const normalized = await normalizeAppIcon(pngOf(32, 32));
    const decoded = await decode(normalized.png);

    expect(decoded.width).toBe(APP_ICON_SIZE);
    // 32x32 content centered: 16..47 on both axes, transparent everywhere else.
    expect(decoded.pixel(16, 16)).toEqual([255, 0, 0, 255]);
    expect(decoded.pixel(47, 47)).toEqual([255, 0, 0, 255]);
    expect(decoded.pixel(15, 15)[3]).toBe(0);
    expect(decoded.pixel(48, 48)[3]).toBe(0);
  });

  it('rejects icons that are too large, not a PNG, unreadable, or oversized', async (): Promise<void> => {
    await expectIconError(pngOf(65, 64), 'too-large-dimensions');
    await expectIconError(pngOf(64, 65), 'too-large-dimensions');
    await expectIconError(pngOf(512, 512), 'too-large-dimensions');

    await expectIconError(Buffer.from('definitely not a png file'), 'not-png');
    await expectIconError(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]), 'not-png');

    await expectIconError(pngOf(APP_ICON_SIZE, APP_ICON_SIZE).subarray(0, 40), 'invalid-image');

    await expectIconError(Buffer.alloc(0), 'not-png');
    await expectIconError(Buffer.alloc(APP_ICON_MAX_BYTES + 1), 'too-large-bytes');
  });
});

const player: AuthenticatedMinecraftPlayer = {
  uuid: '123e4567-e89b-42d3-a456-426614174000',
  username: 'VerifiedPlayer',
};
const verifiedAt = new Date('2026-09-06T12:00:00.000Z');

class SingleWinnerStore {
  public completed = 0;
  public method: string | undefined;
  public released = 0;
  private claimed = false;

  public claim(code: string): Promise<VerificationClaim | null> {
    if (this.claimed) {
      return Promise.resolve(null);
    }
    this.claimed = true;

    return Promise.resolve({
      claimId: 'claim-id',
      code,
      codeKey: 'code-key',
      interactionKey: 'interaction-key',
      keyId: 'a'.repeat(64),
    });
  }

  public claimInteraction(): Promise<VerificationClaim | null> {
    return this.claim('ABCDEFGH');
  }

  public complete(
    _claim: VerificationClaim,
    _player: AuthenticatedMinecraftPlayer,
    _verifiedAt: Date,
    method?: string,
  ): Promise<boolean> {
    this.completed += 1;
    this.method = method;
    return Promise.resolve(true);
  }

  public release(): Promise<boolean> {
    this.released += 1;
    return Promise.resolve(true);
  }
}

class RecordingUsers implements VerifiedUserRepository {
  public readonly writes: {
    player: AuthenticatedMinecraftPlayer;
    verifiedAt: Date;
  }[] = [];

  public upsertVerifiedUser(
    authenticatedPlayer: AuthenticatedMinecraftPlayer,
    verificationTime: Date,
  ): Promise<void> {
    this.writes.push({ player: authenticatedPlayer, verifiedAt: verificationTime });
    return Promise.resolve();
  }
}

class FailingUsers implements VerifiedUserRepository {
  public upsertVerifiedUser(): Promise<void> {
    return Promise.reject(new Error('database unavailable'));
  }
}

class RecordingProfiles implements FreshMinecraftPlayerLookup {
  public readonly lookups: string[] = [];

  public findFreshProfileById(uuid: string): Promise<{ username: string; uuid: string }> {
    this.lookups.push(uuid);
    return Promise.resolve({ username: 'VerifiedPlayer', uuid });
  }
}

describe('VerificationResolver', (): void => {
  it('allows only one concurrent resolver to persist and complete a code', async (): Promise<void> => {
    const store = new SingleWinnerStore();
    const users = new RecordingUsers();
    const resolver = new VerificationResolver(store, users);

    const results = await Promise.all([
      resolver.resolve('ABCDEFGH', player, verifiedAt),
      resolver.resolve('ABCDEFGH', player, verifiedAt),
    ]);

    expect(results.map((result) => result.status).toSorted()).toEqual(['resolved', 'unavailable']);
    expect(users.writes).toEqual([{ player, verifiedAt }]);
    expect(store.completed).toBe(1);
    expect(store.released).toBe(0);
  });

  it('releases a claim when the user upsert fails', async (): Promise<void> => {
    const store = new SingleWinnerStore();
    const resolver = new VerificationResolver(store, new FailingUsers());

    await expect(resolver.resolve('ABCDEFGH', player, verifiedAt)).rejects.toBeInstanceOf(
      VerificationResolutionError,
    );
    expect(store.completed).toBe(0);
    expect(store.released).toBe(1);
  });

  it('warms the Minecraft profile cache after a successful resolve', async (): Promise<void> => {
    const store = new SingleWinnerStore();
    const profiles = new RecordingProfiles();
    const resolver = new VerificationResolver(store, new RecordingUsers(), profiles);

    const resolution = await resolver.resolve('ABCDEFGH', player, verifiedAt);
    expect(resolution.status).toBe('resolved');
    if (resolution.status === 'resolved') {
      expect(resolution.confirmCode).toMatch(/^[A-Z2-9]{6}$/u);
    }
    expect(profiles.lookups).toEqual([player.uuid]);
  });

  it('resolves Microsoft identity through the same atomic interaction claim', async (): Promise<void> => {
    const store = new SingleWinnerStore();
    const users = new RecordingUsers();
    const resolver = new VerificationResolver(store, users);

    await expect(
      resolver.resolveInteraction(
        'interaction-id',
        { ...player, verifiedVia: 'microsoft-oauth' },
        verifiedAt,
      ),
    ).resolves.toEqual({ status: 'resolved' });
    expect(users.writes).toEqual([{ player, verifiedAt }]);
    expect(store.method).toBe('microsoft_oauth');
  });
});
