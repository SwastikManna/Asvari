/**
 * The anonymous library id doubles as the credential for a browser's library, so only
 * well-formed random ids are accepted anywhere. Short or hand-picked values are refused.
 */
export const DEVICE_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isDeviceId = (value: unknown): value is string => typeof value === "string" && DEVICE_ID_PATTERN.test(value);
