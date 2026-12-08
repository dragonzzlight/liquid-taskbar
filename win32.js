// Accès natif Win32 via koffi : énumération des fenêtres, focus, touches, barre Windows.
const koffi = require('koffi');

const user32 = koffi.load('user32.dll');
const kernel32 = koffi.load('kernel32.dll');
const dwmapi = koffi.load('dwmapi.dll');

const RECT = koffi.struct('RECT', { left: 'long', top: 'long', right: 'long', bottom: 'long' });
const EnumProc = koffi.proto('bool __stdcall EnumWindowsProc(intptr_t hwnd, intptr_t lParam)');

const EnumWindows = user32.func('bool __stdcall EnumWindows(EnumWindowsProc *cb, intptr_t lParam)');
const IsWindowVisible = user32.func('bool __stdcall IsWindowVisible(intptr_t hwnd)');
const IsIconic = user32.func('bool __stdcall IsIconic(intptr_t hwnd)');
const GetWindowTextW = user32.func('int __stdcall GetWindowTextW(intptr_t hwnd, _Out_ uint8_t *buf, int max)');
const GetClassNameW = user32.func('int __stdcall GetClassNameW(intptr_t hwnd, _Out_ uint8_t *buf, int max)');
const GetWindowLongPtrW = user32.func('intptr_t __stdcall GetWindowLongPtrW(intptr_t hwnd, int idx)');
const GetWindow = user32.func('intptr_t __stdcall GetWindow(intptr_t hwnd, uint32_t cmd)');
const GetWindowThreadProcessId = user32.func('uint32_t __stdcall GetWindowThreadProcessId(intptr_t hwnd, _Out_ uint32_t *pid)');
const GetForegroundWindow = user32.func('intptr_t __stdcall GetForegroundWindow()');
const SetForegroundWindow = user32.func('bool __stdcall SetForegroundWindow(intptr_t hwnd)');
const ShowWindow = user32.func('bool __stdcall ShowWindow(intptr_t hwnd, int cmd)');
const PostMessageW = user32.func('bool __stdcall PostMessageW(intptr_t hwnd, uint32_t msg, uintptr_t w, intptr_t l)');
const FindWindowW = user32.func('intptr_t __stdcall FindWindowW(const char16_t *cls, const char16_t *name)');
const keybd_event = user32.func('void __stdcall keybd_event(uint8_t vk, uint8_t scan, uint32_t flags, uintptr_t extra)');
const GetKeyboardLayout = user32.func('intptr_t __stdcall GetKeyboardLayout(uint32_t thread)');
const SetWindowDisplayAffinity = user32.func('bool __stdcall SetWindowDisplayAffinity(intptr_t hwnd, uint32_t aff)');
const GetWindowRect = user32.func('bool __stdcall GetWindowRect(intptr_t hwnd, _Out_ RECT *r)');
const IsZoomed = user32.func('bool __stdcall IsZoomed(intptr_t hwnd)');
const FindWindowExW = user32.func('intptr_t __stdcall FindWindowExW(intptr_t parent, intptr_t after, const char16_t *cls, const char16_t *name)');
const SystemParametersInfoW = user32.func('bool __stdcall SystemParametersInfoW(uint32_t action, uint32_t param, _Inout_ RECT *pv, uint32_t flags)');

const OpenProcess = kernel32.func('intptr_t __stdcall OpenProcess(uint32_t access, bool inherit, uint32_t pid)');
const CloseHandle = kernel32.func('bool __stdcall CloseHandle(intptr_t h)');
const QueryFullProcessImageNameW = kernel32.func('bool __stdcall QueryFullProcessImageNameW(intptr_t h, uint32_t flags, _Out_ uint8_t *buf, _Inout_ uint32_t *size)');

const DwmGetWindowAttribute = dwmapi.func('int __stdcall DwmGetWindowAttribute(intptr_t hwnd, uint32_t attr, _Out_ int *val, uint32_t size)');
const DwmGetWindowAttributeRect = dwmapi.func('__stdcall', 'DwmGetWindowAttribute', 'int', ['intptr_t', 'uint32_t', koffi.out(koffi.pointer(RECT)), 'uint32_t']);
const GetAsyncKeyState = user32.func('short __stdcall GetAsyncKeyState(int vk)');

const GWL_EXSTYLE = -20;
const WS_EX_TOOLWINDOW = 0x80;
const WS_EX_APPWINDOW = 0x40000;
const WS_EX_NOACTIVATE = 0x8000000;
const GW_OWNER = 4;
const DWMWA_CLOAKED = 14;

const textBuf = Buffer.alloc(1024);
function readW(fn, hwnd) {
  const n = fn(hwnd, textBuf, 512);
  return n > 0 ? textBuf.toString('utf16le', 0, n * 2) : '';
}

