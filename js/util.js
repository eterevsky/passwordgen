var CONF = 'web';

/**
 * Detects whether the page runs as a browser extension page or as the website
 * and marks <body> with the matching CSS class.
 * @return {string} 'extension' or 'web'.
 */
function initConf() {
  if (typeof chrome !== 'undefined' && chrome && chrome.runtime &&
      chrome.runtime.id) {
    CONF = 'extension';
  }

  var body = document.getElementsByTagName('body')[0];
  body.classList.remove('web');
  body.classList.add(CONF);
  return CONF;
}
