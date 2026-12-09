// Licensed under the MIT license.

/**
 * @file PBKDF2-SHA256 password generation.
 *
 * Unlike MD5/SHA1/SHA256 (one fast hash), PBKDF2 is deliberately slow. If one
 * site leaks a generated password, an attacker who tries to guess the master
 * password offline has to pay PBKDF2_ITERATIONS hash computations per guess.
 *
 * Algorithm (must never change, or generated passwords change):
 *   raw = PBKDF2-HMAC-SHA256(
 *           password   = UTF-8(master password),
 *           salt       = UTF-8(PBKDF2_SALT_PREFIX + domain),
 *           iterations = 600000,
 *           length     = 64 bytes)
 *   If the profile requires all character types: MStrings encoding of raw
 *   (the same encoding the other hash functions use for that option).
 *   Otherwise: raw as a big-endian integer n; character i (from the first) is
 *   characters[n mod N] where N = characters.length, then n = floor(n / N).
 */

if (typeof require !== 'undefined') {
  var MStrings = require('./mstrings').MStrings;
}

var PBKDF2_ITERATIONS = 600000;
var PBKDF2_SALT_PREFIX = 'passwordgen/pbkdf2-sha256/';
var PBKDF2_OUTPUT_BYTES = 64;

/**
 * @return {boolean} Whether this hash function is computed asynchronously.
 */
function isSlowHash(hash) {
  return hash === 'pbkdf2-sha256';
}

/**
 * @param {string} password
 * @param {string} domain
 * @return {Promise<Uint8Array>}
 */
function pbkdf2Bytes(password, domain) {
  var subtle = (typeof crypto !== 'undefined' && crypto.subtle) || null;
  if (!subtle) {
    return Promise.reject(new Error(
        'PBKDF2 needs Web Crypto, available only on HTTPS pages.'));
  }
  var encoder = new TextEncoder();
  return subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false,
                          ['deriveBits'])
      .then(function(key) {
        return subtle.deriveBits({
          'name': 'PBKDF2',
          'hash': 'SHA-256',
          'salt': encoder.encode(PBKDF2_SALT_PREFIX + domain),
          'iterations': PBKDF2_ITERATIONS
        }, key, PBKDF2_OUTPUT_BYTES * 8);
      })
      .then(function(bits) {
        return new Uint8Array(bits);
      });
}

/**
 * @param {Uint8Array} bytes
 * @param {string} characters
 * @param {number} length
 * @return {string}
 */
function bytesToChars(bytes, characters, length) {
  var n = BigInt(0);
  for (var i = 0; i < bytes.length; i++)
    n = (n << BigInt(8)) | BigInt(bytes[i]);

  var base = BigInt(characters.length);
  var result = '';
  for (var j = 0; j < length; j++) {
    result += characters[Number(n % base)];
    n = n / base;
  }
  return result;
}

/**
 * @param {Uint8Array} bytes
 * @return {string} Raw string with one character per byte.
 */
function bytesToRawStr(bytes) {
  var s = '';
  for (var i = 0; i < bytes.length; i++)
    s += String.fromCharCode(bytes[i]);
  return s;
}

/**
 * @param {string} password Master password.
 * @param {string} domain
 * @param {string} characters Characters to use (without all-types option).
 * @param {number} length
 * @param {Array.<string>|null} sets If set, the password contains at least one
 *     character of each of these disjoint sets.
 * @return {Promise<string>}
 */
function pbkdf2Password(password, domain, characters, length, sets) {
  length = parseInt(length, 10);
  if (!password || characters.length < 2 || !(length > 0))
    return Promise.resolve('');

  return pbkdf2Bytes(password, domain).then(function(bytes) {
    if (sets && sets.length > 0)
      return MStrings.instance.encode(bytesToRawStr(bytes), length, sets);
    return bytesToChars(bytes, characters, length);
  });
}

if (typeof exports !== 'undefined') {
  exports.PBKDF2_ITERATIONS = PBKDF2_ITERATIONS;
  exports.isSlowHash = isSlowHash;
  exports.bytesToChars = bytesToChars;
  exports.pbkdf2Password = pbkdf2Password;
}