const pathCache = new Map();
const uwpCache = new Map();
function exePath(pid) {
  if (pathCache.has(pid)) return pathCache.get(pid);
  let p = '';
  const h = OpenProcess(0x1000 /* QUERY_LIMITED_INFORMATION */, false, pid);
  if (h) {
    const buf = Buffer.alloc(2048);
    const size = [1024];
    if (QueryFullProcessImageNameW(h, 0, buf, size)) p = buf.toString('utf16le', 0, size[0] * 2);
    CloseHandle(h);
  }
  pathCache.set(pid, p);
  if (pathCache.size > 500) pathCache.clear();
  return p;
}

// Liste des fenêtres « comme la barre des tâches » (ordre Z, du haut vers le bas).
function listWindows(selfPid) {
  const out = [];
  EnumWindows((hwnd) => {
    if (!IsWindowVisible(hwnd)) return true;
    if (GetWindow(hwnd, GW_OWNER)) return true;
    const ex = Number(GetWindowLongPtrW(hwnd, GWL_EXSTYLE));
    if ((ex & WS_EX_TOOLWINDOW) && !(ex & WS_EX_APPWINDOW)) return true;
    if ((ex & WS_EX_NOACTIVATE) && !(ex & WS_EX_APPWINDOW)) return true;
    const cloaked = [0];
    DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, cloaked, 4);
    if (cloaked[0]) return true;
    const title = readW(GetWindowTextW, hwnd);
    if (!title) return true;
    const pid = [0];
    GetWindowThreadProcessId(hwnd, pid);
    if (pid[0] === selfPid) return true;
    const cls = readW(GetClassNameW, hwnd);
    if (cls === 'Progman' || cls === 'Shell_TrayWnd') return true;
    let path = exePath(pid[0]);
    // Applis UWP : la fenêtre appartient à ApplicationFrameHost, l'appli réelle est dans la CoreWindow enfant
    if (/applicationframehost\.exe$/i.test(path)) {
      // enfant si la fenêtre est affichée, sinon (réduite) CoreWindow de même titre au niveau du bureau
      const core = FindWindowExW(hwnd, 0, 'Windows.UI.Core.CoreWindow', null) ||
        FindWindowExW(0, 0, 'Windows.UI.Core.CoreWindow', title);
      if (core) { const cp = [0]; GetWindowThreadProcessId(core, cp); if (cp[0]) path = exePath(cp[0]) || path; }
      // réduite, la CoreWindow est détachée : on garde le dernier chemin connu
      if (/applicationframehost\.exe$/i.test(path) && uwpCache.has(Number(hwnd))) path = uwpCache.get(Number(hwnd));
      else uwpCache.set(Number(hwnd), path);
    }
    out.push({ hwnd: Number(hwnd), title, pid: pid[0], path, minimized: IsIconic(hwnd) });
    return true;
  }, 0);
  return out;
}

function foreground() { return Number(GetForegroundWindow()); }

function focusWindow(hwnd) {
  if (IsIconic(hwnd)) ShowWindow(hwnd, 9 /* SW_RESTORE */);
  if (!SetForegroundWindow(hwnd)) {
    // Contournement classique du verrou de premier plan
    keybd_event(0x12, 0, 0, 0); keybd_event(0x12, 0, 2, 0);
    SetForegroundWindow(hwnd);
  }
}
function minimizeWindow(hwnd) { ShowWindow(hwnd, 6 /* SW_MINIMIZE */); }
function closeWindow(hwnd) { PostMessageW(hwnd, 0x0010 /* WM_CLOSE */, 0, 0); }

function sendKeys(vks) {
  const ext = (vk) => (vk === 0x5B || vk === 0x5C ? 1 : 0); // touches Windows = touches « étendues »
  for (const vk of vks) keybd_event(vk, 0, ext(vk), 0);
  for (const vk of [...vks].reverse()) keybd_event(vk, 0, ext(vk) | 2, 0);
}

function keyboardLang() {
  const fg = GetForegroundWindow();
  const tid = GetWindowThreadProcessId(fg, [0]);
  return Number(BigInt(GetKeyboardLayout(tid)) & 0xFFFFn);
}

function excludeFromCapture(hwnd) { return SetWindowDisplayAffinity(hwnd, 0x11 /* WDA_EXCLUDEFROMCAPTURE */); }
const GetWindowDisplayAffinity = user32.func('bool __stdcall GetWindowDisplayAffinity(intptr_t hwnd, _Out_ uint32_t *aff)');
function captureAffinity(hwnd) { const a = [0]; GetWindowDisplayAffinity(hwnd, a); return a[0]; }

