// Liens GitHub + taille et numéro de la dernière version (API publique de GitHub).
(() => {
  const { repo, asset } = window.LT_CONFIG;
  const gh = `https://github.com/${repo}`;
  const set = (sel, fn) => document.querySelectorAll(sel).forEach(fn);

  set('.js-repo', (a) => { a.href = gh; });
  set('.js-releases', (a) => { a.href = `${gh}/releases`; });
  set('.js-download', (a) => { a.href = `${gh}/releases/latest/download/${asset}`; });

  fetch(`https://api.github.com/repos/${repo}/releases/latest`)
    .then((r) => (r.ok ? r.json() : null))
    .then((rel) => {
      if (!rel) return;
      const file = (rel.assets || []).find((x) => x.name === asset) || (rel.assets || []).find((x) => /\.exe$/i.test(x.name));
      if (!file) return;
      set('.js-download', (a) => { a.href = file.browser_download_url; });
      set('.js-size', (s) => { s.textContent = `· ${Math.round(file.size / 1048576)} Mo`; });
      const v = (rel.tag_name || '').replace(/^v/i, '');
      set('.js-meta', (s) => { s.textContent = `Version ${v} · Windows 11 · gratuit`; });
    })
    .catch(() => {});
})();
