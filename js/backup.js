// Licensed under the MIT license.

/**
 * @file Export and import of settings: profiles and per-domain settings.
 *
 * The master password is never exported: only keys accepted by
 * isSettingsKey() leave the storage, and 'password-<id>' keys are not among
 * them. The file still lists the domains the user has accounts on, so it can be
 * encrypted with a passphrase (AES-256-GCM, key from PBKDF2-SHA256).
 *
 * Import accepts a file made by exportSettings(), and also a plain JSON dump of
 * the extension's sync storage, e.g. from an older version of the extension:
 *   chrome.storage.sync.get(null, items => copy(JSON.stringify(items)))
 */

var SETTINGS_FORMAT = 'passwordgen-settings';
var SETTINGS_VERSION = 1;
var BACKUP_KDF_ITERATIONS = 600000;
var KNOWN_HASHES = ['md5', 'sha1', 'sha256', 'pbkdf2-sha256'];

/**
 * @param {string} key
 * @return {boolean} Whether the storage key holds a setting that is exported.
 */
function isSettingsKey(key) {
  return key === 'profile-ids' ||
         key === 'profile-last-used' ||
         /^profile-\d+$/.test(key) ||
         key.indexOf('domain-profile-') === 0 ||
         key.indexOf('domain-substitute-') === 0;
}

function isProfileId(value) {
  return (typeof value === 'number' && value > 0 && value % 1 === 0) ||
         (typeof value === 'string' && /^[1-9]\d*$/.test(value));
}

/**
 * Checks the settings and keeps only the known, valid keys.
 * @param {Object} data
 * @return {{items: Object, profiles: number, domains: number}}
 * @throws {Error} If the settings can't be used.
 */
function validateSettings(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data))
    throw new Error('The file does not contain settings.');

  var ids = data['profile-ids'];
  if (!Array.isArray(ids) || ids.length === 0)
    throw new Error('The file has no profiles.');

  var items = {'profile-ids': []};
  var idSet = {};
  for (var i = 0; i < ids.length; i++) {
    var id = ids[i];
    if (typeof id !== 'number' || !isProfileId(id) || idSet[id])
      throw new Error('Invalid profile list.');
    var profile = data['profile-' + id];
    if (!profile || typeof profile !== 'object' || profile['id'] !== id ||
        typeof profile['name'] !== 'string' ||
        KNOWN_HASHES.indexOf(profile['hash']) < 0 ||
        typeof profile['char-custom'] !== 'string' ||
        !(parseInt(profile['length'], 10) > 0)) {
      throw new Error('Profile ' + id + ' is missing or invalid.');
    }
    idSet[id] = true;
    items['profile-ids'].push(id);
    items['profile-' + id] = profile;
  }

  var lastUsed = data['profile-last-used'];
  items['profile-last-used'] = idSet[lastUsed] ? lastUsed : ids[0];

  var domains = 0;
  for (var key in data) {
    var value = data[key];
    if (key.indexOf('domain-profile-') === 0) {
      if (isProfileId(value) && idSet[parseInt(value, 10)]) {
        items[key] = value;
        domains++;
      }
    } else if (key.indexOf('domain-substitute-') === 0) {
      if (typeof value === 'string')
        items[key] = value;
    }
  }

  return {items: items, profiles: ids.length, domains: domains};
}

