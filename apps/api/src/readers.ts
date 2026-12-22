import { readerHeaders } from '@dubbddb/contracts';
import type { FastifyRequest } from 'fastify';
import { createHash, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';

/** How the API tells readers apart for its rate limit (ADR 0019). */
export interface ReaderOptions {
  /**
   * The header, in lowercase, in which a proxy in front of the API puts the
   * address of the client it accepted the connection from: `fly-client-ip` on
   * Fly.io. Without it, the API counts the address it was connected from.
   */
  readonly clientAddressHeader?: string | undefined;
  /**
   * The secret the web server sends with a reader's address. Without it, the
   * API ignores any address passed along.
   */
  readonly forwardingSecret?: string | undefined;
}

/**
 * The address that `request` counts against: the reader's that the web server
 * passes along with the shared secret, else the client's in the proxy's header,
 * else the address the API was connected from.
 */
export function readerAddress(
  request: FastifyRequest,
  { clientAddressHeader, forwardingSecret }: ReaderOptions,
): string {
  const passedAlong = isVouchedFor(request, forwardingSecret)
    ? asAddress(headerValue(request, readerHeaders.address))
    : undefined;
  const client =
    clientAddressHeader === undefined
      ? undefined
      : asAddress(headerValue(request, clientAddressHeader));
  return passedAlong ?? client ?? request.ip;
}

/**
 * `value` if it's an IPv4 or IPv6 address, so a header that holds anything else
 * counts as missing.
 */
function asAddress(value: string | undefined): string | undefined {
  return value === undefined || isIP(value) === 0 ? undefined : value;
}

/**
 * Hashing both sides gives `timingSafeEqual` buffers of one length, so the
 * comparison takes as long whatever was sent.
 */
function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

function headerValue(
  request: FastifyRequest,
  name: string,
): string | undefined {
  const value = request.headers[name];
  return typeof value === 'string' ? value : undefined;
}

function isVouchedFor(
  request: FastifyRequest,
  secret: string | undefined,
): boolean {
  const sent = headerValue(request, readerHeaders.secret);
  return (
    secret !== undefined &&
    sent !== undefined &&
    timingSafeEqual(digest(sent), digest(secret))
  );
}
