// Licensed under the MIT license.

var backup = require('./backup');

// What chrome.storage.sync of the old (MV2) extension looks like. Profile
// selected per domain is stored as a string by the popup.
var DUMP = {
  'profile-ids': [1, 3],
  'profile-last-used': 3,
  'profile-1': {'id': 1, 'name': 'Default', 'hash': 'sha256', 'custom': false,
                'char-upper': true, 'char-lower': true, 'char-digits': true,
                'char-symbols': true, 'char-mix': false,
                'char-custom': 'abc123', 'length': 8},
  'profile-3': {'id': 3, 'name': 'Work', 'hash': 'md5', 'custom': true,
                'char-custom': 'xyz', 'length': '12'},
  'profile-2': {'id': 2, 'name': 'Deleted', 'hash': 'sha1',
                'char-custom': 'ab', 'length': 8},
  'domain-profile-example.com': '3',
  'domain-profile-gone.com': '2',
  'domain-substitute-example.com': 'example.com1',
  'password-storage': 'permanent',
  'password-1': 'MASTER-SECRET',
  'something-else': 1
};

function fail(test) {
  return function(e) { test.ok(false, e && e.stack); test.done(); };
}

exports.testValidateKeepsOnlySettings = function(test) {
  var r = backup.validateSettings(DUMP);
  test.strictEqual(r.profiles, 2);
  test.strictEqual(r.domains, 1);
  test.deepEqual(Object.keys(r.items).sort(), [
    'domain-profile-example.com', 'domain-substitute-example.com',
    'profile-1', 'profile-3', 'profile-ids', 'profile-last-used']);
  test.ok(JSON.stringify(r.items).indexOf('MASTER-SECRET') < 0);
  test.ok(!backup.isSettingsKey('password-1'));
  test.ok(!backup.isSettingsKey('password-storage'));
  test.done();
};

exports.testValidateRejectsBadInput = function(test) {
  var bad = [null, [], {}, {'profile-ids': []}, {'profile-ids': [1]},
             {'profile-ids': [1], 'profile-1': {'id': 1, 'name': 'x',
              'hash': 'rot13', 'char-custom': 'ab', 'length': 8}},
             {'profile-ids': ['1']}];
  bad.forEach(function(data) {
    test.throws(function() { backup.validateSettings(data); });
  });
  test.done();
};

exports.testPlainRoundTrip = function(test) {
  var items = backup.validateSettings(DUMP).items;
  backup.exportSettings(items, '').then(function(text) {
    test.ok(text.indexOf('MASTER-SECRET') < 0);
    test.strictEqual(JSON.parse(text).format, 'passwordgen-settings');
    return backup.parseSettings(text, '');
  }).then(function(r) {
    test.deepEqual(r.items, items);
    test.done();
  }).catch(fail(test));
};

exports.testEncryptedRoundTrip = function(test) {
  var items = backup.validateSettings(DUMP).items;
  var text;
  backup.exportSettings(items, 'correct horse').then(function(t) {
    text = t;
    test.ok(text.indexOf('example.com') < 0, 'domains must not be readable');
    return backup.parseSettings(text, 'correct horse');
  }).then(function(r) {
    test.deepEqual(r.items, items);
    return backup.parseSettings(text, 'wrong').then(
        function() { test.ok(false, 'wrong passphrase accepted'); },
        function(e) { test.ok(/Wrong passphrase/.test(e.message)); });
  }).then(function() {
    return backup.parseSettings(text, '').then(
        function() { test.ok(false, 'missing passphrase accepted'); },
        function(e) { test.ok(/encrypted/.test(e.message)); });
  }).then(function() { test.done(); }).catch(fail(test));
};

exports.testImportPlainStorageDump = function(test) {
  backup.parseSettings(JSON.stringify(DUMP), '').then(function(r) {
    test.strictEqual(r.profiles, 2);
    test.strictEqual(r.items['profile-3']['name'], 'Work');
    return backup.parseSettings('not json', '').then(
        function() { test.ok(false); },
        function(e) { test.ok(/JSON/.test(e.message)); });
  }).then(function() { test.done(); }).catch(fail(test));
};
