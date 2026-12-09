Password Generator
==================

Generate unique passwords based on one master password and website domains. This service is available online at <http://passwordgen.org> and as [an extension for Chrome](https://chrome.google.com/webstore/detail/password-generator/klfojgipmkdgfmikjfdhhkjlfeboaoij).

The password for each website is generated as a cryptographic hash function from its domain and a master password. Currently MD5, SHA1 and SHA256 are available. When SHA3 is officially released, it will also be added.

Please see the [About page](http://passwordgen.org/index.html) for the feature list.

Table of Contents
-----------------
- [Screenshots](#screenshots)
- [How to build](#build)
- [TODO](#todo)
- [Acknowledgements](#acknowledgements)

<a name="screenshots">
Screenshots
-----------

Here's the popup used to generate and insert the password into the fields on the page:

![Popup screenshot](images/screenshot1.png)

And here's the extension options page:

![Options page screenshot](images/screenshot2.png)

<a name="build">
How to build
------------

The extension uses Manifest V3 and runs in Microsoft Edge and Chrome (version 102 or later).
Both the website and the extension work directly from the repository.

To try the extension without building it:

1. Open `edge://extensions` (or `chrome://extensions`) and turn on *Developer mode*.
2. Click *Load unpacked* and choose the repository folder.

`manifest.json` contains the `key` of the original Chrome Web Store extension, so the unpacked extension gets the same ID, `klfojgipmkdgfmikjfdhhkjlfeboaoij`.
The browser keeps extension data by ID, so this version can see the profiles and site settings of the store version 2.0.8.
Back up the settings first. Two extensions with the same ID cannot be installed at the same time.

To create the ZIP file for Microsoft Edge Add-ons or the Chrome Web Store:

    python3 build.py

The archive is written to `build/passwordgen-<version>.zip`, with the version from `manifest.json` and without `key`, because a store assigns its own ID.
Increase that version before each upload.

Storage of the master password depends on the setting on the options page:

| Setting | Where the master password is kept |
|---|---|
| Do not store | Only in the open popup |
| In memory (default) | `chrome.storage.session`: in memory until the browser is closed |
| Permanent | `chrome.storage.local`: unencrypted on disk (not recommended) |

Profile settings (not the master password) are kept in `chrome.storage.sync`.

<a name="todo">
TODO
----

Add password verification (check password entered in the popup).

<a name="acknowledgements">
Acknowledgements
----------------

The idea of generating passwords based on site domains is taken from [PasswordMaker](http://passwordmaker.org).

[jshash](http://pajhome.org.uk/crypt/md5/scripts.html) library by Paul Johnson aka Paj is used to compute hash functions.
