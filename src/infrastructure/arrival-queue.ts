/** One place in the queue of a key. It has to be left again, whatever happens in between. */
export interface Turn {
  leave(): void;
  /** Settles once everybody who joined earlier has left. Never rejects. */
  readonly ready: Promise<void>;
}

/** Orders work on one key by the time of joining. Different keys never wait for each other. */
export class ArrivalQueue {
  private readonly ends = new Map<string, Promise<void>>();

  public join(key: string): Turn {
    const ready = this.ends.get(key) ?? Promise.resolve();
    const { promise: left, resolve: leave } = Promise.withResolvers<undefined>();
    const end = ready
      .then((): Promise<undefined> => left)
      .then((): void => {
        if (this.ends.get(key) === end) {
          this.ends.delete(key);
        }
      });
    this.ends.set(key, end);
    return {
      leave: (): void => {
        leave(undefined);
      },
      ready,
    };
  }
}
