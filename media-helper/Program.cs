// Assistant musique : lit les contrôles média de Windows (Spotify, Deezer, YouTube Music dans
// Chrome/Edge, Apple Music, VLC…) et envoie l'état en JSON sur la sortie standard, une ligne par changement.
// Commandes sur l'entrée standard : play | next | prev | seek <secondes> | select <id appli> | auto
//                                   vol <0..1> | mute   (volume de Windows, envoyé en {"type":"volume"})
using System.Text.Json;
using Windows.Media.Control;
using Windows.Storage.Streams;

var mgr = await GlobalSystemMediaTransportControlsSessionManager.RequestAsync();
string selectedId = null;            // source choisie à la main (null = automatique)
string last = "";
var thumbs = new Dictionary<string, (string key, string data)>();
var hooked = new HashSet<string>(); // par id d'appli (les objets WinRT changent à chaque appel)
var gate = new SemaphoreSlim(1, 1);
var stale = new HashSet<string>();   // sources dont la pochette doit être relue

async Task<string> Thumb(string id, GlobalSystemMediaTransportControlsSessionMediaProperties p)
{
    var key = (p?.Title ?? "") + "|" + (p?.Artist ?? "") + "|" + (p?.AlbumTitle ?? "");
    bool isStale; lock (stale) isStale = stale.Remove(id);
    if (thumbs.TryGetValue(id, out var t) && t.key == key && !isStale) return t.data;
    string data = null;
    try
    {
        if (p?.Thumbnail != null)
        {
            using var st = await p.Thumbnail.OpenReadAsync();
            var buf = new byte[st.Size];
            using var reader = new DataReader(st);
            await reader.LoadAsync((uint)st.Size);
            reader.ReadBytes(buf);
            data = "data:" + (string.IsNullOrEmpty(st.ContentType) ? "image/png" : st.ContentType) + ";base64," + Convert.ToBase64String(buf);
        }
    }
    catch { }
    thumbs[id] = (key, data);
    return data;
}

bool IsPlaying(GlobalSystemMediaTransportControlsSession s)
{
    try { return s.GetPlaybackInfo().PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing; }
    catch { return false; }
}

// Source contrôlée : celle choisie, sinon celle qui joue, sinon celle que Windows considère active
GlobalSystemMediaTransportControlsSession Current()
{
    var all = mgr.GetSessions();
    if (selectedId != null)
    {
        var sel = all.FirstOrDefault(s => s.SourceAppUserModelId == selectedId);
        if (sel != null) return sel;
        selectedId = null;
    }
    var cur = mgr.GetCurrentSession();
    if (cur != null && IsPlaying(cur)) return cur;
    return all.FirstOrDefault(IsPlaying) ?? cur ?? all.FirstOrDefault();
}

async Task Emit()
{
    await gate.WaitAsync();
    try
    {
        var all = mgr.GetSessions();
        foreach (var s in all) Hook(s);
        var sources = new List<object>();
        foreach (var s in all)
        {
            GlobalSystemMediaTransportControlsSessionMediaProperties sp = null;
            try { sp = await s.TryGetMediaPropertiesAsync(); } catch { }
            sources.Add(new { id = s.SourceAppUserModelId, title = sp?.Title ?? "", artist = sp?.Artist ?? "", playing = IsPlaying(s) });
        }

        var c = Current();
        object payload;
        if (c == null) payload = new { active = false, sources };
        else
        {
            GlobalSystemMediaTransportControlsSessionMediaProperties p = null;
            try { p = await c.TryGetMediaPropertiesAsync(); } catch { }
            var info = c.GetPlaybackInfo();
            double pos = 0, end = 0; long updated = 0;
            try
            {
                var tl = c.GetTimelineProperties();
                pos = tl.Position.TotalSeconds; end = (tl.EndTime - tl.StartTime).TotalSeconds;
                updated = tl.LastUpdatedTime.ToUnixTimeMilliseconds();
            }
            catch { }
            payload = new
            {
                active = true,
                app = c.SourceAppUserModelId,
                manual = selectedId != null,
                title = p?.Title ?? "",
                artist = p?.Artist ?? "",
                album = p?.AlbumTitle ?? "",
                playing = info.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing,
                canNext = info.Controls.IsNextEnabled,
                canPrev = info.Controls.IsPreviousEnabled,
                canSeek = info.Controls.IsPlaybackPositionEnabled && end > 0,
                position = pos,
                duration = end,
                updatedAt = updated,
                thumb = await Thumb(c.SourceAppUserModelId, p),
                sources
            };
        }
        var json = JsonSerializer.Serialize(payload);
        if (json != last) { last = json; Console.WriteLine(json); Console.Out.Flush(); }
    }
    catch { }
    finally { gate.Release(); }
}

void MediaKey(string c)
{
    byte vk = c == "next" ? (byte)0xB0 : c == "prev" ? (byte)0xB1 : (byte)0xB3;
    Native.keybd_event(vk, 0, 1, UIntPtr.Zero);       // KEYEVENTF_EXTENDEDKEY
    Native.keybd_event(vk, 0, 1 | 2, UIntPtr.Zero);   // + KEYUP
}

