import { afterEach, describe, expect, it, vi } from 'vitest';

import { PrismaDeveloperAccessRepository } from '../../src/developers/developer-repository.js';
import { Prisma } from '../../src/generated/prisma/client.js';
import { createDatabaseClient } from '../../src/infrastructure/database.js';

const uuid = '069a79f4-44e9-4726-a5be-fca90e38aaf5';
const conflict = new Prisma.PrismaClientKnownRequestError('conflict', {
  clientVersion: 'test',
  code: 'P2034',
});

describe('retry after a conflict with other transactions', (): void => {
  afterEach((): void => {
    vi.restoreAllMocks();
  });

  /** A repository whose transactions end like the given ones, with the time each one started. */
  function repository(outcomes: () => Promise<unknown>): {
    access: PrismaDeveloperAccessRepository;
    starts: number[];
  } {
    // Prisma connects with the first query, and none is sent here.
    const database = createDatabaseClient('postgresql://nobody@127.0.0.1:1/none');
    const starts: number[] = [];
    vi.spyOn(database, '$transaction').mockImplementation(async () => {
      starts.push(performance.now());
      return await outcomes();
    });
    return { access: new PrismaDeveloperAccessRepository(database), starts };
  }

  it('waits longer after every conflict', async (): Promise<void> => {
    // The longest pauses this random number allows are a fifth of the real ones.
    vi.spyOn(Math, 'random').mockReturnValue(0.2);
    let attempts = 0;
    const { access, starts } = repository(() => {
      attempts += 1;
      if (attempts === 9) {
        vi.spyOn(performance, 'now').mockReturnValue(Number.MAX_SAFE_INTEGER);
      }
      return Promise.reject(conflict);
    });

    await expect(access.deleteAccount(uuid)).rejects.toBe(conflict);

    const pauses = starts.slice(1).map((start, index): number => start - (starts[index] ?? 0));
    expect(pauses).toHaveLength(8);
    // Timers may fire a little late, so only the lower ends are exact: 25, 50, 100 and so on.
    for (const [index, longest] of [25, 50, 100, 200, 400, 800, 1_000, 1_000].entries()) {
      expect(pauses[index]).toBeGreaterThanOrEqual(longest / 5 - 2);
    }
  });

  it('repeats until the time is over and not a number of times', async (): Promise<void> => {
    // A hundredth of the real pauses. Without their upper end these would take minutes.
    vi.spyOn(Math, 'random').mockReturnValue(0.01);
    let failures = 20;
    const { access, starts } = repository(() => {
      failures -= 1;
      return failures >= 0 ? Promise.reject(conflict) : Promise.resolve({ deletedApps: [] });
    });

    await expect(access.deleteAccount(uuid)).resolves.toEqual({ deletedApps: [] });

    expect(starts).toHaveLength(21);
  });

  it('spreads transactions that conflicted with each other', async (): Promise<void> => {
    const random = vi.spyOn(Math, 'random');
    let failures = 3;
    const { access, starts } = repository(() => {
      failures -= 1;
      return failures >= 0 ? Promise.reject(conflict) : Promise.resolve({ deletedApps: [] });
    });

    await expect(access.deleteAccount(uuid)).resolves.toEqual({ deletedApps: [] });

    expect(starts).toHaveLength(4);
    expect(random).toHaveBeenCalledTimes(3);
  });

  it('starts no further attempt when the database already took too long', async (): Promise<void> => {
    const { access, starts } = repository(() => {
      vi.spyOn(performance, 'now').mockReturnValue(Number.MAX_SAFE_INTEGER);
      return Promise.reject(conflict);
    });

    await expect(access.deleteAccount(uuid)).rejects.toBe(conflict);

    expect(starts).toHaveLength(1);
  });

  it('does not repeat a failure that is no conflict', async (): Promise<void> => {
    const failure = new Error('connect ECONNREFUSED');
    const { access, starts } = repository(() => Promise.reject(failure));

    await expect(access.deleteAccount(uuid)).rejects.toBe(failure);

    expect(starts).toHaveLength(1);
  });
});