function trayWindow() { return Number(FindWindowW('Shell_TrayWnd', null)); }
function setTaskbarVisible(visible) {
  const h = trayWindow();
  if (!h) return;
  if (IsWindowVisible(h) !== visible) ShowWindow(h, visible ? 5 : 0);
}

// La fenêtre au premier plan est-elle en plein écran (jeu, vidéo) ?
function foregroundIsFullscreen(bounds) {
  const fg = GetForegroundWindow();
  if (!fg) return false;
  const cls = readW(GetClassNameW, fg);
  if (cls === 'Progman' || cls === 'WorkerW' || cls === 'Shell_TrayWnd') return false;
  if (IsZoomed(fg)) return false; // simple fenêtre agrandie
  const style = Number(GetWindowLongPtrW(fg, -16));
  if ((style & 0x00C00000) === 0x00C00000) return false; // a une barre de titre
  const r = {};
  if (!GetWindowRect(fg, r)) return false;
  return r.left <= bounds.x && r.top <= bounds.y &&
    r.right >= bounds.x + bounds.width && r.bottom >= bounds.y + bounds.height;
}

// Zone de travail (espace utilisable par les fenêtres agrandies), en pixels physiques
function getWorkArea() { const r = { left: 0, top: 0, right: 0, bottom: 0 }; SystemParametersInfoW(0x0030, 0, r, 0); return r; }
function setWorkArea(r) { return SystemParametersInfoW(0x002F, 0, { ...r }, 0x02 /* SPIF_SENDCHANGE */); }

// Remet la zone de travail selon la position réelle de la barre Windows (fiable même après un plantage)
function restoreWorkAreaFromTray(b) {
  const h = trayWindow();
  const wa = { left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height };
  const r = {};
  if (h && IsWindowVisible(h) && GetWindowRect(h, r)) {
    const midY = b.y + b.height / 2, midX = b.x + b.width / 2;
    if (r.right - r.left >= b.width - 2) { if (r.top > midY) wa.bottom = Math.min(wa.bottom, r.top); else wa.top = Math.max(wa.top, r.bottom); }
    else if (r.left > midX) wa.right = Math.min(wa.right, r.left); else wa.left = Math.max(wa.left, r.right);
  }
  setWorkArea(wa);
}

// Mode « masquer automatiquement » de la barre Windows (ABM_GETSTATE / ABM_SETSTATE).
// En auto-hide, Windows libère lui-même l'espace en bas de l'écran : pas de bataille avec l'Explorateur.
const shell32 = koffi.load('shell32.dll');
const APPBARDATA = koffi.struct('APPBARDATA', {
  cbSize: 'uint32', hWnd: 'intptr_t', uCallbackMessage: 'uint32', uEdge: 'uint32', rc: RECT, lParam: 'intptr_t',
});
const SHAppBarMessage = shell32.func('uintptr_t __stdcall SHAppBarMessage(uint32_t msg, _Inout_ APPBARDATA *data)');
const ABS_AUTOHIDE = 1;
function appbarData(lParam = 0) {
  return { cbSize: koffi.sizeof(APPBARDATA), hWnd: trayWindow(), uCallbackMessage: 0, uEdge: 0,
    rc: { left: 0, top: 0, right: 0, bottom: 0 }, lParam };
}
function getAppbarState() { return Number(SHAppBarMessage(4 /* ABM_GETSTATE */, appbarData())); }
function setAppbarState(state) { SHAppBarMessage(10 /* ABM_SETSTATE */, appbarData(state)); }
function isAutoHide() { return (getAppbarState() & ABS_AUTOHIDE) !== 0; }
function setAutoHide(on) {
  const st = getAppbarState();
  setAppbarState(on ? (st | ABS_AUTOHIDE) : (st & ~ABS_AUTOHIDE));
}

// Bouton gauche de la souris enfoncé en ce moment ? (sert à suivre un glisser sans jamais rester « collé »)
function mouseDown() { return (GetAsyncKeyState(0x01) & 0x8000) !== 0; }

// Rectangle visible d'une fenêtre (sans l'ombre invisible de Windows 11), en pixels physiques
function windowRect(hwnd) {
  const r = { left: 0, top: 0, right: 0, bottom: 0 };
  if (DwmGetWindowAttributeRect(hwnd, 9 /* EXTENDED_FRAME_BOUNDS */, r, koffi.sizeof(RECT)) !== 0 && !GetWindowRect(hwnd, r)) return null;
  return r;
}
function isIconic(hwnd) { return IsIconic(hwnd); }

