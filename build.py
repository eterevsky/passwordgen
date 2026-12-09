#!/usr/bin/env python3
"""Package the browser extension into build/passwordgen-<version>.zip.

The ZIP is what gets uploaded to Microsoft Edge Add-ons (Partner Center) or
the Chrome Web Store. For local testing no build is needed: load the
repository folder as an unpacked extension.

Usage: python3 build.py
"""

import json
import os
import re
import zipfile

ROOT = os.path.dirname(os.path.abspath(__file__))


def html_resources(html_path):
  """Local scripts and stylesheets referenced by an HTML page."""
  with open(os.path.join(ROOT, html_path), encoding='utf-8') as f:
    html = f.read()
  refs = re.findall(r'<(?:script|link)[^>]+(?:src|href)="([^":]+)"', html)
  return [ref for ref in refs if not ref.startswith('//')]


def extension_files():
  with open(os.path.join(ROOT, 'manifest.json'), encoding='utf-8') as f:
    manifest = json.load(f)

  files = {'manifest.json', 'LICENSE'}
  files.update(manifest['icons'].values())
  files.update(manifest['action']['default_icon'].values())
  for page in (manifest['action']['default_popup'], manifest['options_page']):
    files.add(page)
    files.update(html_resources(page))

  missing = sorted(p for p in files if not os.path.isfile(os.path.join(ROOT, p)))
  if missing:
    raise SystemExit('Missing files referenced by the extension: %s' % missing)
  return manifest['version'], sorted(files)


def store_manifest():
  """manifest.json without "key".

  The key in the repository gives an unpacked copy the ID of the original
  Chrome Web Store extension (klfojgipmkdgfmikjfdhhkjlfeboaoij), so it keeps
  that extension's settings. A store assigns its own ID and key, so the
  uploaded package must not carry this one.
  """
  with open(os.path.join(ROOT, 'manifest.json'), encoding='utf-8') as f:
    manifest = json.load(f)
  manifest.pop('key', None)
  return json.dumps(manifest, indent=2) + '\n'


def main():
  version, files = extension_files()
  build_dir = os.path.join(ROOT, 'build')
  os.makedirs(build_dir, exist_ok=True)
  zip_path = os.path.join(build_dir, 'passwordgen-%s.zip' % version)
  with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as zf:
    for path in files:
      if path == 'manifest.json':
        zf.writestr(path, store_manifest())
      else:
        zf.write(os.path.join(ROOT, path), path)
  print('Wrote %s (%d files)' % (os.path.relpath(zip_path, ROOT), len(files)))
  for path in files:
    print('  ' + path)


if __name__ == '__main__':
  main()
