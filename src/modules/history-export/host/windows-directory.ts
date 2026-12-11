import { spawn } from "node:child_process";
import path from "node:path";
import { userError } from "../../../../user-error";

// Node exposes neither root-relative opens nor handle-relative rename on Windows.
// PowerShell is shipped with Windows. Pass data on stdin, never as executable text.
const SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;
public static class ArchiveAt {
    [StructLayout(LayoutKind.Sequential)] struct Unicode {
        public ushort length, maximum; public IntPtr buffer;
    }
    [StructLayout(LayoutKind.Sequential)] struct Attributes {
        public int size; public IntPtr root, name; public uint flags; public IntPtr security, qos;
    }
    [StructLayout(LayoutKind.Sequential)] struct Status { public IntPtr code, info; }
    [StructLayout(LayoutKind.Sequential)] struct Info {
        public uint attributes;
        public System.Runtime.InteropServices.ComTypes.FILETIME creation, access, write;
        public uint volume, sizeHi, sizeLo, links, indexHi, indexLo;
    }
    [DllImport("kernel32", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern SafeFileHandle CreateFileW(string path, uint access, uint share, IntPtr sa, uint disp, uint flags, IntPtr template);
    [DllImport("kernel32", SetLastError=true)]
    static extern bool GetFileInformationByHandle(SafeFileHandle h, out Info i);
    [DllImport("ntdll")] static extern int NtCreateFile(out SafeFileHandle h, uint access,
        ref Attributes attrs, out Status io, IntPtr allocation, uint fileAttrs, uint share,
        uint disposition, uint options, IntPtr ea, uint eaLength);
    [DllImport("ntdll")] static extern int NtSetInformationFile(SafeFileHandle h,
        out Status io, IntPtr info, uint length, int infoClass);
    const uint DirAccess = 0x1000a0, Reparse = 0x200000;
    static string Id(SafeFileHandle h, bool directory) {
        Info i;
        if (!GetFileInformationByHandle(h, out i) || (i.attributes & 0x400) != 0 ||
            ((i.attributes & 0x10) != 0) != directory) throw new IOException("invalid");
        ulong inode = ((ulong)i.indexHi << 32) | i.indexLo;
        if (inode == 0) throw new IOException("invalid");
        return i.volume + ":" + inode;
    }
    static SafeFileHandle Child(SafeFileHandle parent, string name, bool directory, uint disp, bool final) {
        IntPtr chars = Marshal.StringToHGlobalUni(name);
        IntPtr str = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(Unicode)));
        try {
            var u = new Unicode { length=checked((ushort)(name.Length*2)), maximum=checked((ushort)(name.Length*2+2)), buffer=chars };
            Marshal.StructureToPtr(u, str, false);
            var a = new Attributes { size=Marshal.SizeOf(typeof(Attributes)), root=parent.DangerousGetHandle(), name=str, flags=0x40 };
            SafeFileHandle h; Status io;
            int rc = NtCreateFile(out h, directory ? DirAccess : (0x100082u | (final ? 0x10000u : 0u)),
                ref a, out io, IntPtr.Zero, 0, directory ? 7u : 1u, disp,
                Reparse | 0x20u | (directory ? 1u : 0x40u), IntPtr.Zero, 0);
            GC.KeepAlive(parent);
            if (rc < 0) throw new IOException("open failed");
            return h;
        } finally { Marshal.FreeHGlobal(str); Marshal.FreeHGlobal(chars); }
    }
    static void Publish(SafeFileHandle file, SafeFileHandle dir, string target, bool replace) {
        // FILE_RENAME_INFORMATION: BOOLEAN, aligned HANDLE, ULONG, inline WCHARs.
        byte[] name = System.Text.Encoding.Unicode.GetBytes(target);
        int start = 2*IntPtr.Size+4, size = start+name.Length;
        IntPtr data = Marshal.AllocHGlobal(size);
        try {
            Marshal.Copy(new byte[size],0,data,size);
            Marshal.WriteByte(data,replace ? (byte)1 : (byte)0);
            Marshal.WriteIntPtr(data,IntPtr.Size,dir.DangerousGetHandle());
            Marshal.WriteInt32(data,2*IntPtr.Size,name.Length);
            Marshal.Copy(name,0,IntPtr.Add(data,start),name.Length);
            Status io;
            int rc = NtSetInformationFile(file,out io,data,(uint)size,10);
            GC.KeepAlive(dir);
            if (rc == unchecked((int)0xc0000035)) throw new IOException("occupied");
            if (rc < 0) throw new IOException("rename failed");
        } finally { Marshal.FreeHGlobal(data); }
    }
    public static string Run(string root, string rootId, string[] parts, string dirId,
        string temp, string tempId, string target, string b64, bool final, bool replace) {
        var dir = CreateFileW(root,DirAccess,7,IntPtr.Zero,3,0x02200000,IntPtr.Zero);
        try {
            if (dir.IsInvalid || Id(dir,true) != rootId) throw new IOException("invalid");
            foreach (string part in parts) {
                var child = Child(dir,part,true,temp == "" ? 3u : 1u,false);
                dir.Dispose(); dir=child;
                Id(dir,true);
            }
            if (temp == "") return Id(dir,true);
            if (Id(dir,true) != dirId) throw new IOException("invalid");
            using (var file = Child(dir,temp,false,tempId == "" ? 2u : 1u,final)) {
                string id = Id(file,false);
                if (tempId != "" && tempId != id) throw new IOException("invalid");
                using (var stream = new FileStream(file,FileAccess.Write)) {
                    var bytes = Convert.FromBase64String(b64);
                    stream.Seek(0,SeekOrigin.End); stream.Write(bytes,0,bytes.Length); stream.Flush();
                    if (final) Publish(file,dir,target,replace);
                }
                return id;
            }
        } finally { dir.Dispose(); }
    }
}
'@
try {
    [Console]::InputEncoding = New-Object Text.UTF8Encoding($false)
    $r = [Console]::In.ReadToEnd() | ConvertFrom-Json
    [ArchiveAt]::Run($r.root,$r.rootId,[string[]]$r.parts,$r.dirId,$r.temp,$r.tempId,$r.target,$r.b64,$r.final,$r.replace)
} catch {
    if ($_.Exception.GetBaseException().Message -eq 'occupied') { exit 12 }
    exit 11
}
`;

export type WindowsRoot = { root: string; rootId: string; parts: string[] };
export async function windowsAt(root: WindowsRoot, chunk?: {
  dirId: string; temp: string; tempId: string; target: string; b64: string; final: boolean; replace: boolean;
}): Promise<{ dev: bigint; ino: bigint }> {
  const shell = path.join(process.env.SystemRoot ?? "C:\\Windows", "System32/WindowsPowerShell/v1.0/powershell.exe");
  return new Promise((resolve, reject) => {
    const child = spawn(shell, ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand",
      Buffer.from(SCRIPT,"utf16le").toString("base64")], { windowsHide: true, timeout: 30_000 });
    let result = "";
    child.stdout.setEncoding("utf8").on("data", (s: string) => { result += s; });
    child.stderr.resume();
    child.stdin.on("error", () => reject(userError("srv_export_chunk_failed")));
    child.on("error", () => reject(userError("srv_export_chunk_failed")));
    child.on("close", (code) => {
      if (process.env.LOG_LEVEL === "debug") console.debug("history-export:windows-at", { final: chunk?.final, code });
      const match = /^(\d+):(\d+)$/.exec(result.trim());
      if (code === 0 && match) resolve({ dev: BigInt(match[1]!), ino: BigInt(match[2]!) });
      else reject(userError(code === 12 ? "srv_export_target_occupied" : "srv_export_file_invalid"));
    });
    child.stdin.end(JSON.stringify({ ...root, ...chunk }));
  });
}