void Hook(GlobalSystemMediaTransportControlsSession s)
{
    if (s == null || !hooked.Add(s.SourceAppUserModelId)) return;
    var id = s.SourceAppUserModelId;
    s.MediaPropertiesChanged += async (_, _) =>
    {
        // Les navigateurs envoient souvent le titre d'abord, puis la pochette : on relit plusieurs fois
        foreach (var delay in new[] { 0, 700, 2000, 5000 })
        {
            if (delay > 0) await Task.Delay(delay);
            lock (stale) stale.Add(id);
            await Emit();
        }
    };
    s.PlaybackInfoChanged += async (_, _) => await Emit();
    s.TimelinePropertiesChanged += async (_, _) => await Emit();
}

mgr.CurrentSessionChanged += async (_, _) => await Emit();
mgr.SessionsChanged += async (_, _) => await Emit();
await Emit();

// filet de sécurité : certaines applis notifient mal
_ = Task.Run(async () =>
{
    for (int n = 1; ; n++)
    {
        await Task.Delay(1500);
        // toutes les ~6 s, relit aussi la pochette (au cas où l'appli ne signale pas le changement)
        if (n % 4 == 0) { var c = Current(); if (c != null) lock (stale) stale.Add(c.SourceAppUserModelId); }
        try { await Emit(); } catch { }
    }
});

// Volume : envoyé quand il change (molette, touches du clavier, autre appli…)
string lastVol = "";
async Task EmitVolume()
{
    var v = Volume.Get();
    if (v == null) return;
    var json = JsonSerializer.Serialize(new { type = "volume", level = Math.Round(v.Value.level, 3), muted = v.Value.muted });
    if (json == lastVol) return;
    await gate.WaitAsync();
    try { lastVol = json; Console.WriteLine(json); Console.Out.Flush(); } finally { gate.Release(); }
}
_ = Task.Run(async () => { while (true) { try { await EmitVolume(); } catch { } await Task.Delay(400); } });

string line;
while ((line = Console.ReadLine()) != null)
{
    var parts = line.Trim().Split(' ', 2);
    try
    {
        if (parts[0] == "select") { selectedId = parts.Length > 1 ? parts[1] : null; await Emit(); continue; }
        if (parts[0] == "auto") { selectedId = null; await Emit(); continue; }
        if (parts[0] == "vol" && parts.Length > 1 && float.TryParse(parts[1], System.Globalization.NumberStyles.Float,
                System.Globalization.CultureInfo.InvariantCulture, out var lv)) { Volume.Set(lv); await EmitVolume(); continue; }
        if (parts[0] == "mute") { Volume.ToggleMute(); await EmitVolume(); continue; }
        // Commandes exécutées sur un thread neuf, avec des objets WinRT créés sur ce même thread
        // (sinon Windows répond RPC_E_WRONG_THREAD et rien ne se passe)
        var wantId = Current()?.SourceAppUserModelId;
        var cmdName = parts[0]; var arg = parts.Length > 1 ? parts[1] : null;
        await Task.Run(async () =>
        {
            var m2 = await GlobalSystemMediaTransportControlsSessionManager.RequestAsync();
            var s = (wantId == null ? null : m2.GetSessions().FirstOrDefault(x => x.SourceAppUserModelId == wantId)) ?? m2.GetCurrentSession();
            if (s == null) { Console.Error.WriteLine("aucune session"); if (cmdName is "play" or "next" or "prev") MediaKey(cmdName); return; }
            bool ok = false;
            switch (cmdName)
            {
                case "play":
                {
                    // Certaines applis (Chrome, Spotify web…) refusent « basculer » mais acceptent Lecture / Pause
                    var pb = s.GetPlaybackInfo();
                    bool playing = pb != null && pb.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing;
                    ok = playing ? await s.TryPauseAsync() : await s.TryPlayAsync();
                    if (!ok) ok = await s.TryTogglePlayPauseAsync();
                    break;
                }
                case "next": ok = await s.TrySkipNextAsync(); break;
                case "prev": ok = await s.TrySkipPreviousAsync(); break;
                case "seek":
                    if (arg != null && double.TryParse(arg, System.Globalization.NumberStyles.Float,
                            System.Globalization.CultureInfo.InvariantCulture, out var sec))
                        ok = await s.TryChangePlaybackPositionAsync((long)(sec * 10_000_000));
                    break;
            }
            Console.Error.WriteLine($"{cmdName} -> {ok}");
            // dernier recours : les touches multimédia du clavier (marchent avec presque toutes les applis)
            if (!ok && cmdName is "play" or "next" or "prev") MediaKey(cmdName);
        });
        await Task.Delay(250); await Emit();
    }
    catch (Exception ex) { Console.Error.WriteLine("erreur " + line + " : " + ex.GetType().Name + " 0x" + ex.HResult.ToString("X8") + " " + ex.Message + " @ " + ex.StackTrace?.Split((char)10)[0]); }
}


static partial class Native
{
    [System.Runtime.InteropServices.DllImport("user32.dll")]
    public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
}
