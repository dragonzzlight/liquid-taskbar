// Volume principal de Windows (Core Audio) : lecture, réglage, sourdine.
using System.Runtime.InteropServices;

static class Volume
{
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator { }

    [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceEnumerator
    {
        [PreserveSig] int EnumAudioEndpoints(int dataFlow, int stateMask, out IntPtr devices);
        [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice device);
    }

    [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDevice
    {
        [PreserveSig] int Activate(ref Guid iid, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object iface);
    }

    [Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioEndpointVolume
    {
        [PreserveSig] int RegisterControlChangeNotify(IntPtr notify);
        [PreserveSig] int UnregisterControlChangeNotify(IntPtr notify);
        [PreserveSig] int GetChannelCount(out uint count);
        [PreserveSig] int SetMasterVolumeLevel(float levelDB, IntPtr ctx);
        [PreserveSig] int SetMasterVolumeLevelScalar(float level, IntPtr ctx);
        [PreserveSig] int GetMasterVolumeLevel(out float levelDB);
        [PreserveSig] int GetMasterVolumeLevelScalar(out float level);
        [PreserveSig] int SetChannelVolumeLevel(uint ch, float levelDB, IntPtr ctx);
        [PreserveSig] int SetChannelVolumeLevelScalar(uint ch, float level, IntPtr ctx);
        [PreserveSig] int GetChannelVolumeLevel(uint ch, out float levelDB);
        [PreserveSig] int GetChannelVolumeLevelScalar(uint ch, out float level);
        [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, IntPtr ctx);
        [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
    }

    // On redemande le périphérique à chaque fois : il change si on branche un casque
    static IAudioEndpointVolume Endpoint()
    {
        var en = (IMMDeviceEnumerator)new MMDeviceEnumerator();
        if (en.GetDefaultAudioEndpoint(0 /* eRender */, 1 /* eMultimedia */, out var dev) != 0) return null;
        var iid = typeof(IAudioEndpointVolume).GUID;
        if (dev.Activate(ref iid, 23 /* CLSCTX_ALL */, IntPtr.Zero, out var o) != 0) return null;
        return (IAudioEndpointVolume)o;
    }

    public static (float level, bool muted)? Get()
    {
        try
        {
            var ep = Endpoint();
            if (ep == null) return null;
            ep.GetMasterVolumeLevelScalar(out var l);
            ep.GetMute(out var m);
            return (l, m);
        }
        catch { return null; }
    }

    public static void Set(float level)
    {
        try
        {
            var ep = Endpoint();
            ep?.SetMasterVolumeLevelScalar(Math.Clamp(level, 0f, 1f), IntPtr.Zero);
            if (level > 0) ep?.SetMute(false, IntPtr.Zero);
        }
        catch { }
    }

    public static void ToggleMute()
    {
        try { var ep = Endpoint(); if (ep == null) return; ep.GetMute(out var m); ep.SetMute(!m, IntPtr.Zero); }
        catch { }
    }
}
