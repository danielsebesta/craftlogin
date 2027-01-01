import type { ZodError } from 'zod';

import { english } from '../../locales/en.js';

export interface ApplicationFormValues {
  readonly clientType: 'confidential' | 'public';
  readonly name: string;
  readonly redirectUris: string;
}

/** One message per field that failed. `form` is for a failure no single field explains. */
export interface ApplicationFormErrors {
  readonly form?: string;
  readonly name?: string;
  readonly redirectUris?: string;
}

type FormIssue = Pick<ZodError['issues'][number], 'code' | 'message' | 'path'>;

interface RedirectUriLine {
  readonly line: number;
  readonly uri: string;
}

/** One URI per line. Blank lines are layout, but they count, so an error names the right line. */
function readLines(value: string): readonly RedirectUriLine[] {
  return value
    .split(/\r?\n/u)
    .map((text, index): RedirectUriLine => ({ line: index + 1, uri: text.trim() }))
    .filter(({ uri }): boolean => uri.length > 0);
}

export function parseRedirectUris(value: string): string[] {
  return readLines(value).map(({ uri }): string => uri);
}

/** Issues of `redirectUriListSchema`, whose paths start at the list itself. */
export function describeRedirectUriIssues(issues: readonly FormIssue[], value: string): string {
  const strings = english.developer.app;
  const listIssue = issues.find((issue): boolean => issue.path.length === 0);
  if (listIssue?.code === 'too_small') {
    return strings.redirectsMissingError;
  }
  if (listIssue?.code === 'too_big') {
    return strings.redirectsTooManyError;
  }
  if (issues.some((issue): boolean => issue.message === strings.redirectsTooLongError)) {
    return strings.redirectsTooLongError;
  }
  const lines = readLines(value);
  const failed = new Set(
    issues.flatMap(({ path }): number[] => {
      const line = typeof path[0] === 'number' ? lines[path[0]]?.line : undefined;
      return line === undefined ? [] : [line];
    }),
  );
  return failed.size === 0
    ? strings.redirectsRepeatedError
    : strings.redirectsLineError([...failed]);
}

export function describeRegistrationIssues(
  issues: readonly FormIssue[],
  values: ApplicationFormValues,
): ApplicationFormErrors {
  const strings = english.developer.app;
  const issuesOf = (field: string): FormIssue[] =>
    issues
      .filter((issue): boolean => issue.path[0] === field)
      .map((issue): FormIssue => ({ ...issue, path: issue.path.slice(1) }));
  const name = issuesOf('name');
  const redirectUris = issuesOf('redirectUris');
  if (name.length === 0 && redirectUris.length === 0) {
    return { form: strings.formError };
  }
  // The rules overlap, so the message names the one that says most about the name.
  const nameError = [
    strings.nameReservedError,
    strings.nameWebAddressError,
    strings.nameCharactersError,
  ].find((message): boolean => name.some((issue): boolean => issue.message === message));
  return {
    ...(name.length === 0 ? {} : { name: nameError ?? strings.nameInvalidError }),
    ...(redirectUris.length === 0
      ? {}
      : { redirectUris: describeRedirectUriIssues(redirectUris, values.redirectUris) }),
  };
}
