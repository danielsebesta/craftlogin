export const APPLICATIONS_PATH = '/developers';
export const NEW_APPLICATION_PATH = '/developers/apps/new';
export const SESSIONS_PATH = '/developers/sessions';
export const REVIEWS_PATH = '/developers/admin/reviews';
export const ALL_APPLICATIONS_PATH = '/developers/admin/apps';
export const DEVELOPERS_PATH = '/developers/admin/developers';
export const SIGN_IN_PATH = '/developers/login';
export const SIGNED_OUT_PATH = '/developers/signed-out';

/** Without a page this is the General page of the application. */
export function applicationPath(appId: string, page?: string): string {
  const path = `/developers/apps/${encodeURIComponent(appId)}`;
  return page === undefined ? path : `${path}/${page}`;
}

/** Administrator pages and actions about one application. */
export function administeredApplicationPath(appId: string, page: string): string {
  return `${ALL_APPLICATIONS_PATH}/${encodeURIComponent(appId)}/${page}`;
}

export function developerPath(uuid: string, page?: string): string {
  const path = `${DEVELOPERS_PATH}/${encodeURIComponent(uuid)}`;
  return page === undefined ? path : `${path}/${page}`;
}

export function searchPath(path: string, parameters: Readonly<Record<string, string>>): string {
  const query = new URLSearchParams(
    Object.entries(parameters).filter(([, value]): boolean => value !== ''),
  ).toString();
  return query === '' ? path : `${path}?${query}`;
}