function bytesToBase64(bytes) {
  var s = '';
  for (var i = 0; i < bytes.length; i++)
    s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function base64ToBytes(b64) {
  var s = atob(b64);
  var bytes = new Uint8Array(s.length);
  for (var i = 0; i < s.length; i++)
    bytes[i] = s.charCodeAt(i);
  return bytes;
}

function backupKey(passphrase, salt, iterations) {
  var subtle = crypto.subtle;
  return subtle.importKey('raw', new TextEncoder().encode(passphrase),
                          'PBKDF2', false, ['deriveKey'])
      .then(function(baseKey) {
        return subtle.deriveKey(
            {'name': 'PBKDF2', 'hash': 'SHA-256', 'salt': salt,
             'iterations': iterations},
            baseKey, {'name': 'AES-GCM', 'length': 256}, false,
            ['encrypt', 'decrypt']);
      });
}

/**
 * @param {Object} items Settings, as from validateSettings().
 * @param {string} passphrase Empty for an unencrypted file.
 * @return {Promise<string>} JSON text of the backup file.
 */
function exportSettings(items, passphrase) {
  var file = {
    'format': SETTINGS_FORMAT,
    'version': SETTINGS_VERSION,
    'exported': new Date().toISOString()
  };
  var json = JSON.stringify(items);
  if (!passphrase) {
    file['settings'] = items;
    return Promise.resolve(JSON.stringify(file, null, 2));
  }

  var salt = crypto.getRandomValues(new Uint8Array(16));
  var iv = crypto.getRandomValues(new Uint8Array(12));
  return backupKey(passphrase, salt, BACKUP_KDF_ITERATIONS)
      .then(function(key) {
        return crypto.subtle.encrypt({'name': 'AES-GCM', 'iv': iv}, key,
                                     new TextEncoder().encode(json));
      })
      .then(function(ciphertext) {
        file['encryption'] = {
          'cipher': 'AES-256-GCM',
          'kdf': 'PBKDF2-SHA256',
          'iterations': BACKUP_KDF_ITERATIONS,
          'salt': bytesToBase64(salt),
          'iv': bytesToBase64(iv)
        };
        file['ciphertext'] = bytesToBase64(new Uint8Array(ciphertext));
        return JSON.stringify(file, null, 2);
      });
}

/**
 * @param {string} text Contents of a backup file or a storage dump.
 * @param {string} passphrase Needed if the file is encrypted.
 * @return {Promise<{items: Object, profiles: number, domains: number}>}
 */
function parseSettings(text, passphrase) {
  var data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return Promise.reject(new Error('The file is not valid JSON.'));
  }

  if (!data || data['format'] !== SETTINGS_FORMAT) {
    // A plain storage dump.
    return Promise.resolve().then(function() {
      return validateSettings(data);
    });
  }

  if (data['version'] !== SETTINGS_VERSION)
    return Promise.reject(new Error('Unsupported backup version.'));

  if (!data['ciphertext']) {
    return Promise.resolve().then(function() {
      return validateSettings(data['settings']);
    });
  }

  if (!passphrase)
    return Promise.reject(new Error('The file is encrypted: enter its passphrase.'));

  var enc = data['encryption'] || {};
  var iterations = parseInt(enc['iterations'], 10);
  if (enc['cipher'] !== 'AES-256-GCM' || enc['kdf'] !== 'PBKDF2-SHA256' ||
      !(iterations > 0)) {
    return Promise.reject(new Error('Unsupported encryption.'));
  }

  return backupKey(passphrase, base64ToBytes(enc['salt']), iterations)
      .then(function(key) {
        return crypto.subtle.decrypt(
            {'name': 'AES-GCM', 'iv': base64ToBytes(enc['iv'])}, key,
            base64ToBytes(data['ciphertext']));
      })
      .then(function(plain) {
        return JSON.parse(new TextDecoder().decode(plain));
      }, function() {
        throw new Error('Wrong passphrase, or the file is damaged.');
      })
      .then(validateSettings);
}

/**
 * Settings storage: chrome.storage.sync in the extension, localStorage on the
 * website (the same choice as getStorage('permanent')).
 */
function hasChromeStorage() {
  return typeof chrome !== 'undefined' && chrome && chrome.storage &&
         chrome.storage.sync;
}

/**
 * @return {Promise<Object>} All stored settings (no master passwords).
 */
function readSettings() {
  var all;
  if (hasChromeStorage()) {
    all = chrome.storage.sync.get(null);
  } else {
    all = Promise.resolve().then(function() {
      var items = {};
      for (var i = 0; i < localStorage.length; i++) {
        var key = localStorage.key(i);
        items[key] = JSON.parse(localStorage.getItem(key));
      }
      return items;
    });
  }
  return all.then(function(items) {
    var settings = {};
    for (var key in items) {
      if (isSettingsKey(key))
        settings[key] = items[key];
    }
    return settings;
  });
}

/**
 * Replaces all profiles and per-domain settings with the given ones.
 * The new settings are written first, so a failed write (e.g. the sync storage
 * quota) leaves the current settings in place. Stored master passwords are
 * removed, because profile ids may now refer to different profiles.
 * @param {Object} items Settings, as from validateSettings().
 * @return {Promise}
 */
function replaceSettings(items) {
  function isStale(key) {
    return (isSettingsKey(key) && !(key in items)) ||
           /^password-\d+$/.test(key);
  }

  if (hasChromeStorage()) {
    var areas = [chrome.storage.sync, chrome.storage.local];
    if (chrome.storage.session)
      areas.push(chrome.storage.session);
    return chrome.storage.sync.set(items).then(function() {
      return Promise.all(areas.map(function(area) {
        return area.get(null).then(function(current) {
          return area.remove(Object.keys(current).filter(isStale));
        });
      }));
    });
  }

  return Promise.resolve().then(function() {
    for (var key in items)
      localStorage.setItem(key, JSON.stringify(items[key]));
    [localStorage, sessionStorage].forEach(function(storage) {
      var stale = [];
      for (var i = 0; i < storage.length; i++) {
        if (isStale(storage.key(i)))
          stale.push(storage.key(i));
      }
      stale.forEach(function(key) { storage.removeItem(key); });
    });
  });
}

if (typeof exports !== 'undefined') {
  exports.isSettingsKey = isSettingsKey;
  exports.validateSettings = validateSettings;
  exports.exportSettings = exportSettings;
  exports.parseSettings = parseSettings;
}
