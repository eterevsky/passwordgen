// Licensed under the MIT license.

var kdf = require('./kdf');

var ALL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789' +
          '`~!@#$%^&*()_-+={}|[]\\:";\'<>?,./';
var SETS = ['ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz',
            '0123456789', '`~!@#$%^&*()_-+={}|[]\\:";\'<>?,./'];

function expectAll(test, cases) {
  Promise.all(cases.map(function(c) {
    return kdf.pbkdf2Password(c[0], c[1], c[2], c[3], c[4] || null)
        .then(function(got) { test.strictEqual(got, c[5], c.join(' | ')); });
  })).then(function() { test.done(); },
           function(e) { test.ok(false, e.stack); test.done(); });
}

// Reference values were computed independently with Python's
// hashlib.pbkdf2_hmac, not with this code. They must never change.
exports.testReferenceVectors = function(test) {
  expectAll(test, [
    ['master', 'example.com', ALL, 8, null, '/p[AeLA9'],
    ['ąčęėįšųūž', 'lrt.lt', ALL, 8, null, 'b2D*3D:N'],
    ['Tr0ub4dor&3', 'github.com', ALL, 20, null, 'LJh\'ygTJfPs!KbghuaS['],
    ['master', 'example.com', '0123456789', 6, null, '533298'],
    ['master', 'example.com', ALL, '8', null, '/p[AeLA9'],  // length as string
  ]);
};

exports.testEmptyInputs = function(test) {
  expectAll(test, [
    ['', 'example.com', ALL, 8, null, ''],
    ['master', 'example.com', 'A', 8, null, ''],
  ]);
};

exports.testAllCharacterTypes = function(test) {
  var domains = [];
  for (var i = 0; i < 20; i++) domains.push('site' + i + '.com');
  Promise.all(domains.map(function(d) {
    return kdf.pbkdf2Password('master', d, ALL, 6, SETS);
  })).then(function(passwords) {
    passwords.forEach(function(p) {
      test.strictEqual(p.length, 6);
      SETS.forEach(function(set) {
        test.ok(p.split('').some(function(ch) { return set.indexOf(ch) >= 0; }),
                p + ' lacks a character from ' + set);
      });
    });
    test.done();
  });
};

exports.testIsSlowHash = function(test) {
  test.ok(kdf.isSlowHash('pbkdf2-sha256'));
  test.ok(!kdf.isSlowHash('sha256'));
  test.strictEqual(kdf.PBKDF2_ITERATIONS, 600000);
  test.done();
};