// Notre barre déclarée comme « barre d'application » : Windows réserve l'espace en bas,
// les fenêtres agrandies s'arrêtent juste au-dessus (comme avec la vraie barre des tâches).
function abData(hwnd, extra = {}) {
  return { cbSize: koffi.sizeof(APPBARDATA), hWnd: hwnd, uCallbackMessage: 0, uEdge: 3 /* bas */,
    rc: { left: 0, top: 0, right: 0, bottom: 0 }, lParam: 0, ...extra };
}
function appbarRegister(hwnd, callbackMsg) { return !!Number(SHAppBarMessage(0 /* ABM_NEW */, abData(hwnd, { uCallbackMessage: callbackMsg }))); }
function appbarRemove(hwnd) { SHAppBarMessage(1 /* ABM_REMOVE */, abData(hwnd)); }
function appbarSetPos(hwnd, rc) { // rc en pixels physiques
  const height = rc.bottom - rc.top;
  const d = abData(hwnd, { rc: { ...rc } });
  SHAppBarMessage(2 /* ABM_QUERYPOS */, d);
  d.rc.top = d.rc.bottom - height;
  SHAppBarMessage(3 /* ABM_SETPOS */, d);
  return d.rc;
}

module.exports = {
  mouseDown, windowRect, isIconic, appbarRegister, appbarRemove, appbarSetPos,
  getWorkArea, setWorkArea, restoreWorkAreaFromTray, isAutoHide, setAutoHide, trayWindow,
  listWindows, foreground, focusWindow, minimizeWindow, closeWindow, sendKeys,
  keyboardLang, excludeFromCapture, captureAffinity, setTaskbarVisible, foregroundIsFullscreen,
};

/* =====================================================================
   RACCOURCIS Win+R et Win+X : un crochet clavier « bas niveau » repère ces deux combinaisons
   et ouvre nos panneaux en verre à la place de ceux de Windows. Toutes les autres touches passent
   sans être touchées. (Si l'option « Panneaux Liquid Glass » est coupée, le crochet est retiré.)
   ===================================================================== */
const KBDLL = koffi.struct('KBDLLHOOKSTRUCT', { vkCode: 'uint32', scanCode: 'uint32', flags: 'uint32', time: 'uint32', extra: 'uintptr_t' });
const LLProc = koffi.proto('intptr_t __stdcall LowLevelKeyboardProc(int code, uintptr_t wParam, void *lParam)');
const SetWindowsHookExW = user32.func('intptr_t __stdcall SetWindowsHookExW(int id, LowLevelKeyboardProc *fn, intptr_t mod, uint32_t thread)');
const CallNextHookEx = user32.func('intptr_t __stdcall CallNextHookEx(intptr_t hook, int code, uintptr_t wParam, void *lParam)');
const UnhookWindowsHookEx = user32.func('bool __stdcall UnhookWindowsHookEx(intptr_t hook)');
const GetModuleHandleW = kernel32.func('intptr_t __stdcall GetModuleHandleW(const char16_t *name)');

let hook = 0, hookCb = null, winHeld = false;
const swallowed = new Set();
let handlers = {};
function onKey(code, wParam, lParam) {
  try {
    if (code === 0) {
      const k = koffi.decode(lParam, KBDLL);
      const down = wParam === 0x100 || wParam === 0x104, up = wParam === 0x101 || wParam === 0x105;
      if (!(k.flags & 0x10)) { // touche réelle (pas une touche simulée)
        if (k.vkCode === 0x5B || k.vkCode === 0x5C) { if (down) winHeld = true; else if (up) winHeld = false; }
        else if (down && winHeld && handlers[k.vkCode]) {
          if (!swallowed.has(k.vkCode)) {
            swallowed.add(k.vkCode);
            // touche « fantôme » : sans elle, relâcher Win ouvrirait le menu Démarrer de Windows
            keybd_event(0xE8, 0, 0, 0); keybd_event(0xE8, 0, 2, 0);
            const fn = handlers[k.vkCode]; setImmediate(fn);
          }
          return 1;
        } else if (up && swallowed.has(k.vkCode)) { swallowed.delete(k.vkCode); return 1; }
      }
    }
  } catch {}
  return CallNextHookEx(0, code, wParam, lParam);
}
function setWinShortcuts(map) {
  handlers = map || {};
  const want = Object.keys(handlers).length > 0;
  if (want && !hook) {
    if (!hookCb) hookCb = koffi.register(onKey, koffi.pointer(LLProc));
    hook = Number(SetWindowsHookExW(13 /* WH_KEYBOARD_LL */, hookCb, GetModuleHandleW(null), 0));
  } else if (!want && hook) { UnhookWindowsHookEx(hook); hook = 0; }
}
// Windows retire en silence un crochet qui a mis trop de temps à répondre : on le réinstalle de temps en temps
function refreshWinShortcuts() { if (hook) { UnhookWindowsHookEx(hook); hook = 0; setWinShortcuts(handlers); } }
module.exports.setWinShortcuts = setWinShortcuts;
module.exports.refreshWinShortcuts = refreshWinShortcuts;
